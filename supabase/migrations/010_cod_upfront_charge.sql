-- Migration 010: COD Upfront Charge (Partial COD Advance Payment)
-- 1. Adds cod_upfront_charge to site_settings (0 = disabled, >0 = advance amount paid online via PayU for COD orders).
-- 2. Adds cod_upfront_amount to orders to record the exact upfront advance for that order.
-- 3. Updates create_order_with_items, prepare_payu_payment, and apply_payu_result to support COD upfront payment.

alter table public.site_settings
  add column if not exists cod_upfront_charge numeric(10,2) not null default 0;

alter table public.orders
  add column if not exists cod_upfront_amount numeric(12,2) not null default 0;

create or replace function public.create_order_with_items(
  p_shipping_address jsonb,
  p_billing_address jsonb,
  p_coupon_code citext,
  p_payment_method text,
  p_customer_notes text,
  p_items jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.orders%rowtype;
  coupon_row public.coupons%rowtype;
  subtotal numeric(12,2) := 0;
  shipping_threshold numeric(12,2) := 599;
  default_shipping_fee numeric(12,2) := 50;
  configured_cod_upfront numeric(12,2) := 0;
  shipping_amount numeric(12,2) := 0;
  discount_amount numeric(12,2) := 0;
  total_amount numeric(12,2) := 0;
  v_cod_upfront_amount numeric(12,2) := 0;
  resolved_payment_method text;
  normalized_coupon_code citext;
begin
  -- For authenticated users, verify account is not suspended
  if auth.uid() is not null then
    if not public.is_active_user() then
      raise exception 'Account suspended. Order placement is not permitted.';
    end if;
  end if;

  if p_shipping_address is null then
    raise exception 'Shipping address is required';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'No items in order';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      variant_id uuid,
      quantity integer
    )
    where product_id is null
      or quantity is null
      or quantity <= 0
  ) then
    raise exception 'Invalid order items';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      variant_id uuid,
      quantity integer
    )
    left join public.products p on p.id = item.product_id
    where p.id is null
  ) then
    raise exception 'Product does not exist';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      variant_id uuid,
      quantity integer
    )
    join public.products p on p.id = item.product_id
    left join public.product_variants v on v.id = item.variant_id and v.product_id = p.id
    where item.variant_id is not null
      and v.id is null
  ) then
    raise exception 'Variant does not belong to product';
  end if;

  perform 1
  from public.products p
  where p.id in (
    select distinct item.product_id
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      variant_id uuid,
      quantity integer
    )
  )
  for update;

  perform 1
  from public.product_variants v
  where v.id in (
    select distinct item.variant_id
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      variant_id uuid,
      quantity integer
    )
    where item.variant_id is not null
  )
  for update;

  with validated_items as (
    select
      item.product_id,
      item.variant_id,
      item.quantity,
      p.name as product_name,
      v.name as variant_name,
      coalesce(v.sku, p.sku) as sku,
      p.thumbnail_url,
      case
        when item.variant_id is null then p.price
        else v.price
      end as unit_price,
      case
        when item.variant_id is null then p.price * item.quantity
        else v.price * item.quantity
      end as total_price
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      variant_id uuid,
      quantity integer
    )
    join public.products p on p.id = item.product_id
    left join public.product_variants v on v.id = item.variant_id and v.product_id = p.id
  )
  select coalesce(sum(total_price), 0)
  into subtotal
  from validated_items;

  -- Read free shipping threshold, shipping fee, and COD upfront charge dynamically from site_settings
  select
    coalesce((select free_shipping_threshold from public.site_settings where scope = 'global'), 599),
    coalesce((select shipping_fee from public.site_settings where scope = 'global'), 50),
    coalesce((select cod_upfront_charge from public.site_settings where scope = 'global'), 0)
  into shipping_threshold, default_shipping_fee, configured_cod_upfront;

  shipping_amount := case when subtotal >= shipping_threshold then 0 else default_shipping_fee end;

  normalized_coupon_code := nullif(upper(trim(coalesce(p_coupon_code::text, ''))), '');

  if normalized_coupon_code is not null then
    select *
    into coupon_row
    from public.coupons
    where code = normalized_coupon_code
      and is_active = true
    for update;

    if found then
      if (coupon_row.expires_at is null or coupon_row.expires_at > timezone('utc', now()))
        and subtotal >= coupon_row.minimum_order_amount
        and (coupon_row.usage_limit is null or coupon_row.used_count < coupon_row.usage_limit)
      then
        if coupon_row.discount_type = 'percentage' then
          discount_amount := round((subtotal * coupon_row.discount_value) / 100, 2);
          if coupon_row.maximum_discount is not null then
            discount_amount := least(discount_amount, coupon_row.maximum_discount);
          end if;
        else
          discount_amount := coupon_row.discount_value;
        end if;

        update public.coupons
        set used_count = used_count + 1
        where id = coupon_row.id;
      end if;
    end if;
  end if;

  total_amount := greatest(0, subtotal + shipping_amount - discount_amount);
  resolved_payment_method := coalesce(nullif(p_payment_method, ''), 'cod');

  if resolved_payment_method = 'cod' and configured_cod_upfront > 0 then
    v_cod_upfront_amount := configured_cod_upfront;
    total_amount := total_amount + v_cod_upfront_amount;
  else
    v_cod_upfront_amount := 0;
  end if;

  insert into public.orders (
    user_id,
    shipping_address,
    billing_address,
    subtotal,
    discount_amount,
    shipping_amount,
    tax_amount,
    total_amount,
    cod_upfront_amount,
    coupon_code,
    coupon_id,
    payment_method,
    customer_notes,
    status,
    payment_status
  )
  values (
    auth.uid(),
    p_shipping_address,
    coalesce(p_billing_address, p_shipping_address),
    subtotal,
    discount_amount,
    shipping_amount,
    0,
    total_amount,
    v_cod_upfront_amount,
    case when coupon_row.id is not null and discount_amount > 0 then normalized_coupon_code else null end,
    case when coupon_row.id is not null and discount_amount > 0 then coupon_row.id else null end,
    resolved_payment_method,
    p_customer_notes,
    'pending',
    'pending'
  )
  returning * into order_row;

  insert into public.order_items (
    order_id,
    product_id,
    variant_id,
    product_name,
    variant_name,
    sku,
    thumbnail_url,
    quantity,
    unit_price,
    total_price
  )
  select
    order_row.id,
    item.product_id,
    item.variant_id,
    p.name,
    v.name,
    coalesce(v.sku, p.sku),
    p.thumbnail_url,
    item.quantity,
    case
      when item.variant_id is null then p.price
      else v.price
    end,
    case
      when item.variant_id is null then p.price * item.quantity
      else v.price * item.quantity
    end
  from jsonb_to_recordset(p_items) as item(
    product_id uuid,
    variant_id uuid,
    quantity integer
  )
  join public.products p on p.id = item.product_id
  left join public.product_variants v on v.id = item.variant_id and v.product_id = p.id;

  return order_row;
end;
$$;

revoke all on function public.create_order_with_items(jsonb, jsonb, citext, text, text, jsonb) from public;
grant execute on function public.create_order_with_items(jsonb, jsonb, citext, text, text, jsonb) to authenticated, anon, service_role;

-- Update prepare_payu_payment to support both online orders and COD orders with an upfront charge
create or replace function public.prepare_payu_payment(
  p_order_id uuid,
  p_txnid text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ord public.orders%rowtype;
  payable_amount numeric(12,2);
  amount_str text;
begin
  select * into ord from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('error', 'Order not found');
  end if;

  if ord.user_id is not null then
    if auth.uid() is null or (auth.uid() <> ord.user_id and not public.is_admin()) then
      return jsonb_build_object('error', 'Unauthorized');
    end if;
  end if;

  if ord.payment_method = 'online' then
    payable_amount := ord.total_amount;
  elsif ord.payment_method = 'cod' and coalesce(ord.cod_upfront_amount, 0) > 0 then
    payable_amount := ord.cod_upfront_amount;
  else
    return jsonb_build_object('error', 'Order does not require online payment');
  end if;

  if ord.payment_status = 'paid' or (ord.payment_method = 'cod' and ord.payment_id is not null and ord.status <> 'pending') then
    return jsonb_build_object('error', 'Order upfront/online payment is already completed');
  end if;

  if ord.status <> 'pending' or ord.payment_status <> 'pending' then
    return jsonb_build_object('error', 'Order is not payable');
  end if;

  amount_str := to_char(payable_amount, 'FM999999990.00');

  -- Close superseded initiated attempts
  update public.payment_transactions
    set status = 'cancelled', failure_reason = 'superseded', updated_at = timezone('utc', now())
    where order_id = ord.id and status = 'initiated';

  -- Insert payment transaction
  insert into public.payment_transactions (
    order_id,
    txnid,
    amount,
    status
  ) values (
    ord.id,
    p_txnid,
    payable_amount,
    'initiated'
  );

  return jsonb_build_object(
    'success', true,
    'order_id', ord.id,
    'order_number', ord.order_number,
    'amount', amount_str,
    'shipping_address', ord.shipping_address
  );
end;
$$;

revoke all on function public.prepare_payu_payment(uuid, text) from public;
grant execute on function public.prepare_payu_payment(uuid, text) to authenticated, anon, service_role;

-- Update apply_payu_result to validate expected_amount (full total for online, cod_upfront_amount for partial COD)
create or replace function public.apply_payu_result(
  p_txnid text,
  p_status text,            -- 'success' | 'pending' | 'failed' | 'cancelled'
  p_gateway_payment_id text,
  p_amount numeric,
  p_response jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  txn public.payment_transactions%rowtype;
  ord public.orders%rowtype;
  expected_amount numeric(12,2);
  is_full_payment boolean;
begin
  select * into txn from public.payment_transactions where txnid = p_txnid for update;
  if not found then
    return jsonb_build_object('result', 'unknown_txn');
  end if;

  select * into ord from public.orders where id = txn.order_id for update;
  if not found then
    return jsonb_build_object('result', 'order_not_found');
  end if;

  -- Idempotency: already settled
  if txn.status = 'success'
     or ord.payment_status = 'paid'
     or (ord.payment_method = 'cod' and ord.payment_id is not null and ord.status <> 'pending')
  then
    return jsonb_build_object(
      'result', 'already_success',
      'order_number', ord.order_number,
      'order_id', ord.id
    );
  end if;

  if ord.payment_method = 'cod' and coalesce(ord.cod_upfront_amount, 0) > 0 then
    expected_amount := ord.cod_upfront_amount;
    is_full_payment := (ord.cod_upfront_amount >= ord.total_amount);
  else
    expected_amount := ord.total_amount;
    is_full_payment := true;
  end if;

  if p_status = 'success' then
    -- Check amount match (allow tiny rounding differences)
    if p_amount is not null and abs(p_amount - expected_amount) > 1 then
      update public.payment_transactions
        set status = 'failed', failure_reason = 'amount_mismatch',
            gateway_payment_id = p_gateway_payment_id, gateway_response = p_response,
            verified_at = timezone('utc', now()), updated_at = timezone('utc', now())
        where id = txn.id;
      return jsonb_build_object('result', 'amount_mismatch', 'order_number', ord.order_number);
    end if;

    update public.payment_transactions
      set status = 'success', failure_reason = null, gateway_payment_id = p_gateway_payment_id,
          gateway_response = p_response, verified_at = timezone('utc', now()), updated_at = timezone('utc', now())
      where id = txn.id;

    update public.orders
      set payment_status = case when is_full_payment then 'paid'::public.payment_status else ord.payment_status end,
          payment_id = p_gateway_payment_id,
          status = case when ord.status = 'pending' then 'confirmed'::public.order_status else ord.status end,
          confirmed_at = case when ord.status = 'pending' then timezone('utc', now()) else ord.confirmed_at end,
          updated_at = timezone('utc', now())
      where id = ord.id;

    return jsonb_build_object(
      'result', 'success',
      'order_number', ord.order_number,
      'order_id', ord.id
    );

  elsif p_status = 'pending' then
    update public.payment_transactions
      set status = 'pending', gateway_payment_id = coalesce(p_gateway_payment_id, gateway_payment_id),
          gateway_response = p_response, updated_at = timezone('utc', now())
      where id = txn.id;
    return jsonb_build_object('result', 'pending', 'order_number', ord.order_number);

  else
    -- failed or cancelled
    update public.payment_transactions
      set status = case when p_status = 'cancelled' then 'cancelled' else 'failed' end,
          failure_reason = p_status, gateway_payment_id = coalesce(p_gateway_payment_id, gateway_payment_id),
          gateway_response = p_response, verified_at = timezone('utc', now()), updated_at = timezone('utc', now())
      where id = txn.id;

    if ord.status = 'pending' and ord.payment_status = 'pending' then
      update public.orders
        set status = 'cancelled', payment_status = 'failed',
            cancelled_at = timezone('utc', now()), updated_at = timezone('utc', now())
        where id = ord.id;
    end if;

    return jsonb_build_object('result', p_status, 'order_number', ord.order_number);
  end if;
end;
$$;

revoke all on function public.apply_payu_result(text, text, text, numeric, jsonb) from public;
grant execute on function public.apply_payu_result(text, text, text, numeric, jsonb) to authenticated, anon, service_role;

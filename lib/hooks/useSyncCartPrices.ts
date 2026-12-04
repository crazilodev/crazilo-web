'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCartStore } from '@/lib/store/cartStore'

/**
 * Syncs cached localStorage cart/buy-now item prices against live Supabase product/variant prices
 * so checkout and cart totals always match authoritative database prices.
 */
export function useSyncCartPrices() {
  const items = useCartStore((s) => s.items)
  const buyNowItem = useCartStore((s) => s.buyNowItem)
  const syncItemPrices = useCartStore((s) => s.syncItemPrices)

  const itemKey = [
    ...items.map((i) => i.id),
    ...(buyNowItem ? [buyNowItem.id] : []),
  ].join(',')

  useEffect(() => {
    const allItems = [...items, ...(buyNowItem ? [buyNowItem] : [])]
    if (allItems.length === 0) return

    let active = true
    const sync = async () => {
      try {
        const supabase = createClient()
        const productIds = Array.from(new Set(allItems.map((i) => i.product.id)))
        const variantIds = Array.from(
          new Set(allItems.map((i) => i.variant?.id).filter((id): id is string => Boolean(id)))
        )

        const [{ data: products }, { data: variants }] = await Promise.all([
          supabase.from('products').select('id, price').in('id', productIds),
          variantIds.length > 0
            ? supabase.from('product_variants').select('id, price').in('id', variantIds)
            : Promise.resolve({ data: [] as { id: string; price: number }[] }),
        ])

        if (!active) return

        const productPriceMap = new Map<string, number>()
        ;(products || []).forEach((p: any) => productPriceMap.set(p.id, Number(p.price)))

        const variantPriceMap = new Map<string, number>()
        ;(variants || []).forEach((v: any) => variantPriceMap.set(v.id, Number(v.price)))

        const priceMap: Record<string, number> = {}
        allItems.forEach((item) => {
          if (item.variant?.id && variantPriceMap.has(item.variant.id)) {
            priceMap[item.id] = variantPriceMap.get(item.variant.id)!
          } else if (productPriceMap.has(item.product.id)) {
            priceMap[item.id] = productPriceMap.get(item.product.id)!
          }
        })

        syncItemPrices(priceMap)
      } catch {
        // Non-blocking sync; server still enforces live prices on order creation
      }
    }

    sync()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey])
}

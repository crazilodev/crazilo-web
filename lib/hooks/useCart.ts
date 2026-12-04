'use client'

import { useRouter } from 'next/navigation'
import { useCartStore } from '@/lib/store/cartStore'
import { Product, ProductVariant } from '@/types'
import toast from 'react-hot-toast'

export function useCart() {
  const store = useCartStore()
  const router = useRouter()

  const addToCart = (
    product: Product,
    variant?: ProductVariant,
    quantity = 1
  ) => {
    store.addItem(product, variant, quantity)
    toast.success(`${product.name} added to cart!`, {
      duration: 2000,
    })
  }

  const buyNowProduct = (
    product: Product,
    variant?: ProductVariant,
    quantity = 1
  ) => {
    store.buyNow(product, variant, quantity)
    router.push('/checkout?mode=buy_now')
  }

  return {
    ...store,
    addToCart,
    buyNowProduct,
  }
}

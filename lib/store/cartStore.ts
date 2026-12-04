import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { CartItem, CartState, Product, ProductVariant } from '@/types'

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      buyNowItem: null,
      checkoutMode: null,
      isOpen: false,

      addItem: (product: Product, variant?: ProductVariant, quantity = 1) => {
        const { items } = get()
        const itemId = variant ? `${product.id}-${variant.id}` : product.id
        const existingItem = items.find((item) => item.id === itemId)

        if (existingItem) {
          set({
            items: items.map((item) =>
              item.id === itemId
                ? { ...item, quantity: item.quantity + quantity, selected: true }
                : item
            ),
            isOpen: true,
          })
        } else {
          const newItem: CartItem = {
            id: itemId,
            product,
            variant: variant || null,
            quantity,
            price: variant ? variant.price : product.price,
            selected: true,
          }
          set({ items: [...items, newItem], isOpen: true })
        }
      },

      buyNow: (product: Product, variant?: ProductVariant, quantity = 1) => {
        const itemId = variant ? `${product.id}-${variant.id}` : product.id
        const expressItem: CartItem = {
          id: itemId,
          product,
          variant: variant || null,
          quantity,
          price: variant ? variant.price : product.price,
          selected: true,
        }
        set({
          buyNowItem: expressItem,
          checkoutMode: 'buy_now',
          isOpen: false,
        })
      },

      clearBuyNow: () => set({ buyNowItem: null, checkoutMode: null }),

      setCheckoutMode: (mode: 'cart' | 'buy_now' | null) => set({ checkoutMode: mode }),

      toggleItemSelection: (id: string) => {
        set({
          items: get().items.map((item) =>
            item.id === id ? { ...item, selected: item.selected === false } : item
          ),
        })
      },

      selectAllItems: (selected: boolean) => {
        set({
          items: get().items.map((item) => ({ ...item, selected })),
        })
      },

      removeItem: (id: string) => {
        set({ items: get().items.filter((item) => item.id !== id) })
      },

      updateQuantity: (id: string, quantity: number) => {
        if (quantity <= 0) {
          get().removeItem(id)
          return
        }
        set({
          items: get().items.map((item) =>
            item.id === id ? { ...item, quantity } : item
          ),
        })
      },

      syncItemPrices: (priceMap: Record<string, number>) => {
        const { items, buyNowItem } = get()
        let changed = false

        const updatedItems = items.map((item) => {
          const freshPrice = priceMap[item.id]
          if (typeof freshPrice === 'number' && freshPrice !== item.price) {
            changed = true
            return {
              ...item,
              price: freshPrice,
              product: item.variant ? item.product : { ...item.product, price: freshPrice },
              variant: item.variant ? { ...item.variant, price: freshPrice } : null,
            }
          }
          return item
        })

        let updatedBuyNow = buyNowItem
        if (buyNowItem) {
          const freshBuyNowPrice = priceMap[buyNowItem.id]
          if (typeof freshBuyNowPrice === 'number' && freshBuyNowPrice !== buyNowItem.price) {
            changed = true
            updatedBuyNow = {
              ...buyNowItem,
              price: freshBuyNowPrice,
              product: buyNowItem.variant ? buyNowItem.product : { ...buyNowItem.product, price: freshBuyNowPrice },
              variant: buyNowItem.variant ? { ...buyNowItem.variant, price: freshBuyNowPrice } : null,
            }
          }
        }

        if (changed) {
          set({ items: updatedItems, buyNowItem: updatedBuyNow })
        }
      },

      clearCart: () => set({ items: [], isOpen: false }),

      completeCheckout: () => {
        const { checkoutMode, items } = get()
        if (checkoutMode === 'buy_now') {
          set({ buyNowItem: null, checkoutMode: null, isOpen: false })
        } else {
          set({
            items: items.filter((item) => item.selected === false),
            checkoutMode: null,
            isOpen: false,
          })
        }
      },

      toggleCart: () => set({ isOpen: !get().isOpen }),

      openCart: () => set({ isOpen: true }),

      closeCart: () => set({ isOpen: false }),

      getTotalItems: () =>
        get().items.reduce((total, item) => total + item.quantity, 0),

      getTotalPrice: () =>
        get().items.reduce(
          (total, item) => total + item.price * item.quantity,
          0
        ),

      getSelectedItems: () =>
        get().items.filter((item) => item.selected !== false),

      getSelectedTotalItems: () =>
        get()
          .items.filter((item) => item.selected !== false)
          .reduce((total, item) => total + item.quantity, 0),

      getSelectedTotalPrice: () =>
        get()
          .items.filter((item) => item.selected !== false)
          .reduce((total, item) => total + item.price * item.quantity, 0),
    }),
    {
      name: 'crazilo-cart',
      storage: createJSONStorage(() => {
        if (typeof window !== 'undefined') return localStorage
        return {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        }
      }),
    }
  )
)

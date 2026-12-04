'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export type ShippingSettings = {
  freeShippingThreshold: number
  shippingFee: number
  codUpfrontCharge: number
  loading: boolean
}

let cachedSettings: { freeShippingThreshold: number; shippingFee: number; codUpfrontCharge: number } | null = null

export function useShippingSettings() {
  const [settings, setSettings] = useState({
    freeShippingThreshold: cachedSettings?.freeShippingThreshold ?? 599,
    shippingFee: cachedSettings?.shippingFee ?? 50,
    codUpfrontCharge: cachedSettings?.codUpfrontCharge ?? 0,
    loading: !cachedSettings,
  })

  useEffect(() => {
    let isMounted = true

    const fetchSettings = async () => {
      try {
        const supabase = createClient()
        const { data } = await supabase
          .from('site_settings')
          .select('free_shipping_threshold, shipping_fee, cod_upfront_charge')
          .eq('scope', 'global')
          .maybeSingle()

        if (data && isMounted) {
          const threshold = Number(data.free_shipping_threshold ?? 599)
          const fee = Number((data as any).shipping_fee ?? 50)
          const codUpfront = Math.max(0, Number((data as any).cod_upfront_charge ?? 0))
          cachedSettings = { freeShippingThreshold: threshold, shippingFee: fee, codUpfrontCharge: codUpfront }
          setSettings({
            freeShippingThreshold: threshold,
            shippingFee: fee,
            codUpfrontCharge: codUpfront,
            loading: false,
          })
        }
      } catch {
        if (isMounted) {
          setSettings((prev) => ({ ...prev, loading: false }))
        }
      }
    }

    fetchSettings()

    return () => {
      isMounted = false
    }
  }, [])

  const calculateShipping = (subtotal: number) => {
    if (subtotal <= 0) return 0
    return subtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee
  }

  const calculateCodUpfront = (subtotal: number) => {
    if (subtotal <= 0 || settings.codUpfrontCharge <= 0) return 0
    return settings.codUpfrontCharge
  }

  const isFreeShipping = (subtotal: number) => {
    return subtotal > 0 && subtotal >= settings.freeShippingThreshold
  }

  const remainingForFreeShipping = (subtotal: number) => {
    return Math.max(0, settings.freeShippingThreshold - subtotal)
  }

  const progressPercentage = (subtotal: number) => {
    if (settings.freeShippingThreshold <= 0) return 100
    return Math.min(100, Math.round((subtotal / settings.freeShippingThreshold) * 100))
  }

  return {
    ...settings,
    calculateShipping,
    calculateCodUpfront,
    isFreeShipping,
    remainingForFreeShipping,
    progressPercentage,
  }
}


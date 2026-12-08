'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ChevronRight, ShoppingBag } from 'lucide-react'
import { Category, Product } from '@/types'
import { createClient } from '@/lib/supabase/client'
import ProductGrid from '@/components/products/ProductGrid'
import PopularPicks from '@/components/home/PopularPicks'
import { getCategoryProducts } from '@/lib/data/categories'

interface Props { category: Category }

export default function CategoryPageClient({ category }: Props) {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetch = async () => {
      setLoading(true)
      const supabase = createClient()
      const data = await getCategoryProducts(supabase, category)
      setProducts(data)
      setLoading(false)
    }
    fetch()
  }, [category])

  const isLaunchingSoon = !loading && products.length === 0

  return (
    <div className="min-h-screen bg-[#FAF9F6]">
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <nav className="flex items-center gap-2 text-sm text-gray-500 mb-3">
            <Link href="/" className="hover:text-[#B91C1C] transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3" />
            <Link href="/products" className="hover:text-[#B91C1C] transition-colors">Products</Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-[#2B1B17] font-semibold">{category.name}</span>
          </nav>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-3xl font-black text-[#2B1B17] tracking-tight">
              {category.name}
            </h1>
            {isLaunchingSoon && (
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FFF8F0] border border-[#D97706]/30 text-[#B45309] text-xs font-bold uppercase tracking-wider">
                Launching Soon
              </span>
            )}
          </div>

          {category.description && (
            <p className="text-gray-500 mt-1.5 max-w-2xl">{category.description}</p>
          )}

          {!loading && products.length > 0 && (
            <p className="text-sm text-gray-400 mt-1">
              {products.length} {products.length === 1 ? 'product' : 'products'}
            </p>
          )}
        </div>
      </div>

      {isLaunchingSoon ? (
        <>
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
            <div className="relative overflow-hidden rounded-3xl bg-white border border-[#EFE7DD] shadow-sm">
              <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                {/* Category Visual Preview */}
                <div className="md:col-span-5 relative h-56 sm:h-64 md:h-full min-h-[240px] bg-[#E9CDAF]">
                  {category.image_url ? (
                    <Image
                      src={category.image_url}
                      alt={category.name}
                      fill
                      sizes="(max-width: 768px) 100vw, 42vw"
                      className="object-cover object-center"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#FFF8F0]">
                      <ShoppingBag className="w-12 h-12 text-[#D97706]/40" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1F120B]/40 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-black/5" />
                </div>

                {/* Editorial Launching Soon Message + Recovery CTAs */}
                <div className="md:col-span-7 p-6 sm:p-10 lg:p-12 text-left">
                  <div className="inline-flex items-center px-3 py-1 rounded-full bg-[#FFF8F0] border border-[#D97706]/25 text-[#B45309] text-[11px] font-extrabold uppercase tracking-widest mb-4">
                    <span>Coming Soon to Crazilo</span>
                  </div>

                  <h2 className="font-heading text-2xl sm:text-3xl font-black text-[#2B1B17] tracking-tight mb-3">
                    {category.name} — Launching Soon
                  </h2>

                  <p className="text-sm sm:text-base text-gray-600 leading-relaxed max-w-xl mb-7">
                    We&apos;re hand-picking our finest, 100% natural {category.name.toLowerCase()} to bring you unmatched freshness and aroma. While this collection is getting ready, explore our customer favorites available right now.
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href="/products"
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#B91C1C] hover:bg-[#7F1D1D] text-white text-xs sm:text-sm font-bold uppercase tracking-wider shadow-sm hover:shadow transition-all"
                    >
                      <span>Explore All Products</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/"
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#FFF8F0] hover:bg-[#FDEBD3] text-[#2B1B17] border border-[#EFE7DD] text-xs sm:text-sm font-bold uppercase tracking-wider transition-colors"
                    >
                      <span>Back to Home</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Keep shoppers engaged with live Best Sellers instead of a dead end */}
          <div className="border-t border-[#EFE7DD]/70">
            <PopularPicks />
          </div>
        </>
      ) : (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <ProductGrid products={products} loading={loading} skeletonCount={8} cols={4} />
        </div>
      )}
    </div>
  )
}

'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import type { Category } from '@/types'

interface CategoryScrollProps {
  categories: Category[]
}

function getDesktopGridCols(count: number) {
  if (count <= 3) return 'lg:grid-cols-3'
  if (count === 4) return 'lg:grid-cols-4'
  if (count === 5) return 'lg:grid-cols-5'
  return 'lg:grid-cols-6'
}

export default function CategoryScroll({ categories }: CategoryScrollProps) {
  if (categories.length === 0) return null

  const useDesktopGrid = categories.length <= 6
  const desktopGridClass = useDesktopGrid
    ? `lg:grid ${getDesktopGridCols(categories.length)} lg:gap-5 xl:gap-6 lg:overflow-visible lg:pb-0`
    : ''

  return (
    <section className="pt-8 pb-4 sm:pt-11 sm:pb-6 bg-white select-none">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header — aligned with PopularPicks typography & brand crimson CTA */}
        <div className="flex items-end justify-between gap-4 mb-5 sm:mb-7">
          <div>
            <h2 className="font-heading text-lg sm:text-2xl font-black uppercase text-[#2B1B17] tracking-tight">
              Shop by Categories
            </h2>
          </div>

          <Link
            href="/products"
            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#B91C1C] hover:text-[#7F1D1D] transition-colors whitespace-nowrap"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </Link>
        </div>

        {/* Category Strip:
            - Mobile & Tablet: horizontal snap-scroll rail with edge peek for swipe affordance
            - Desktop (up to 6 categories): full-width fluid grid locked to the 1440px container edges
        */}
        <div
          className={`flex items-stretch gap-3.5 sm:gap-5 overflow-x-auto scrollbar-none pb-2 scroll-smooth snap-x snap-mandatory ${desktopGridClass}`}
        >
          {categories.map((item) => (
            <Link
              key={item.id}
              href={`/category/${item.slug}`}
              className={`group relative flex-shrink-0 snap-start w-[156px] sm:w-[210px] ${
                useDesktopGrid ? 'lg:w-full' : 'lg:w-[240px]'
              } aspect-[4/3] rounded-2xl sm:rounded-3xl overflow-hidden bg-[#E9CDAF] ring-1 ring-[#D9B99B]/45 hover:ring-[#B91C1C]/35 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300`}
            >
              {/* Category Studio Image */}
              {item.image_url ? (
                <Image
                  src={item.image_url}
                  alt={item.name}
                  fill
                  sizes="(max-width: 640px) 156px, (max-width: 1024px) 210px, 20vw"
                  className="object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
                />
              ) : (
                <div className="absolute inset-0 bg-[#E9CDAF]" />
              )}

              {/* Warm Espresso Bottom Gradient for Crisp Legibility without Muddy Grey Cast */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#1F120B]/75 via-[#1F120B]/15 to-transparent group-hover:from-[#1F120B]/85 transition-all duration-300" />

              {/* Label + Subtle Hover Arrow */}
              <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 z-10 flex items-center justify-center gap-1.5">
                <span className="text-[11px] sm:text-[13px] font-extrabold uppercase text-white tracking-[0.12em] leading-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)] group-hover:text-[#FFF8F0] transition-colors truncate">
                  {item.name}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-white/80 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300 flex-shrink-0 hidden sm:block" />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

import { useAsync } from "@/shared/hooks/use-async"
import { listLocales } from "@/entities/locales"
import { getLocale } from "@/entities/locales"
import { listRegions } from "@/entities/regions"
import { listCategories } from "@/entities/categories"
import LocalizedClientLink from "@/widgets/common/localized-client-link"
import CartButton from "@/widgets/layout/cart-button"
import SideMenu from "@/widgets/layout/side-menu"
import BrandMark from "@/widgets/common/brand-mark"
import { BookMarked, ChevronDown, UserRound } from "lucide-react"
import { useSeasonalTheme } from "@/providers/seasonal-theme-provider"
import BookSearch from "@/widgets/search/book-search"
import { HttpTypes } from "@/shared/types/http"

function CategoryDropdown({ categories }: { categories: HttpTypes.StoreProductCategory[] }) {
  return (
    <div className="group/categories relative hidden h-full items-center lg:flex">
      <button
        type="button"
        className="inline-flex h-10 items-center gap-2 rounded-full px-3 font-medium text-brand-ink transition-colors hover:bg-brand-mist hover:text-brand-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-forest/20"
        aria-haspopup="menu"
      >
        <BookMarked size={17} aria-hidden="true" />
        Danh mục
        <ChevronDown size={14} className="transition-transform group-hover/categories:rotate-180 group-focus-within/categories:rotate-180" aria-hidden="true" />
      </button>
      <div className="pointer-events-none absolute right-0 top-[calc(100%-8px)] w-72 translate-y-2 opacity-0 transition duration-150 group-hover/categories:pointer-events-auto group-hover/categories:translate-y-0 group-hover/categories:opacity-100 group-focus-within/categories:pointer-events-auto group-focus-within/categories:translate-y-0 group-focus-within/categories:opacity-100">
        <div className="overflow-hidden rounded-2xl border border-brand-gold/35 bg-brand-paper p-2 shadow-[0_18px_50px_rgba(31,55,43,0.16)]" role="menu">
          <p className="px-3 pb-2 pt-2 text-[10px] font-bold uppercase tracking-[0.18em] text-brand-clay">Khám phá tủ sách</p>
          <LocalizedClientLink href="/store" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-forest transition-colors hover:bg-brand-mist" role="menuitem">
            Tất cả sách <span aria-hidden="true">→</span>
          </LocalizedClientLink>
          <div className="my-1 border-t border-brand-sand/70" />
          {categories.map((category) => (
            <LocalizedClientLink
              key={category.id}
              href={`/categories/${category.handle}`}
              className="block rounded-xl px-3 py-2.5 text-sm text-brand-ink/75 transition-colors hover:bg-brand-cream hover:text-brand-forest"
              role="menuitem"
            >
              {category.name}
            </LocalizedClientLink>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function Nav() {
  const { christmasEnabled } = useSeasonalTheme()
  const { data } = useAsync(
    () => Promise.all([listRegions().catch(() => []), listLocales(), listCategories().catch(() => [])]),
    []
  )
  const [regions, locales, categories] = data ?? [[], null, []]
  const currentLocale = getLocale()
  const rootCategory = categories?.find((category) => category.handle === "books")
  const navCategories = (rootCategory?.category_children ?? categories ?? [])
    .filter((category) => category.handle !== "books")
    .slice(0, 8)

  return (
    <div className="sticky top-0 inset-x-0 z-50 group shadow-[0_1px_0_rgba(31,41,36,0.08)]">
      <div className={christmasEnabled ? "christmas-announcement px-4 py-2 text-center text-[10px] font-medium uppercase tracking-[0.14em] sm:text-xs" : "bg-brand-forest px-4 py-2 text-center text-[10px] font-medium uppercase tracking-[0.14em] text-brand-cream sm:text-xs"}>
        {christmasEnabled ? "Giáng Sinh an lành · Gói quà chỉn chu · Trao sách, trao ấm áp" : "Sách chọn lọc · Đóng gói cẩn thận · Hỗ trợ tận tâm"}
      </div>
      <header className="relative mx-auto bg-brand-paper/95 backdrop-blur-xl">
        <nav className="content-container grid min-h-[4.75rem] w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 py-2 text-sm text-brand-ink md:grid-cols-[auto_minmax(280px,1fr)_auto] md:gap-x-6 md:py-3 xl:gap-x-10">
          <LocalizedClientLink href="/" className="rounded-full" data-testid="nav-store-link">
            <BrandMark compact />
          </LocalizedClientLink>

          <div className="hidden min-w-0 md:block">
            <BookSearch className="mx-auto max-w-none" />
          </div>

          <div className="flex h-full items-center justify-end gap-x-1 sm:gap-x-2">
            <div className="h-full lg:hidden">
              <SideMenu regions={regions} locales={locales} currentLocale={currentLocale} categories={navCategories} />
            </div>
            <CategoryDropdown categories={navCategories} />
            <div className="hidden items-center md:flex">
              <LocalizedClientLink
                className="inline-flex items-center gap-2 rounded-full px-3 py-2 font-medium transition-colors hover:bg-brand-mist hover:text-brand-forest"
                href="/account"
                data-testid="nav-account-link"
              >
                <UserRound size={17} aria-hidden="true" />
                Tài khoản
              </LocalizedClientLink>
            </div>
            <CartButton />
          </div>

          <div className="col-span-3 min-w-0 pb-1 md:hidden">
            <BookSearch className="h-10 max-w-none" />
          </div>
        </nav>
      </header>
    </div>
  )
}

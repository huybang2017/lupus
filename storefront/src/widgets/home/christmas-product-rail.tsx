import { listProducts } from "@/entities/products"
import { useAsync } from "@/shared/hooks/use-async"
import { HttpTypes } from "@/shared/types/http"
import LocalizedClientLink from "@/widgets/common/localized-client-link"
import ProductPreview from "@/widgets/products/product-preview"
import { ArrowRight, Gift, Sparkles } from "lucide-react"

export default function ChristmasProductRail({
  collection,
  region,
}: {
  collection: HttpTypes.StoreCollection
  region: HttpTypes.StoreRegion
}) {
  const { data } = useAsync(
    () =>
      listProducts({
        regionId: region.id,
        queryParams: { collection_id: collection.id, limit: 8 },
      }),
    [region.id, collection.id]
  )
  const products = data?.response.products

  if (!products?.length) return null

  return (
    <section id="tu-sach-giang-sinh" className="relative overflow-hidden bg-[#f1eadb] py-16 lg:py-24" aria-labelledby="christmas-books-heading">
      <div className="absolute -left-28 -top-28 h-72 w-72 rounded-full bg-[#9b2f3f]/10 blur-3xl" aria-hidden="true" />
      <div className="absolute -bottom-40 right-0 h-96 w-96 rounded-full bg-[#183b2c]/10 blur-3xl" aria-hidden="true" />
      <div className="content-container relative">
        <div className="mb-10 flex flex-col gap-6 border-b border-[#b79c65]/35 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8e2b3a]">
              <Sparkles size={14} aria-hidden="true" />
              Tuyển chọn theo mùa
            </p>
            <h2 id="christmas-books-heading" className="mt-3 font-display text-4xl font-semibold tracking-tight text-[#173a2c] sm:text-5xl">
              Tủ sách Giáng Sinh
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-brand-ink/60 sm:text-base">
              Từ phép màu, lòng nhân ái đến những món quà được trao bằng cả trái tim — bốn tác phẩm để mùa lễ hội thêm trọn vẹn.
            </p>
          </div>
          <LocalizedClientLink
            href={`/collections/${collection.handle}`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full border border-[#173a2c]/20 bg-[#fffaf0] px-5 text-sm font-semibold text-[#173a2c] transition-colors hover:border-[#173a2c]/50 sm:self-auto"
          >
            Xem trọn bộ <ArrowRight size={15} aria-hidden="true" />
          </LocalizedClientLink>
        </div>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4">
          {products.slice(0, 4).map((product) => (
            <li key={product.id} className="relative rounded-[1.6rem] bg-[#fffaf0]/75 p-3 shadow-[0_18px_50px_-38px_rgba(23,58,44,0.75)] sm:p-4">
              <span className="absolute -right-2 -top-2 z-20 grid h-9 w-9 place-items-center rounded-full bg-[#8e2b3a] text-[#f7e7b9] shadow-md" aria-hidden="true">
                <Gift size={16} />
              </span>
              <ProductPreview product={product} region={region} isFeatured />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

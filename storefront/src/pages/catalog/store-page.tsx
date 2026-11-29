import { useCountryRegion } from "@/providers/region-provider"
import { usePageTitle } from "@/shared/hooks/use-page-title"
import { useSearchParams } from "@/shared/navigation/router"
import { parseOptionValueIds } from "@/shared/utils/product-option-filters"
import { SortOptions } from "@/widgets/store/sort-products"
import StoreTemplate from "@/widgets/store/store-template"

export function StorePage() {
  const { countryCode } = useCountryRegion()
  const searchParams = useSearchParams()
  const sortBy = (searchParams.get("sortBy") ?? undefined) as SortOptions | undefined
  const page = searchParams.get("page") ?? undefined
  const query = searchParams.get("q")?.trim() || undefined
  const optionValueIds = parseOptionValueIds(searchParams)
  usePageTitle(
    query ? `Tìm “${query}” | Lupus Books` : "Tất cả sách | Lupus Books",
    query ? `Kết quả tìm kiếm sách cho ${query}.` : "Khám phá toàn bộ tủ sách được chọn lọc tại Lupus Books."
  )

  return (
    <StoreTemplate
      sortBy={sortBy}
      page={page}
      countryCode={countryCode}
      optionValueIds={optionValueIds}
      query={query}
    />
  )
}

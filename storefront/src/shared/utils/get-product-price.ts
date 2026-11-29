import { HttpTypes } from "@/shared/types/http"
import { getPercentageDiff } from "@/shared/utils/get-percentage-diff"
import { convertToLocale } from "@/shared/formatting/money"
import { isElectronicBookVariant } from "@/shared/utils/book-format"

type VariantWithPrice = HttpTypes.StoreProductVariant & {
  calculated_price?: {
    calculated_amount: number
    original_amount: number
    currency_code: string
    calculated_price?: {
      price_list_type?: string | null
    }
  }
}

export const getPricesForVariant = (variant: VariantWithPrice) => {
  if (!variant?.calculated_price?.calculated_amount) {
    return null
  }

  return {
    calculated_price_number: variant.calculated_price.calculated_amount,
    calculated_price: convertToLocale({
      amount: variant.calculated_price.calculated_amount,
      currency_code: variant.calculated_price.currency_code,
    }),
    original_price_number: variant.calculated_price.original_amount,
    original_price: convertToLocale({
      amount: variant.calculated_price.original_amount,
      currency_code: variant.calculated_price.currency_code,
    }),
    currency_code: variant.calculated_price.currency_code,
    price_type: variant.calculated_price.calculated_price?.price_list_type ?? "",
    percentage_diff: getPercentageDiff(variant.calculated_price.original_amount, variant.calculated_price.calculated_amount),
  }
}

export function getProductPrice({ product, variantId }: { product: HttpTypes.StoreProduct; variantId?: string }) {
  if (!product || !product.id) {
    throw new Error("Thiếu thông tin sách để tính giá.")
  }

  const visibleVariants = product.variants?.filter(
    (variant) => !isElectronicBookVariant(variant) || variant.metadata?.ebook_available
  ) ?? []

  const cheapestPrice = () => {
    if (!visibleVariants.length) {
      return null
    }

    const cheapestVariant = (visibleVariants as VariantWithPrice[])
      .filter((v) => !!v.calculated_price)
      .sort((a, b) => (a.calculated_price?.calculated_amount ?? 0) - (b.calculated_price?.calculated_amount ?? 0))[0]

    return getPricesForVariant(cheapestVariant)
  }

  const variantPrice = () => {
    if (!product || !variantId) {
      return null
    }

    const variant = visibleVariants.find((v) => v.id === variantId || v.sku === variantId) as VariantWithPrice | undefined

    if (!variant) {
      return null
    }

    return getPricesForVariant(variant)
  }

  return {
    product,
    cheapestPrice: cheapestPrice(),
    variantPrice: variantPrice(),
  }
}

import { listCartShippingMethods } from "@/entities/fulfillment"
import { listCartPaymentMethods } from "@/entities/payment"
import { useAsync } from "@/shared/hooks/use-async"
import { HttpTypes } from "@/shared/types/http"
import Addresses from "@/widgets/checkout/addresses"
import Payment from "@/widgets/checkout/payment"
import Review from "@/widgets/checkout/review"
import Shipping from "@/widgets/checkout/shipping"
import { PageLoadError, PageLoading } from "@/widgets/common/page-state"
import DigitalDelivery from "@/widgets/checkout/digital-delivery"

export default function CheckoutForm({
  cart,
  customer,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
}) {
  const requiresShipping = cart?.items?.some((item) => item.requires_shipping !== false) ?? true
  const hasEbook = cart?.items?.some((item) => item.requires_shipping === false) ?? false
  // Options depend on the address and what is in the cart (the starter re-fetches them when the cart cache tag changes)
  const optionsKey = cart
    ? [
        cart.id,
        cart.region?.id,
        cart.shipping_address?.country_code,
        cart.shipping_address?.address_1,
        cart.shipping_address?.address_2,
        cart.shipping_address?.city,
        cart.shipping_address?.province,
        cart.subtotal,
        cart.items?.map((item) => `${item.id}:${item.quantity}`).join(","),
      ].join("|")
    : ""

  const { data, error, loading, reload } = useAsync(async () => {
    if (!cart) {
      return null
    }
    const [shippingMethods, paymentMethods] = await Promise.all([
      requiresShipping ? listCartShippingMethods(cart.id) : Promise.resolve([]),
      listCartPaymentMethods(cart.region?.id ?? ""),
    ])
    return { shippingMethods, paymentMethods }
  }, [optionsKey, requiresShipping])

  if (!cart) {
    return null
  }

  if (loading) {
    return <PageLoading compact message="Đang tìm phương thức giao hàng và thanh toán…" />
  }

  if (error) {
    return (
      <PageLoadError
        compact
        title="Chưa thể chuẩn bị thanh toán"
        description={
          error instanceof Error
            ? error.message
            : "Không thể tải phương thức giao hàng hoặc thanh toán. Vui lòng kiểm tra cấu hình cửa hàng rồi thử lại."
        }
        onRetry={reload}
      />
    )
  }

  if (!data || !data.shippingMethods || !data.paymentMethods) {
    return (
      <PageLoadError
        compact
        title="Thiếu cấu hình thanh toán"
        description="Cửa hàng chưa có đủ phương thức giao hàng hoặc thanh toán cho khu vực này."
      />
    )
  }

  return (
    <div className="w-full grid grid-cols-1 gap-y-8">
      {requiresShipping && hasEbook && customer ? <DigitalDelivery customer={customer} mixed /> : null}

      {requiresShipping ? <Addresses cart={cart} customer={customer} /> : customer ? <DigitalDelivery customer={customer} /> : null}

      {requiresShipping && <Shipping cart={cart} availableShippingMethods={data.shippingMethods} />}

      <Payment
        cart={cart}
        availablePaymentMethods={hasEbook
          ? data.paymentMethods.filter((method) => !["manual", "pp_system_default"].includes(method.id))
          : data.paymentMethods}
      />

      <Review cart={cart} />
    </div>
  )
}

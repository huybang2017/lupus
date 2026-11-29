import { useCart } from "@/entities/cart"
import { useCustomer } from "@/entities/customer"
import { usePageTitle } from "@/shared/hooks/use-page-title"
import { notFound } from "@/shared/navigation/router"
import CheckoutForm from "@/widgets/checkout/checkout-form"
import CheckoutSummary from "@/widgets/checkout/checkout-summary"
import { PageLoading } from "@/widgets/common/page-state"
import LocalizedClientLink from "@/widgets/common/localized-client-link"
import { LockKeyhole } from "lucide-react"

export function CheckoutPage() {
  const { cart, loaded } = useCart()
  const { customer, loaded: customerLoaded } = useCustomer()
  usePageTitle("Thanh toán", "Hoàn tất địa chỉ, giao hàng và thanh toán cho đơn sách của bạn.")

  if (!loaded || !customerLoaded) {
    return <PageLoading message="Đang chuẩn bị trang thanh toán…" />
  }
  if (!cart) {
    return notFound()
  }
  const hasEbook = cart.items?.some((item) => item.requires_shipping === false) ?? false
  if (hasEbook && !customer) {
    return (
      <div className="content-container grid min-h-[65vh] place-items-center py-16">
        <div className="max-w-xl rounded-3xl border border-brand-gold/40 bg-brand-paper p-8 text-center shadow-book sm:p-11">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-mist text-brand-forest"><LockKeyhole size={24} aria-hidden="true" /></span>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-brand-clay">Bảo vệ quyền sở hữu số</p>
          <h1 className="mt-2 font-editorial text-3xl font-semibold text-brand-forest">Đăng nhập để mua e-book</h1>
          <p className="mt-3 text-sm leading-6 text-brand-ink/65">Tài khoản giúp hệ thống lưu sách vào thư viện và cho phép bạn tải lại PDF/EPUB bất cứ lúc nào. Giỏ hàng hiện tại sẽ được giữ nguyên.</p>
          <LocalizedClientLink href="/account" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-brand-forest px-6 text-sm font-semibold text-white">Đăng nhập hoặc đăng ký</LocalizedClientLink>
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-brand-cream/60 content-container gap-y-8 small:grid-cols-[1fr_416px] small:gap-x-12 medium:gap-x-20 py-8 small:py-12">
      <CheckoutForm cart={cart} customer={customer} />
      <CheckoutSummary cart={cart} />
    </div>
  )
}

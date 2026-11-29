import { HttpTypes } from "@/shared/types/http"
import { usePathname, useRouter, useSearchParams } from "@/shared/navigation/router"
import { Button, Heading } from "@/widgets/common/ui"
import { CheckCircleSolid } from "@/widgets/common/icons"
import { MailCheck, ShieldCheck, TriangleAlert } from "lucide-react"

export default function DigitalDelivery({ customer, mixed = false }: { customer: HttpTypes.StoreCustomer; mixed?: boolean }) {
  const search = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const step = search.get("step")
  const isOpen = !step || step === "address" || step === "delivery"
  const query = new URLSearchParams(search)
  query.set("step", "payment")
  const suspiciousEmail = /@(gamil|gmial|gmai)\.com$/i.test(customer.email ?? "")

  if (mixed) {
    return (
      <section className="rounded-2xl border border-brand-gold/35 bg-brand-mist/55 p-5 shadow-book sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-forest text-white"><MailCheck size={19} aria-hidden="true" /></span>
          <div>
            <p className="text-sm font-semibold text-brand-forest">E-book trong đơn được giao riêng</p>
            <p className="mt-1 text-sm leading-6 text-brand-ink/65">
              E-book sẽ vào Thư viện của tôi ngay sau khi thanh toán; sách giấy vẫn được giao theo địa chỉ bạn chọn bên dưới. Email nhận link: <strong>{customer.email}</strong>.
            </p>
          </div>
        </div>
        {suspiciousEmail && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900" role="alert">
            <TriangleAlert className="mt-0.5 shrink-0" size={15} aria-hidden="true" /> Địa chỉ email có vẻ bị gõ nhầm “gmail”. Hãy sửa email tài khoản trước khi thanh toán để nhận được thư.
          </p>
        )}
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-brand-gold/35 bg-brand-paper p-5 shadow-book sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <Heading level="h2" className="font-editorial flex items-center gap-2 text-3xl-regular text-brand-ink">
          Giao sách điện tử {!isOpen && <CheckCircleSolid className="text-brand-forest" />}
        </Heading>
        {!isOpen && <button type="button" className="text-sm font-medium text-brand-clay" onClick={() => router.push(`${pathname}?step=delivery`)}>Xem lại</button>}
      </div>
      {isOpen ? (
        <div className="mt-5">
          <div className="rounded-2xl border border-brand-gold/35 bg-brand-cream/60 p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-forest text-white"><MailCheck size={19} aria-hidden="true" /></span>
              <div>
                <p className="text-sm font-semibold text-brand-forest">Nhận ngay trong Thư viện của tôi</p>
                <p className="mt-1 text-sm leading-6 text-brand-ink/65">Quyền tải PDF và EPUB sẽ được cấp cho <strong>{customer.email}</strong> sau khi thanh toán thành công. Email xác nhận cũng được gửi đến địa chỉ này.</p>
              </div>
            </div>
            <p className="mt-4 flex items-center gap-2 border-t border-brand-gold/30 pt-4 text-xs leading-5 text-brand-ink/50"><ShieldCheck size={15} aria-hidden="true" /> Không cần địa chỉ nhận hàng và không tính phí vận chuyển.</p>
            {suspiciousEmail && (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900" role="alert">
                <TriangleAlert className="mt-0.5 shrink-0" size={15} aria-hidden="true" /> Địa chỉ email có vẻ bị gõ nhầm “gmail”. Hãy sửa email tài khoản trước khi thanh toán để nhận được thư.
              </p>
            )}
          </div>
          <Button className="mt-5" size="large" onClick={() => router.push(`${pathname}?${query.toString()}`)}>Tiếp tục thanh toán</Button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-brand-ink/60">Giao vào tài khoản {customer.email}</p>
      )}
    </section>
  )
}

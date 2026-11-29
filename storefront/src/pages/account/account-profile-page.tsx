import { useCustomer } from "@/entities/customer"
import { usePageTitle } from "@/shared/hooks/use-page-title"
import { notFound } from "@/shared/navigation/router"
import ProfileEmail from "@/widgets/account/profile-email"
import ProfileName from "@/widgets/account/profile-name"
import ProfilePhone from "@/widgets/account/profile-phone"

function ProfileDivider() {
  return <div className="h-px w-full bg-brand-gold/40" />
}

export function AccountProfilePage() {
  const { customer } = useCustomer()
  usePageTitle("Hồ sơ", "Xem và cập nhật hồ sơ Lupus Books của bạn.")

  if (!customer) {
    return notFound()
  }

  return (
    <div className="w-full text-brand-ink" data-testid="profile-page-wrapper">
      <div className="mb-8 flex flex-col gap-y-3 border-b border-brand-gold/40 pb-6">
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-clay">Thông tin độc giả</span>
        <h1 className="font-serif text-3xl font-semibold">Hồ sơ cá nhân</h1>
        <p className="max-w-2xl text-base-regular text-brand-ink/70">
          Xem và cập nhật họ tên, email cùng số điện thoại của bạn. Địa chỉ nhận hàng được quản lý riêng trong mục Địa chỉ.
        </p>
      </div>
      <div className="flex flex-col gap-y-8 w-full">
        <ProfileName customer={customer} />
        <ProfileDivider />
        <ProfileEmail customer={customer} />
        <ProfileDivider />
        <ProfilePhone customer={customer} />
      </div>
    </div>
  )
}

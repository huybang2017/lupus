import { setAddresses } from "@/entities/cart"
import { CheckCircleSolid } from "@/widgets/common/icons"
import { HttpTypes } from "@/shared/types/http"
import Divider from "@/widgets/common/divider"
import { Heading, Text } from "@/widgets/common/ui"
import Spinner from "@/widgets/common/icons/spinner"
import { usePathname, useRouter, useSearchParams } from "@/shared/navigation/router"
import { useActionState } from "react"
import ErrorMessage from "@/widgets/checkout/error-message"
import ShippingAddress from "@/widgets/checkout/shipping-address"
import { SubmitButton } from "@/widgets/checkout/submit-button"

const Addresses = ({
  cart,
  customer,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
}) => {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = searchParams.get("step") === "address"

  const handleEdit = () => {
    router.push(pathname + "?step=address")
  }

  const [message, formAction] = useActionState(setAddresses, null)

  return (
    <div className="rounded-2xl border border-brand-gold/35 bg-brand-paper p-5 shadow-book sm:p-7">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className="font-editorial flex flex-row text-3xl-regular gap-x-2 items-baseline text-brand-ink"
        >
          Địa chỉ giao hàng
          {!isOpen && <CheckCircleSolid className="text-brand-forest" />}
        </Heading>
        {!isOpen && cart?.shipping_address && (
          <Text>
            <button
              onClick={handleEdit}
              className="font-medium text-brand-clay hover:text-brand-clay-dark"
              data-testid="edit-address-button"
            >
              Chỉnh sửa
            </button>
          </Text>
        )}
      </div>
      {isOpen ? (
        <form action={formAction}>
          <div className="pb-8">
            <ShippingAddress
              customer={customer}
              cart={cart}
            />
            <SubmitButton className="mt-6" data-testid="submit-address-button">
              Tiếp tục chọn giao hàng
            </SubmitButton>
            <ErrorMessage error={message} data-testid="address-error-message" />
          </div>
        </form>
      ) : (
        <div>
          <div className="text-small-regular">
            {cart && cart.shipping_address ? (
              <div className="flex items-start gap-x-8">
                <div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2">
                  <div
                    className="flex flex-col"
                    data-testid="shipping-address-summary"
                  >
                    <Text className="txt-medium-plus text-brand-ink mb-1">
                      Địa chỉ giao hàng
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.first_name}{" "}
                      {cart.shipping_address.last_name}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.address_1}{" "}
                      {cart.shipping_address.address_2}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.city}
                      {cart.shipping_address.province
                        ? `, ${cart.shipping_address.province}`
                        : ""}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.country_code?.toUpperCase()}
                    </Text>
                  </div>

                  <div
                    className="flex flex-col"
                    data-testid="shipping-contact-summary"
                  >
                    <Text className="txt-medium-plus text-brand-ink mb-1">
                      Thông tin liên hệ
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.phone}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.email}
                    </Text>
                  </div>

                </div>
              </div>
            ) : (
              <div>
                <Spinner />
              </div>
            )}
          </div>
        </div>
      )}
      <Divider className="mt-8 border-brand-gold/30" />
    </div>
  )
}

export default Addresses

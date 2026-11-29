import { Radio, RadioGroup } from "@headlessui/react"
import { setShippingMethod } from "@/entities/cart"
import { calculatePriceForShippingOption } from "@/entities/fulfillment"
import { convertToLocale } from "@/shared/formatting/money"
import { CheckCircleSolid, Loader } from "@/widgets/common/icons"
import { HttpTypes } from "@/shared/types/http"
import ErrorMessage from "@/widgets/checkout/error-message"
import Divider from "@/widgets/common/divider"
import LupusRadio from "@/widgets/common/radio"
import { Button, clx, Heading, Text } from "@/widgets/common/ui"
import { usePathname, useRouter, useSearchParams } from "@/shared/navigation/router"
import { useEffect, useState } from "react"

const PICKUP_OPTION_ON = "__PICKUP_ON"
const PICKUP_OPTION_OFF = "__PICKUP_OFF"

type ShippingProps = {
  cart: HttpTypes.StoreCart
  availableShippingMethods: HttpTypes.StoreCartShippingOption[] | null
}

function formatAddress(address: HttpTypes.StoreCartAddress) {
  if (!address) {
    return ""
  }

  let ret = ""

  if (address.address_1) {
    ret += ` ${address.address_1}`
  }

  if (address.address_2) {
    ret += `, ${address.address_2}`
  }

  if (address.city) {
    ret += `, ${address.city}`
  }

  if (address.province) {
    ret += `, ${address.province}`
  }

  if (address.country_code) {
    ret += `, ${address.country_code.toUpperCase()}`
  }

  return ret
}

const Shipping: React.FC<ShippingProps> = ({
  cart,
  availableShippingMethods,
}) => {
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingPrices, setIsLoadingPrices] = useState(true)

  const [showPickupOptions, setShowPickupOptions] =
    useState<string>(PICKUP_OPTION_OFF)
  const [calculatedPricesMap, setCalculatedPricesMap] = useState<
    Record<string, number>
  >({})
  const [error, setError] = useState<string | null>(null)
  const [shippingMethodId, setShippingMethodId] = useState<string | null>(
    cart.shipping_methods?.at(-1)?.shipping_option_id || null
  )

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = searchParams.get("step") === "delivery"

  const _shippingMethods = availableShippingMethods?.filter(
    (sm) => (sm as unknown as { service_zone?: { fulfillment_set?: { type?: string; location?: { address: HttpTypes.StoreCartAddress } } } }).service_zone?.fulfillment_set?.type !== "pickup"
  )

  const _pickupMethods = availableShippingMethods?.filter(
    (sm) => (sm as unknown as { service_zone?: { fulfillment_set?: { type?: string; location?: { address: HttpTypes.StoreCartAddress } } } }).service_zone?.fulfillment_set?.type === "pickup"
  )

  const hasPickupOptions = !!_pickupMethods?.length

  useEffect(() => {
    setIsLoadingPrices(true)

    if (_shippingMethods?.length) {
      const pricesMap: Record<string, number> = {}
      const promises = _shippingMethods
        .filter((sm) => sm.price_type === "calculated")
        .filter((sm) => {
          const inlineAmount = sm.calculated_price?.calculated_amount ?? sm.amount
          if (typeof inlineAmount === "number") {
            pricesMap[sm.id] = inlineAmount
            return false
          }
          return true
        })
        .map((sm) => calculatePriceForShippingOption(sm.id, cart.id))

      setCalculatedPricesMap(pricesMap)
      if (promises.length) {
        Promise.allSettled(promises).then((res) => {
          const resolvedPrices = { ...pricesMap }
          res
            .filter((r) => r.status === "fulfilled")
            .forEach((p) => {
              if (p.value?.id) {
                resolvedPrices[p.value.id] = p.value.amount ?? 0
              }
            })

          setCalculatedPricesMap(resolvedPrices)
          setIsLoadingPrices(false)
        })
      } else {
        setIsLoadingPrices(false)
      }
    } else {
      setCalculatedPricesMap({})
      setIsLoadingPrices(false)
    }

    if (_pickupMethods?.find((m) => m.id === shippingMethodId)) {
      setShowPickupOptions(PICKUP_OPTION_ON)
    }
  }, [availableShippingMethods])

  const handleEdit = () => {
    router.push(pathname + "?step=delivery", { scroll: false })
  }

  const handleSubmit = () => {
    router.push(pathname + "?step=payment", { scroll: false })
  }

  const handleSetShippingMethod = async (
    id: string,
    variant: "shipping" | "pickup"
  ) => {
    setError(null)

    if (variant === "pickup") {
      setShowPickupOptions(PICKUP_OPTION_ON)
    } else {
      setShowPickupOptions(PICKUP_OPTION_OFF)
    }

    let currentId: string | null = null
    setIsLoading(true)
    setShippingMethodId((prev) => {
      currentId = prev
      return id
    })

    await setShippingMethod({ cartId: cart.id, shippingMethodId: id })
      .then((updatedCart) => {
        const persisted = updatedCart.shipping_methods?.some(
          (method) => method.shipping_option_id === id
        )
        if (!persisted) {
          throw new Error("Phương thức giao hàng chưa được lưu. Vui lòng chọn lại hoặc thử lại sau.")
        }
      })
      .catch((err) => {
        setShippingMethodId(currentId)

        setError(err.message)
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  useEffect(() => {
    setError(null)
  }, [isOpen])

  return (
    <div className="rounded-2xl border border-brand-gold/35 bg-brand-paper p-5 shadow-book sm:p-7">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className={clx(
            "font-editorial flex flex-row text-3xl-regular gap-x-2 items-baseline text-brand-ink",
            {
              "opacity-50 pointer-events-none select-none":
                !isOpen && cart.shipping_methods?.length === 0,
            }
          )}
        >
          Giao hàng
          {!isOpen && (cart.shipping_methods?.length ?? 0) > 0 && (
            <CheckCircleSolid className="text-brand-forest" />
          )}
        </Heading>
        {!isOpen &&
          cart?.shipping_address &&
          cart?.email && (
            <Text>
              <button
                onClick={handleEdit}
                className="font-medium text-brand-clay hover:text-brand-clay-dark"
                data-testid="edit-delivery-button"
              >
                Chỉnh sửa
              </button>
            </Text>
          )}
      </div>
      {isOpen ? (
        <>
          <div className="grid">
            <div className="flex flex-col">
              <span className="font-medium txt-medium text-brand-ink">
                Phương thức giao hàng
              </span>
              <span className="mb-4 text-brand-ink/60 txt-medium">
                Bạn muốn nhận đơn sách theo cách nào?
              </span>
            </div>
            <div data-testid="delivery-options-container">
              <div className="pb-8 md:pt-0 pt-2">
                {!availableShippingMethods?.length && (
                  <div className="rounded-xl border border-brand-gold/40 bg-brand-cream/70 p-4 text-sm leading-6 text-brand-ink/70" role="status">
                    Chưa có phương thức giao hàng cho địa chỉ này. Vui lòng kiểm tra lại địa chỉ hoặc cấu hình giao hàng trong trang quản trị.
                  </div>
                )}
                {hasPickupOptions && (
                  <RadioGroup
                    value={showPickupOptions}
                    onChange={(_value) => {
                      const id = _pickupMethods.find(
                        (option) => !option.insufficient_inventory
                      )?.id

                      if (id) {
                        handleSetShippingMethod(id, "pickup")
                      }
                    }}
                  >
                    <Radio
                      value={PICKUP_OPTION_ON}
                      data-testid="delivery-option-radio"
                      className={clx(
                        "flex items-center justify-between text-small-regular cursor-pointer py-4 border border-brand-gold/40 rounded-xl bg-brand-paper px-5 sm:px-8 mb-2 transition-colors hover:border-brand-forest/50 hover:bg-brand-cream/50",
                        {
                          "border-brand-forest bg-brand-cream/70":
                            showPickupOptions === PICKUP_OPTION_ON,
                        }
                      )}
                    >
                      <div className="flex items-center gap-x-4">
                        <LupusRadio
                          checked={showPickupOptions === PICKUP_OPTION_ON}
                        />
                        <span className="text-base-regular">
                          Nhận sách tại cửa hàng
                        </span>
                      </div>
                      <span className="justify-self-end text-ui-fg-base">
                        -
                      </span>
                    </Radio>
                  </RadioGroup>
                )}
                <RadioGroup
                  value={shippingMethodId}
                  onChange={(v) => {
                    if (v) {
                      return handleSetShippingMethod(v, "shipping")
                    }
                  }}
                >
                  {_shippingMethods?.map((option) => {
                    const isDisabled =
                      option.price_type === "calculated" &&
                      !isLoadingPrices &&
                      typeof calculatedPricesMap[option.id] !== "number"

                    return (
                      <Radio
                        key={option.id}
                        value={option.id}
                        data-testid="delivery-option-radio"
                        disabled={isDisabled}
                        className={clx(
                          "flex items-center justify-between text-small-regular cursor-pointer py-4 border border-brand-gold/40 rounded-xl bg-brand-paper px-5 sm:px-8 mb-2 transition-colors hover:border-brand-forest/50 hover:bg-brand-cream/50",
                          {
                            "border-brand-forest bg-brand-cream/70":
                              option.id === shippingMethodId,
                            "hover:shadow-brders-none cursor-not-allowed":
                              isDisabled,
                          }
                        )}
                      >
                        <div className="flex items-center gap-x-4">
                          <LupusRadio
                            checked={option.id === shippingMethodId}
                          />
                          <span className="flex flex-col">
                            <span className="text-base-regular">{option.name}</span>
                            {option.price_type === "calculated" ? (
                              <span className="mt-1 text-xs text-brand-ink/55">
                                Cước GHN theo địa chỉ và khối lượng đơn hàng
                              </span>
                            ) : null}
                          </span>
                        </div>
                        <span className="justify-self-end text-ui-fg-base">
                          {option.price_type === "flat" ? (
                            convertToLocale({
                              amount: option.amount!,
                              currency_code: cart?.currency_code,
                            })
                          ) : typeof calculatedPricesMap[option.id] === "number" ? (
                            convertToLocale({
                              amount: calculatedPricesMap[option.id],
                              currency_code: cart?.currency_code,
                            })
                          ) : isLoadingPrices ? (
                            <Loader />
                          ) : (
                            "-"
                          )}
                        </span>
                      </Radio>
                    )
                  })}
                </RadioGroup>
              </div>
            </div>
          </div>

          {showPickupOptions === PICKUP_OPTION_ON && (
            <div className="grid">
              <div className="flex flex-col">
                <span className="font-medium txt-medium text-brand-ink">
                  Cửa hàng
                </span>
                <span className="mb-4 text-brand-ink/60 txt-medium">
                  Chọn cửa hàng thuận tiện với bạn
                </span>
              </div>
              <div data-testid="delivery-options-container">
                <div className="pb-8 md:pt-0 pt-2">
                  <RadioGroup
                    value={shippingMethodId}
                    onChange={(v) => {
                      if (v) {
                        return handleSetShippingMethod(v, "pickup")
                      }
                    }}
                  >
                    {_pickupMethods?.map((option) => {
                      return (
                        <Radio
                          key={option.id}
                          value={option.id}
                          disabled={option.insufficient_inventory}
                          data-testid="delivery-option-radio"
                          className={clx(
                            "flex items-center justify-between text-small-regular cursor-pointer py-4 border border-brand-gold/40 rounded-xl bg-brand-paper px-5 sm:px-8 mb-2 transition-colors hover:border-brand-forest/50 hover:bg-brand-cream/50",
                            {
                              "border-brand-forest bg-brand-cream/70":
                                option.id === shippingMethodId,
                              "hover:shadow-brders-none cursor-not-allowed":
                                option.insufficient_inventory,
                            }
                          )}
                        >
                          <div className="flex items-start gap-x-4">
                            <LupusRadio
                              checked={option.id === shippingMethodId}
                            />
                            <div className="flex flex-col">
                              <span className="text-base-regular">
                                {option.name}
                              </span>
                              <span className="text-base-regular text-ui-fg-muted">
                                {formatAddress(
                                  (option as unknown as { service_zone?: { fulfillment_set?: { location?: { address: HttpTypes.StoreCartAddress } } } }).service_zone?.fulfillment_set?.location
                                    ?.address as HttpTypes.StoreCartAddress
                                )}
                              </span>
                            </div>
                          </div>
                          <span className="justify-self-end text-ui-fg-base">
                            {convertToLocale({
                              amount: option.amount!,
                              currency_code: cart?.currency_code,
                            })}
                          </span>
                        </Radio>
                      )
                    })}
                  </RadioGroup>
                </div>
              </div>
            </div>
          )}

          <div>
            <ErrorMessage
              error={error}
              data-testid="delivery-option-error-message"
            />
            <Button
              size="large"
              className="mt-2"
              onClick={handleSubmit}
              isLoading={isLoading}
              disabled={!cart.shipping_methods?.[0]}
              data-testid="submit-delivery-option-button"
            >
              Tiếp tục thanh toán
            </Button>
          </div>
        </>
      ) : (
        <div>
          <div className="text-small-regular">
            {cart && (cart.shipping_methods?.length ?? 0) > 0 && (
              <div className="flex flex-col w-full sm:w-1/3">
                <Text className="txt-medium-plus text-brand-ink mb-1">
                  Phương thức
                </Text>
                <Text className="txt-medium text-ui-fg-subtle">
                  {cart.shipping_methods!.at(-1)!.name}{" "}
                  {convertToLocale({
                    amount: cart.shipping_methods!.at(-1)!.amount!,
                    currency_code: cart?.currency_code,
                  })}
                </Text>
              </div>
            )}
          </div>
        </div>
      )}
      <Divider className="mt-8 border-brand-gold/30" />
    </div>
  )
}

export default Shipping

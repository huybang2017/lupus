
import { Badge, Heading, Input, Label, Text } from "@/widgets/common/ui"
import React from "react"

import {
  applyPromotions,
  listAvailablePromotions,
  type AvailablePromotion,
} from "@/entities/cart"
import { convertToLocale } from "@/shared/formatting/money"
import { HttpTypes } from "@/shared/types/http"
import Trash from "@/widgets/common/icons/trash"
import ErrorMessage from "@/widgets/checkout/error-message"
import { SubmitButton } from "@/widgets/checkout/submit-button"

type DiscountCodeProps = {
  cart: HttpTypes.StoreCart
}

const DiscountCode: React.FC<DiscountCodeProps> = ({ cart }) => {
  const [isOpen, setIsOpen] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState("")
  const [availablePromotions, setAvailablePromotions] = React.useState<AvailablePromotion[]>([])
  const [loadingPromotions, setLoadingPromotions] = React.useState(false)

  const { promotions = [] } = cart
  const appliedCodes = promotions
    .filter((promotion) => !promotion.is_automatic && promotion.code)
    .map((promotion) => promotion.code!)

  React.useEffect(() => {
    if (!isOpen) return
    let active = true
    setLoadingPromotions(true)
    listAvailablePromotions(cart.id)
      .then((items) => {
        if (active) setAvailablePromotions(items)
      })
      .catch(() => {
        if (active) setAvailablePromotions([])
      })
      .finally(() => {
        if (active) setLoadingPromotions(false)
      })
    return () => {
      active = false
    }
  }, [cart.id, isOpen])

  const promotionLabel = (promotion: AvailablePromotion) => {
    const method = promotion.application_method
    if (method.type === "percentage") {
      return `${promotion.code} — Giảm ${method.value ?? 0}%`
    }
    if (method.type === "buyget") {
      return `${promotion.code} — Mua ${method.buy_rules_min_quantity ?? 1} tặng ${method.apply_to_quantity ?? 1}`
    }
    return `${promotion.code} — Giảm ${convertToLocale({
      amount: method.value ?? 0,
      currency_code: method.currency_code ?? cart.currency_code ?? "vnd",
    })}`
  }
  const removePromotionCode = async (code: string) => {
    const validPromotions = promotions.filter(
      (promotion) => !promotion.is_automatic && promotion.code !== code
    )

    await applyPromotions(
      validPromotions.filter((p) => p.code !== undefined).map((p) => p.code!)
    )
  }

  const addPromotionCode = async (formData: FormData) => {
    setErrorMessage("")

    const code = formData.get("code")
    if (!code) {
      return
    }
    const input = document.getElementById("promotion-input") as HTMLInputElement
    const codes = promotions
      .filter((p) => !p.is_automatic && p.code !== undefined)
      .map((p) => p.code!)
    if (!codes.some((current) => current.toLowerCase() === code.toString().toLowerCase())) {
      codes.push(code.toString())
    }

    try {
      await applyPromotions(codes)
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e))
    }

    if (input) {
      input.value = ""
    }
  }

  return (
    <div className="w-full bg-transparent flex flex-col">
      <div className="txt-medium">
        <form action={(a) => addPromotionCode(a)} className="w-full mb-5">
          <Label className="flex gap-x-1 my-2 items-center">
            <button
              onClick={() => setIsOpen(!isOpen)}
              type="button"
              className="txt-medium font-medium text-brand-clay hover:text-brand-clay-dark"
              data-testid="add-discount-button"
            >
              Thêm mã ưu đãi
            </button>

            {/* <Tooltip content="You can add multiple promotion codes">
              <InformationCircleSolid color="var(--fg-muted)" />
            </Tooltip> */}
          </Label>

          {isOpen && (
            <>
              <div className="mb-3 rounded-2xl border border-brand-sand/80 bg-brand-cream/55 p-3">
                <label htmlFor="promotion-select" className="mb-2 block text-xs font-semibold text-brand-forest">
                  Mã trong chiến dịch đang diễn ra
                </label>
                <select
                  id="promotion-select"
                  defaultValue=""
                  disabled={loadingPromotions || availablePromotions.length === 0}
                  onChange={(event) => {
                    const input = document.getElementById("promotion-input") as HTMLInputElement | null
                    if (input) input.value = event.target.value
                  }}
                  className="h-10 w-full rounded-xl border border-brand-gold/50 bg-brand-paper px-3 text-sm text-brand-ink outline-none transition focus:border-brand-moss focus:ring-2 focus:ring-brand-moss/15 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <option value="">
                    {loadingPromotions
                      ? "Đang tải mã khuyến mãi…"
                      : availablePromotions.length
                      ? "Chọn một mã để áp dụng"
                      : "Hiện chưa có mã phù hợp"}
                  </option>
                  {availablePromotions
                    .filter((promotion) => !appliedCodes.includes(promotion.code))
                    .map((promotion) => (
                      <option key={promotion.id} value={promotion.code}>
                        {promotionLabel(promotion)} · {promotion.campaign.name}
                      </option>
                    ))}
                </select>
                <p className="mt-2 text-[11px] leading-5 text-brand-ink/50">
                  Danh sách này được lấy trực tiếp từ Admin → Promotions và Campaigns.
                </p>
              </div>
              <div className="flex w-full gap-x-2">
                <Input
                  className="size-full border-brand-gold/50 bg-brand-paper"
                  id="promotion-input"
                  name="code"
                  type="text"
                  placeholder="Nhập mã ưu đãi"
                  aria-label="Mã ưu đãi"
                  autoFocus={false}
                  data-testid="discount-input"
                />
                <SubmitButton
                  variant="secondary"
                  data-testid="discount-apply-button"
                >
                  Áp dụng
                </SubmitButton>
              </div>

              <ErrorMessage
                error={errorMessage}
                data-testid="discount-error-message"
              />
            </>
          )}
        </form>

        {promotions.length > 0 && (
          <div className="w-full flex items-center">
            <div className="flex flex-col w-full">
              <Heading className="txt-medium mb-2 text-brand-ink">
                Mã ưu đãi đã áp dụng:
              </Heading>

              {promotions.map((promotion) => {
                return (
                  <div
                    key={promotion.id}
                    className="flex items-center justify-between w-full max-w-full mb-2"
                    data-testid="discount-row"
                  >
                    <Text className="flex gap-x-1 items-baseline txt-small-plus w-4/5 pr-1">
                      <span className="truncate" data-testid="discount-code">
                        <Badge
                          color={promotion.is_automatic ? "green" : "grey"}
                        >
                          {promotion.code}
                        </Badge>{" "}
                        (
                        {promotion.application_method?.value !== undefined &&
                          promotion.application_method.currency_code !==
                            undefined && (
                            <>
                              {promotion.application_method.type ===
                              "percentage"
                                ? `${promotion.application_method.value}%`
                                : convertToLocale({
                                    amount: +promotion.application_method.value,
                                    currency_code:
                                      promotion.application_method
                                        .currency_code ?? "",
                                  })}
                            </>
                          )}
                        )
                        {/* {promotion.is_automatic && (
                          <Tooltip content="This promotion is automatically applied">
                            <InformationCircleSolid className="inline text-zinc-400" />
                          </Tooltip>
                        )} */}
                      </span>
                    </Text>
                    {!promotion.is_automatic && (
                      <button
                        className="flex items-center"
                        onClick={() => {
                          if (!promotion.code) {
                            return
                          }

                          removePromotionCode(promotion.code)
                        }}
                        data-testid="remove-discount-button"
                      >
                        <Trash size={14} />
                        <span className="sr-only">
                          Xóa mã ưu đãi khỏi đơn hàng
                        </span>
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default DiscountCode

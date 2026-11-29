
import * as Accordion from "@radix-ui/react-accordion"
import { useEffect, useState } from "react"

import { ChevronDownMini } from "@/widgets/common/icons"
import { apiFetch } from "@/shared/api/client"
import { HttpTypes } from "@/shared/types/http"
import clsx from "clsx"

type FacetValue = HttpTypes.StoreProductOptionValue & {
  value_ids?: string[]
}

type FacetOption = Omit<HttpTypes.StoreProductOption, "values"> & {
  values?: FacetValue[]
}

type OptionsPickerProps = {
  selectedValueIds: string[]
  setOptionValueIds: (valueIds: string[]) => void
}

const facetKey = (value: string | undefined) =>
  (value ?? "").trim().toLocaleLowerCase("vi-VN")

function mergeFacetOptions(input: FacetOption[]): FacetOption[] {
  const groups = new Map<string, { option: FacetOption; values: Map<string, FacetValue> }>()

  for (const option of input) {
    const titleKey = facetKey(option.title)
    if (!titleKey) continue
    if (!groups.has(titleKey)) {
      groups.set(titleKey, { option: { ...option, values: [] }, values: new Map() })
    }
    const group = groups.get(titleKey)!
    for (const value of option.values ?? []) {
      const valueKey = facetKey(value.value)
      if (!valueKey) continue
      const previous = group.values.get(valueKey)
      const valueIds = Array.from(new Set([
        ...(previous?.value_ids?.length ? previous.value_ids : previous?.id ? [previous.id] : []),
        ...(value.value_ids?.length ? value.value_ids : value.id ? [value.id] : []),
      ]))
      group.values.set(valueKey, { ...(previous ?? value), value: previous?.value ?? value.value, value_ids: valueIds })
    }
  }

  return [...groups.values()].map(({ option, values }) => ({
    ...option,
    values: [...values.values()].sort((a, b) => String(a.value).localeCompare(String(b.value), "vi")),
  }))
}

const OptionsPicker = ({
  selectedValueIds,
  setOptionValueIds,
}: OptionsPickerProps) => {
  const [options, setOptions] = useState<FacetOption[]>([])
  const [openItems, setOpenItems] = useState<string[]>([])

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const response = await apiFetch<{
          product_options?: FacetOption[]
        }>("/store/product-options", {
          method: "GET",
        })

        if (response?.product_options) {
          // Older product data may contain one product-scoped option per book.
          // Merge them again at the UI boundary so a stale API process can
          // never render repeated “Định dạng” accordions.
          setOptions(mergeFacetOptions(response.product_options))
        }
      } catch (error) {
        console.error("Failed to fetch product options", error)
      }
    }

    fetchOptions()
  }, [])

  useEffect(() => {
    if (options.length) {
      setOpenItems(options.map((option) => option.id))
    }
  }, [options])

  if (!options.length) {
    return null
  }

  return (
    <div className="flex flex-col gap-y-4">
      <div className="flex items-center justify-between px-1">
        <span className="txt-compact-small-plus text-ui-fg-subtle">
          Định dạng & ngôn ngữ
        </span>
      </div>
      <Accordion.Root
        type="multiple"
        value={openItems}
        onValueChange={(values) => setOpenItems(values as string[])}
        className="flex flex-col gap-y-2"
      >
        {options.map((option) => {
          const values =
            option.values
              ?.map((value) => ({
                id: value.id,
                label: value.value,
                valueIds: value.value_ids?.length ? value.value_ids : [value.id],
              }))
              .filter(
                (value): value is { id: string; label: string; valueIds: string[] } =>
                  !!value.id && !!value.label && value.valueIds.length > 0
              ) || []

          if (!values.length) {
            return null
          }

          const toggleValue = (valueIds: string[]) => {
            const isSelected = valueIds.every((id) => selectedValueIds.includes(id))
            const nextSelections = isSelected
              ? selectedValueIds.filter((id) => !valueIds.includes(id))
              : [...selectedValueIds, ...valueIds]

            setOptionValueIds(Array.from(new Set(nextSelections)))
          }

          const isOpen = openItems.includes(option.id)
          const selectedCount = values.filter((value) =>
            value.valueIds.some((id) => selectedValueIds.includes(id))
          ).length

          return (
            <Accordion.Item
              key={option.id}
              value={option.id}
              className="overflow-hidden"
            >
              <Accordion.Header>
                <Accordion.Trigger className="flex w-full items-center justify-between py-3 text-left">
                  <div className="flex items-center gap-2">
                    <span className="txt-compact-small-plus text-ui-fg-base">
                      {option.title || "Tùy chọn"}
                    </span>
                    {selectedCount > 0 ? (
                      <span className="txt-compact-small-plus text-ui-fg-muted">
                        ({selectedCount} đã chọn)
                      </span>
                    ) : null}
                  </div>
                  <span
                    className={clsx(
                      "flex h-7 w-7 items-center justify-center text-ui-fg-muted transition-transform duration-150",
                      {
                        "rotate-180": isOpen,
                      }
                    )}
                  >
                    <ChevronDownMini />
                  </span>
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="pb-4 pt-1">
                <div className="flex flex-wrap gap-2">
                  {values.map((value) => {
                    const isSelected = value.valueIds.some((id) => selectedValueIds.includes(id))

                    return (
                      <button
                        key={value.id}
                        onClick={() => toggleValue(value.valueIds)}
                        className={clsx(
                          "flex h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors duration-150",
                          {
                            "border-brand-forest bg-brand-forest text-white":
                              isSelected,
                            "border-brand-sand bg-brand-paper text-brand-ink/60 hover:border-brand-moss hover:text-brand-forest":
                              !isSelected,
                          }
                        )}
                        aria-pressed={isSelected}
                      >
                        {value.label}
                      </button>
                    )
                  })}
                </div>
              </Accordion.Content>
            </Accordion.Item>
          )
        })}
      </Accordion.Root>
    </div>
  )
}

export default OptionsPicker

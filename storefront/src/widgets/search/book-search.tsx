import { FormEvent, useEffect, useState } from "react"
import { Search } from "lucide-react"

import { useParams, useRouter } from "@/shared/navigation/router"
import { clx } from "@/widgets/common/ui"

type BookSearchProps = {
  initialValue?: string
  compact?: boolean
  className?: string
}

export default function BookSearch({
  initialValue = "",
  compact = false,
  className,
}: BookSearchProps) {
  const router = useRouter()
  const { countryCode = "vn" } = useParams<{ countryCode?: string }>()
  const [query, setQuery] = useState(initialValue)

  useEffect(() => setQuery(initialValue), [initialValue])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = query.trim()
    router.push(
      value
        ? `/${countryCode}/store?q=${encodeURIComponent(value)}`
        : `/${countryCode}/store`
    )
  }

  return (
    <form
      role="search"
      aria-label="Tìm sách"
      onSubmit={submit}
      className={clx(
        "group/search flex items-center rounded-full border border-brand-sand bg-brand-cream/65 transition focus-within:border-brand-moss focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(86,109,84,0.12)]",
        compact ? "h-10 w-[210px]" : "h-12 w-full max-w-2xl",
        className
      )}
    >
      <Search
        size={compact ? 16 : 18}
        className="ml-4 shrink-0 text-brand-forest/55 transition-colors group-focus-within/search:text-brand-forest"
        aria-hidden="true"
      />
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Tìm theo tên sách, tác giả hoặc nội dung…"
        className="min-w-0 flex-1 bg-transparent px-3 text-sm text-brand-ink outline-none placeholder:text-brand-ink/40"
        aria-label="Tên sách cần tìm"
      />
      <button
        type="submit"
        className={clx(
          "mr-1.5 shrink-0 rounded-full bg-brand-forest font-semibold text-white transition hover:bg-brand-clay focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-clay focus-visible:ring-offset-2",
          compact ? "h-7 px-3 text-[11px]" : "h-9 px-5 text-xs"
        )}
      >
        Tìm
      </button>
    </form>
  )
}

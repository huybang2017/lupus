import { apiDownload, apiFetch } from "@/shared/api/client"
import { useAsync } from "@/shared/hooks/use-async"
import LocalizedClientLink from "@/widgets/common/localized-client-link"
import { Button } from "@/widgets/common/ui"
import { BookOpenCheck, Download, MailCheck } from "lucide-react"
import { useState } from "react"

type Ebook = { id: string; title: string; assets: { id: string; format: string }[] }

export default function EbookAccess({ orderId, captured }: { orderId: string; captured: boolean }) {
  const { data, error } = useAsync(
    () => captured ? apiFetch<{ ebooks: Ebook[] }>("/store/ebooks", { query: { order_id: orderId } }) : Promise.resolve({ ebooks: [] }),
    [orderId, captured]
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  if (!captured) {
    return <div className="rounded-2xl border border-brand-gold/35 bg-brand-cream/70 p-5"><p className="font-semibold text-brand-forest">E-book đang chờ xác nhận thanh toán</p><p className="mt-1 text-sm leading-6 text-brand-ink/60">Ngay khi thanh toán được ghi nhận, sách sẽ tự động xuất hiện trong Thư viện của tôi và email xác nhận sẽ được gửi đi.</p></div>
  }
  if (error || !data?.ebooks.length) return null

  return (
    <section className="rounded-2xl border border-brand-gold/40 bg-brand-mist/55 p-5 sm:p-6" data-testid="ebook-order-access">
      <div className="flex items-start gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-brand-forest text-white"><BookOpenCheck size={19} /></span><div><h2 className="font-editorial text-2xl font-semibold text-brand-forest">Sách điện tử đã sẵn sàng</h2><p className="mt-1 flex items-center gap-2 text-sm text-brand-ink/60"><MailCheck size={15} /> Link thư viện cũng đã được gửi đến email tài khoản.</p></div></div>
      {message && <p className="mt-3 text-sm text-rose-700" role="alert">{message}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        {data.ebooks.flatMap((book) => book.assets.map((asset) => (
          <Button key={asset.id} variant="secondary" isLoading={busy === asset.id} onClick={async () => {
            setBusy(asset.id); setMessage(null)
            try { await apiDownload(`/store/ebooks/${book.id}/download/${asset.id}`) }
            catch (err) { setMessage(err instanceof Error ? err.message : "Không thể tải sách.") }
            finally { setBusy(null) }
          }}><Download size={15} /> Tải {book.title} · {asset.format.toUpperCase()}</Button>
        )))}
        <LocalizedClientLink href="/account/library" className="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold text-brand-forest underline underline-offset-4">Mở Thư viện của tôi</LocalizedClientLink>
      </div>
    </section>
  )
}

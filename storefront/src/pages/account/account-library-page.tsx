import { apiDownload, apiFetch } from "@/shared/api/client"
import { useAsync } from "@/shared/hooks/use-async"
import { usePageTitle } from "@/shared/hooks/use-page-title"
import LocalizedClientLink from "@/widgets/common/localized-client-link"
import { Button } from "@/widgets/common/ui"
import { PageLoadError, PageLoading } from "@/widgets/common/page-state"
import { BookOpenCheck, Download, LockKeyhole } from "lucide-react"
import { useState } from "react"

type EbookAsset = {
  id: string
  format: "pdf" | "epub"
  filename: string
  size_bytes: number | null
  download_count: number
}

type LibraryBook = {
  id: string
  order_id: string
  order_display_id: number
  granted_at: string
  title: string
  handle: string
  thumbnail: string | null
  variant_title: string | null
  assets: EbookAsset[]
}

function fileSize(bytes: number | null) {
  if (!bytes) return ""
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function AccountLibraryPage() {
  usePageTitle("Thư viện của tôi", "Tải lại những sách điện tử bạn đã mua tại Lupus Books.")
  const { data, error, loading, reload } = useAsync(() => apiFetch<{ ebooks: LibraryBook[] }>("/store/ebooks"), [])
  const [downloading, setDownloading] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  if (loading) return <PageLoading compact message="Đang mở thư viện sách điện tử…" />
  if (error) return <PageLoadError compact title="Chưa thể mở thư viện" description="Vui lòng thử lại để tải danh sách sách điện tử của bạn." onRetry={reload} />

  const books = data?.ebooks ?? []
  return (
    <section className="pb-12" data-testid="ebook-library">
      <div className="overflow-hidden rounded-3xl bg-brand-forest px-6 py-7 text-white shadow-book sm:px-9 sm:py-9">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold">Bộ sưu tập số</p>
        <h1 className="mt-2 font-editorial text-4xl font-semibold">Thư viện của tôi</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/70">
          Sách xuất hiện ở đây sau khi thanh toán được xác nhận. Mỗi lần tải, hệ thống kiểm tra đúng tài khoản đã mua.
        </p>
      </div>

      {downloadError && <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{downloadError}</p>}

      {books.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-brand-gold/35 bg-brand-paper px-6 py-12 text-center">
          <BookOpenCheck className="mx-auto text-brand-clay" size={34} aria-hidden="true" />
          <h2 className="mt-4 font-editorial text-2xl text-brand-forest">Kệ sách đang chờ cuốn đầu tiên</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-brand-ink/60">Khi một đơn e-book được thanh toán thành công, sách sẽ tự động được thêm vào đây.</p>
          <LocalizedClientLink href="/store" className="mt-5 inline-flex rounded-full bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white">Khám phá sách</LocalizedClientLink>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {books.map((book) => (
            <article key={book.id} className="grid gap-5 rounded-2xl border border-brand-gold/35 bg-brand-paper p-5 shadow-sm sm:grid-cols-[88px_1fr_auto] sm:items-center sm:p-6">
              <LocalizedClientLink href={`/products/${book.handle}`} className="block overflow-hidden rounded-lg bg-brand-mist shadow-sm">
                {book.thumbnail ? <img src={book.thumbnail} alt={`Bìa ${book.title}`} className="aspect-[2/3] h-full w-full object-cover" /> : <span className="grid aspect-[2/3] place-items-center text-brand-forest"><BookOpenCheck /></span>}
              </LocalizedClientLink>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-clay">Đã sở hữu · Đơn #{book.order_display_id}</p>
                <h2 className="mt-1 font-editorial text-2xl font-semibold text-brand-forest">{book.title}</h2>
                <p className="mt-1 text-sm text-brand-ink/55">{book.variant_title} · cấp quyền {new Intl.DateTimeFormat("vi-VN").format(new Date(book.granted_at))}</p>
                <div className="mt-3 flex items-center gap-2 text-xs text-brand-ink/45"><LockKeyhole size={14} aria-hidden="true" /> File riêng tư, chỉ tài khoản của bạn truy cập được</div>
              </div>
              <div className="flex flex-wrap gap-2 sm:max-w-40 sm:justify-end">
                {book.assets.map((asset) => (
                  <Button
                    key={asset.id}
                    variant="secondary"
                    isLoading={downloading === asset.id}
                    onClick={async () => {
                      setDownloadError(null)
                      setDownloading(asset.id)
                      try {
                        await apiDownload(`/store/ebooks/${book.id}/download/${asset.id}`)
                      } catch (err) {
                        setDownloadError(err instanceof Error ? err.message : "Không thể tải sách.")
                      } finally {
                        setDownloading(null)
                      }
                    }}
                    className="min-w-32"
                  >
                    <Download size={15} aria-hidden="true" /> Tải {asset.format.toUpperCase()} {fileSize(asset.size_bytes)}
                  </Button>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

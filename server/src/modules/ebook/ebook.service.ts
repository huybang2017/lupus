import { existsSync } from "fs"
import { basename, resolve } from "path"
import { pool } from "../../db"
import { sendEmail } from "../providers/external-providers"

type Row = Record<string, any>

function privateEbookDir(): string {
  return resolve(__dirname, "../../../private/ebooks")
}

function storefrontBase(): string {
  const configured = process.env.STOREFRONT_URL || process.env.STORE_CORS || "http://localhost:5173"
  return configured.split(",")[0].trim().replace(/\/$/, "")
}

function libraryUrl(): string {
  return `${storefrontBase()}/vn/account/library`
}

export class EbookService {
  async variantHasAsset(variantId: string): Promise<boolean> {
    const { rows } = await pool.query(
      `SELECT 1 FROM ebook_asset WHERE variant_id=$1 AND is_active=TRUE AND deleted_at IS NULL LIMIT 1`,
      [variantId]
    )
    return !!rows[0]
  }

  /** Repair paid orders created by older payment-confirmation paths. */
  async reconcileForEmail(email: string, orderId?: string): Promise<number> {
    const params: unknown[] = [email.toLowerCase().trim()]
    const orderFilter = orderId ? `AND o.id=$2` : ""
    if (orderId) params.push(orderId)
    const orders = await pool.query(
      `SELECT DISTINCT o.id
       FROM "order" o
       JOIN customer c ON c.id=o.customer_id AND c.deleted_at IS NULL
       JOIN payment_collection pc ON pc.id=o.payment_collection_id AND pc.deleted_at IS NULL
       JOIN order_line_item oli ON oli.order_id=o.id
       JOIN ebook_asset ea ON ea.variant_id=oli.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
       WHERE lower(c.email)=$1 AND pc.status='captured' AND o.deleted_at IS NULL ${orderFilter}
       ORDER BY o.id
       LIMIT 100`,
      params
    )
    let repaired = 0
    for (const order of orders.rows) repaired += await this.grantForCapturedOrder(order.id)
    return repaired
  }

  /** Grant ownership only for a captured order. Idempotent per customer and variant. */
  async grantForCapturedOrder(orderId: string): Promise<number> {
    const orderResult = await pool.query(
      `SELECT o.id, o.customer_id, o.email, o.display_id, pc.status AS payment_status,
              c.email AS account_email, c.has_account
       FROM "order" o
       JOIN payment_collection pc ON pc.id=o.payment_collection_id
       LEFT JOIN customer c ON c.id=o.customer_id AND c.deleted_at IS NULL
       WHERE o.id=$1 AND o.deleted_at IS NULL`,
      [orderId]
    )
    const order = orderResult.rows[0]
    if (!order || order.payment_status !== "captured" || !order.customer_id || !order.has_account || !order.account_email) {
      return 0
    }

    const lines = await pool.query(
      `SELECT oli.id AS order_line_item_id, oli.variant_id, oli.title,
              array_agg(DISTINCT ea.format ORDER BY ea.format) AS formats
       FROM order_line_item oli
       JOIN ebook_asset ea ON ea.variant_id=oli.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
       WHERE oli.order_id=$1
       GROUP BY oli.id, oli.variant_id, oli.title`,
      [orderId]
    )
    if (lines.rows.length === 0) return 0

    let changed = 0
    for (const line of lines.rows) {
      const upserted = await pool.query(
        `INSERT INTO ebook_entitlement (customer_id, order_id, order_line_item_id, variant_id)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (customer_id, variant_id) DO UPDATE
         SET order_id=EXCLUDED.order_id, order_line_item_id=EXCLUDED.order_line_item_id,
             revoked_at=NULL, revoke_reason=NULL, granted_at=NOW(), updated_at=NOW()
         WHERE ebook_entitlement.revoked_at IS NOT NULL
         RETURNING id`,
        [order.customer_id, orderId, line.order_line_item_id, line.variant_id]
      )
      changed += upserted.rowCount ?? 0
    }

    // Entitlement and email delivery are deliberately independent. A temporary
    // provider failure must never take the purchased book away, and a later
    // reconciliation can retry a failed/missing message without duplicating
    // ownership.
    const sent = await pool.query(
      `SELECT 1 FROM notification
       WHERE channel='email' AND status='sent' AND data->>'ebook_order_id'=$1
         AND lower(to_address)=lower($2)
       LIMIT 1`,
      [orderId, order.account_email]
    )
    if (!sent.rows[0]) {
      const titles = lines.rows.map((line: Row) => `${line.title} (${line.formats.join(", ").toUpperCase()})`).join("<br />")
      await sendEmail(
        order.account_email,
        `Sách điện tử của đơn hàng #${order.display_id}`,
        `<p>Thanh toán đã được xác nhận. Sách điện tử của bạn đã sẵn sàng:</p><p><strong>${titles}</strong></p><p><a href="${libraryUrl()}">Mở Thư viện của tôi</a></p><p>Vì lý do bảo mật, vui lòng đăng nhập bằng đúng tài khoản đã mua để tải file.</p>`,
        { ebook_order_id: orderId, order_display_id: order.display_id }
      ).catch((error) => console.error("[ebook] confirmation email failed", error))
    }
    return changed
  }

  async revokeForOrder(orderId: string, reason: string): Promise<number> {
    const result = await pool.query(
      `UPDATE ebook_entitlement SET revoked_at=NOW(), revoke_reason=$2, updated_at=NOW()
       WHERE order_id=$1 AND revoked_at IS NULL`,
      [orderId, reason]
    )
    return result.rowCount ?? 0
  }

  async revokeForFullyRefundedCollection(collectionId: string): Promise<number> {
    const { rows } = await pool.query(
      `SELECT o.id, pc.amount, pc.refunded_amount FROM "order" o
       JOIN payment_collection pc ON pc.id=o.payment_collection_id WHERE pc.id=$1`,
      [collectionId]
    )
    const row = rows[0]
    if (!row || Number(row.refunded_amount ?? 0) < Number(row.amount)) return 0
    return this.revokeForOrder(row.id, "Đơn hàng đã được hoàn tiền toàn bộ")
  }

  async listForEmail(email: string, orderId?: string): Promise<Row[]> {
    const params: any[] = [email.toLowerCase().trim()]
    const orderFilter = orderId ? `AND ee.order_id=$2` : ""
    if (orderId) params.push(orderId)
    const { rows } = await pool.query(
      `SELECT ee.id AS entitlement_id, ee.order_id, ee.granted_at, ee.variant_id,
              o.display_id, p.title, p.handle, p.thumbnail, v.title AS variant_title,
              ea.id AS asset_id, ea.format, ea.filename, ea.mime_type, ea.size_bytes,
              COALESCE((SELECT COUNT(*)::int FROM ebook_download d WHERE d.entitlement_id=ee.id AND d.asset_id=ea.id), 0) AS download_count
       FROM customer c
       JOIN ebook_entitlement ee ON ee.customer_id=c.id AND ee.revoked_at IS NULL
       JOIN "order" o ON o.id=ee.order_id
       JOIN product_variant v ON v.id=ee.variant_id
       JOIN product p ON p.id=v.product_id
       JOIN ebook_asset ea ON ea.variant_id=ee.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
       WHERE lower(c.email)=$1 AND c.deleted_at IS NULL ${orderFilter}
       ORDER BY ee.granted_at DESC, ea.format`,
      params
    )
    const grouped = new Map<string, Row>()
    for (const row of rows) {
      if (!grouped.has(row.entitlement_id)) {
        grouped.set(row.entitlement_id, {
          id: row.entitlement_id,
          order_id: row.order_id,
          order_display_id: row.display_id,
          granted_at: row.granted_at,
          variant_id: row.variant_id,
          title: row.title,
          handle: row.handle,
          thumbnail: row.thumbnail,
          variant_title: row.variant_title,
          assets: [],
        })
      }
      grouped.get(row.entitlement_id)!.assets.push({
        id: row.asset_id,
        format: row.format,
        filename: row.filename,
        mime_type: row.mime_type,
        size_bytes: row.size_bytes == null ? null : Number(row.size_bytes),
        download_count: Number(row.download_count),
      })
    }
    return [...grouped.values()]
  }

  async resolveDownload(email: string, entitlementId: string, assetId: string): Promise<Row> {
    const { rows } = await pool.query(
      `SELECT ee.id AS entitlement_id, ea.id AS asset_id, ea.storage_key, ea.filename, ea.mime_type
       FROM customer c
       JOIN ebook_entitlement ee ON ee.customer_id=c.id AND ee.revoked_at IS NULL
       JOIN ebook_asset ea ON ea.variant_id=ee.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
       WHERE lower(c.email)=$1 AND c.deleted_at IS NULL AND ee.id=$2 AND ea.id=$3`,
      [email.toLowerCase().trim(), entitlementId, assetId]
    )
    if (!rows[0]) throw Object.assign(new Error("Bạn không có quyền tải file sách này"), { statusCode: 403 })
    const filePath = resolve(privateEbookDir(), basename(rows[0].storage_key))
    if (!existsSync(filePath)) throw Object.assign(new Error("File sách hiện không khả dụng"), { statusCode: 404 })
    return { ...rows[0], file_path: filePath }
  }

  async recordDownload(entitlementId: string, assetId: string, ip?: string, userAgent?: string): Promise<void> {
    await pool.query(
      `INSERT INTO ebook_download (entitlement_id, asset_id, ip_address, user_agent) VALUES ($1,$2,$3,$4)`,
      [entitlementId, assetId, ip?.slice(0, 128) ?? null, userAgent?.slice(0, 500) ?? null]
    )
  }
}

export const ebookService = new EbookService()

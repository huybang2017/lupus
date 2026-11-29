import { timingSafeEqual } from "crypto"
import { z } from "zod"
import { pool } from "../../db"
import { carrierShippingService } from "../fulfillment/carrier-shipping.service"
import { eventBus } from "../infra/platform-infra.service"
import { ebookService } from "../ebook/ebook.service"
import { createOrderVietQrReference, displayIdFromVietQrReference, VIETQR_PROVIDER_ID } from "./vietqr.service"

export const vietQrWebhookSchema = z.object({
  event_id: z.string().trim().min(1).max(120),
  transaction_id: z.string().trim().min(1).max(120).optional(),
  status: z.literal("success"),
  amount: z.number().int().positive(),
  currency: z.string().trim().length(3).transform((value) => value.toLowerCase()).default("vnd"),
  reference: z.string().trim().min(1).max(64),
  paid_at: z.string().datetime().optional(),
})

export type VietQrWebhookInput = z.infer<typeof vietQrWebhookSchema>

export function verifyVietQrWebhookSecret(candidate: string | undefined): boolean {
  const expected = process.env.VIETQR_WEBHOOK_SECRET?.trim()
  if (!expected || !candidate) return false
  const left = Buffer.from(expected)
  const right = Buffer.from(candidate)
  return left.length === right.length && timingSafeEqual(left, right)
}

async function storedResult(eventId: string) {
  const event = await pool.query(`SELECT * FROM vietqr_webhook_event WHERE event_id=$1`, [eventId])
  if (!event.rows[0] || event.rows[0].status !== "processed") return null
  return { ...(event.rows[0].result ?? {}), duplicate: true }
}

export class VietQrWebhookService {
  async handle(input: VietQrWebhookInput) {
    const duplicate = await storedResult(input.event_id)
    if (duplicate) return duplicate
    if (input.currency !== "vnd") {
      throw Object.assign(new Error("Webhook VietQR chỉ chấp nhận VND"), { statusCode: 400 })
    }

    const displayId = displayIdFromVietQrReference(input.reference)
    if (!displayId || createOrderVietQrReference(displayId) !== input.reference.trim().toUpperCase()) {
      throw Object.assign(new Error("Mã tham chiếu VietQR không hợp lệ"), { statusCode: 400 })
    }
    const orderResult = await pool.query(
      `SELECT o.id, o.display_id, o.total, o.currency_code, o.status, o.payment_collection_id, o.email
       FROM "order" o
       WHERE o.display_id=$1 AND o.deleted_at IS NULL
         AND EXISTS (
           SELECT 1 FROM payment_session ps
           WHERE ps.payment_collection_id=o.payment_collection_id AND ps.provider_id=$2 AND ps.deleted_at IS NULL
         )`,
      [displayId, VIETQR_PROVIDER_ID]
    )
    const order = orderResult.rows[0]
    if (!order) {
      throw Object.assign(new Error("Không tìm thấy đơn VietQR tương ứng"), { statusCode: 404 })
    }
    if (order.status === "canceled") {
      throw Object.assign(new Error("Không thể xác nhận thanh toán cho đơn đã hủy"), { statusCode: 409 })
    }
    if (String(order.currency_code).toLowerCase() !== "vnd" || Number(order.total) !== input.amount) {
      throw Object.assign(new Error("Số tiền hoặc tiền tệ webhook không khớp đơn hàng"), { statusCode: 409 })
    }

    const sameTransaction = input.transaction_id
      ? await pool.query(`SELECT * FROM vietqr_webhook_event WHERE transaction_id=$1`, [input.transaction_id])
      : { rows: [] as any[] }
    if (sameTransaction.rows[0]?.status === "processed") {
      return { ...(sameTransaction.rows[0].result ?? {}), duplicate: true }
    }
    const canonicalEventId = sameTransaction.rows[0]?.event_id ?? input.event_id
    if (sameTransaction.rows[0]) {
      await pool.query(
        `UPDATE vietqr_webhook_event SET status='processing', payload=$2, last_error=NULL, updated_at=NOW() WHERE event_id=$1`,
        [canonicalEventId, JSON.stringify(input)]
      )
    } else {
      await pool.query(
        `INSERT INTO vietqr_webhook_event (event_id, transaction_id, order_id, status, payload)
         VALUES ($1,$2,$3,'processing',$4)
         ON CONFLICT (event_id) DO UPDATE SET status='processing', payload=EXCLUDED.payload, last_error=NULL, updated_at=NOW()`,
        [canonicalEventId, input.transaction_id ?? null, order.id, JSON.stringify(input)]
      )
    }

    try {
      const client = await pool.connect()
      let paymentAlreadyCaptured = false
      try {
        await client.query("BEGIN")
        const collection = await client.query(
          `SELECT * FROM payment_collection WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`,
          [order.payment_collection_id]
        )
        if (!collection.rows[0]) {
          throw Object.assign(new Error("Payment collection not found"), { statusCode: 404 })
        }
        paymentAlreadyCaptured = collection.rows[0].status === "captured"
        if (!paymentAlreadyCaptured && !["not_paid", "awaiting", "authorized"].includes(collection.rows[0].status)) {
          throw Object.assign(new Error(`Không thể capture từ trạng thái ${collection.rows[0].status}`), { statusCode: 409 })
        }
        if (!paymentAlreadyCaptured) {
          await client.query(
            `UPDATE payment_session SET status='captured', updated_at=NOW()
             WHERE payment_collection_id=$1 AND provider_id=$2 AND deleted_at IS NULL AND status IN ('pending','authorized')`,
            [order.payment_collection_id, VIETQR_PROVIDER_ID]
          )
          const updated = await client.query(
            `UPDATE payment SET status='captured', data=COALESCE(data,'{}'::jsonb) || $3::jsonb, updated_at=NOW()
             WHERE payment_collection_id=$1 AND provider_id=$2 AND deleted_at IS NULL AND status IN ('pending','authorized')`,
            [order.payment_collection_id, VIETQR_PROVIDER_ID, JSON.stringify({ transaction_id: input.transaction_id ?? input.event_id })]
          )
          if (updated.rowCount === 0) {
            await client.query(
              `INSERT INTO payment (payment_collection_id, provider_id, amount, currency_code, status, data)
               VALUES ($1,$2,$3,$4,'captured',$5)`,
              [order.payment_collection_id, VIETQR_PROVIDER_ID, order.total, order.currency_code, JSON.stringify({ transaction_id: input.transaction_id ?? input.event_id })]
            )
          }
          await client.query(
            `UPDATE payment_collection
             SET authorized_amount=amount, captured_amount=amount, status='captured', completed_at=NOW(), updated_at=NOW()
             WHERE id=$1`,
            [order.payment_collection_id]
          )
          await client.query(`UPDATE "order" SET status='completed', updated_at=NOW() WHERE id=$1`, [order.id])
        }
        await client.query("COMMIT")
      } catch (error) {
        await client.query("ROLLBACK")
        throw error
      } finally {
        client.release()
      }

      await ebookService.grantForCapturedOrder(order.id)
      if (!paymentAlreadyCaptured) {
        await eventBus.emit("payment.captured", {
          payment_collection_id: order.payment_collection_id,
          order_id: order.id,
          email: order.email,
          provider_id: VIETQR_PROVIDER_ID,
        }).catch(() => undefined)
      }
      const shipment = await carrierShippingService.createForPaidOrder(order.id)
      const result = {
        accepted: true,
        order_id: order.id,
        display_id: Number(order.display_id),
        payment_status: "captured",
        payment_already_captured: paymentAlreadyCaptured,
        shipment,
      }
      await pool.query(
        `UPDATE vietqr_webhook_event SET status='processed', result=$2, processed_at=NOW(), updated_at=NOW() WHERE event_id=$1`,
        [canonicalEventId, JSON.stringify(result)]
      )
      return result
    } catch (error: any) {
      await pool.query(
        `UPDATE vietqr_webhook_event SET status='failed', last_error=$2, updated_at=NOW() WHERE event_id=$1`,
        [canonicalEventId, error?.message ?? String(error)]
      )
      throw error
    }
  }
}

export const vietQrWebhookService = new VietQrWebhookService()

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { pool } from "../db"
import { createOrderVietQrReference, VIETQR_PROVIDER_ID } from "../modules/order/vietqr.service"
import { vietQrWebhookService } from "../modules/order/vietqr-webhook.service"

describe("VietQR webhook to carrier automation", () => {
  const originalShippingProvider = process.env.SHIPPING_PROVIDER
  let orderId = ""
  let paymentCollectionId = ""
  let displayId = 0
  const eventId = `test-vietqr-${Date.now()}`
  const transactionId = `test-txn-${Date.now()}`

  before(async () => {
    process.env.SHIPPING_PROVIDER = "mock"
    const pc = await pool.query(
      `INSERT INTO payment_collection (currency_code, amount, status) VALUES ('vnd',119000,'awaiting') RETURNING id`
    )
    paymentCollectionId = pc.rows[0].id
    await pool.query(
      `INSERT INTO payment_session (payment_collection_id, provider_id, status) VALUES ($1,$2,'pending')`,
      [paymentCollectionId, VIETQR_PROVIDER_ID]
    )
    const order = await pool.query(
      `INSERT INTO "order" (payment_collection_id, email, currency_code, subtotal, shipping_total, total)
       VALUES ($1,'codex-demo-verification@example.com','vnd',89000,30000,119000)
       RETURNING id, display_id`,
      [paymentCollectionId]
    )
    orderId = order.rows[0].id
    displayId = Number(order.rows[0].display_id)
    await pool.query(
      `INSERT INTO order_address (order_id, kind, first_name, last_name, address_1, city, province, country_code, phone)
       VALUES ($1,'shipping','Codex','Demo','01 Lê Lợi','Phường Sài Gòn','Hồ Chí Minh','vn','0900000000')`,
      [orderId]
    )
    await pool.query(
      `INSERT INTO order_line_item (order_id, title, quantity, unit_price) VALUES ($1,'Demo physical book',1,89000)`,
      [orderId]
    )
  })

  after(async () => {
    await pool.query(`DELETE FROM vietqr_webhook_event WHERE event_id=$1`, [eventId]).catch(() => undefined)
    if (orderId) await pool.query(`DELETE FROM "order" WHERE id=$1`, [orderId]).catch(() => undefined)
    if (paymentCollectionId) await pool.query(`DELETE FROM payment_collection WHERE id=$1`, [paymentCollectionId]).catch(() => undefined)
    if (originalShippingProvider === undefined) delete process.env.SHIPPING_PROVIDER
    else process.env.SHIPPING_PROVIDER = originalShippingProvider
    await pool.end()
  })

  it("captures once and creates exactly one mock waybill across a duplicate callback", async () => {
    const payload = {
      event_id: eventId,
      transaction_id: transactionId,
      status: "success" as const,
      amount: 119000,
      currency: "vnd",
      reference: createOrderVietQrReference(displayId),
      paid_at: new Date().toISOString(),
    }
    const first = await vietQrWebhookService.handle(payload)
    const second = await vietQrWebhookService.handle({ ...payload, event_id: `${eventId}-retry` })
    assert.equal(first.payment_status, "captured")
    assert.equal(first.shipment.status, "created")
    assert.match(String(first.shipment.tracking_number), /^DEMO-GHN-/)
    assert.equal(second.duplicate, true)

    const shipment = await pool.query(`SELECT request FROM carrier_shipment WHERE order_id=$1`, [orderId])
    assert.equal(shipment.rows[0].request.to_ward_name, "Phường Sài Gòn")
    assert.equal(shipment.rows[0].request.to_province_name, "Hồ Chí Minh")
    assert.equal(shipment.rows[0].request.is_new_to_address, true)
    assert.equal(shipment.rows[0].request.to_district_name, undefined)

    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM payment WHERE payment_collection_id=$1 AND status='captured') AS payments,
         (SELECT COUNT(*)::int FROM fulfillment WHERE order_id=$2 AND deleted_at IS NULL) AS fulfillments,
         (SELECT COUNT(*)::int FROM carrier_shipment WHERE order_id=$2) AS carrier_shipments`,
      [paymentCollectionId, orderId]
    )
    assert.deepEqual(counts.rows[0], { payments: 1, fulfillments: 1, carrier_shipments: 1 })
  })
})

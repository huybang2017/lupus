import { pool } from "../../db"
import { fulfillmentService } from "./fulfillment.service"
import { ghnWeightGrams } from "./ghn-quote.service"

type CarrierProvider = "mock" | "ghn"

type PhysicalLine = {
  line_item_id: string
  title: string
  sku: string | null
  quantity: number
  unit_price: number
  unit_weight: number
}

type CarrierShipmentResult = {
  provider: CarrierProvider
  status: "created" | "processing" | "skipped"
  tracking_number: string | null
  tracking_url: string | null
  label_url: string | null
  fulfillment_id: string | null
  duplicate?: boolean
}

const positiveInt = (value: unknown, fallback: number) => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function configuredProvider(): CarrierProvider {
  const value = String(process.env.SHIPPING_PROVIDER ?? "mock").trim().toLowerCase()
  if (value === "mock" || value === "ghn") return value
  throw Object.assign(new Error(`SHIPPING_PROVIDER không được hỗ trợ: ${value}`), { statusCode: 503 })
}

async function loadOrder(orderId: string) {
  const order = await pool.query(
    `SELECT o.id, o.display_id, o.total, o.currency_code, o.status,
            a.first_name, a.last_name, a.phone, a.address_1, a.address_2, a.city, a.province, a.postal_code, a.country_code,
            osm.shipping_option_id
     FROM "order" o
     LEFT JOIN order_address a ON a.order_id=o.id AND a.kind='shipping'
     LEFT JOIN LATERAL (
       SELECT shipping_option_id, data FROM order_shipping_method WHERE order_id=o.id ORDER BY created_at LIMIT 1
     ) osm ON TRUE
     WHERE o.id=$1 AND o.deleted_at IS NULL`,
    [orderId]
  )
  if (!order.rows[0]) {
    throw Object.assign(new Error("Order not found"), { statusCode: 404 })
  }
  const payment = await pool.query(
    `SELECT pc.status FROM payment_collection pc JOIN "order" o ON o.payment_collection_id=pc.id WHERE o.id=$1 AND pc.deleted_at IS NULL`,
    [orderId]
  )
  if (payment.rows[0]?.status !== "captured") {
    throw Object.assign(new Error("Chỉ tạo vận đơn sau khi thanh toán đã được xác nhận"), { statusCode: 409 })
  }

  const defaultWeight = positiveInt(process.env.GHN_DEFAULT_ITEM_WEIGHT_GRAMS, 300)
  const lines = await pool.query(
    `SELECT oli.id AS line_item_id, oli.title, v.sku, oli.unit_price,
            (oli.quantity - COALESCE((
              SELECT SUM(fi.quantity) FROM fulfillment_item fi
              JOIN fulfillment f ON f.id=fi.fulfillment_id
              WHERE fi.line_item_id=oli.id AND f.canceled_at IS NULL AND f.deleted_at IS NULL
            ),0))::int AS quantity,
            COALESCE(NULLIF(v.weight,0), NULLIF(p.weight,0)) AS catalog_weight
     FROM order_line_item oli
     LEFT JOIN product_variant v ON v.id=oli.variant_id
     LEFT JOIN product p ON p.id=COALESCE(oli.product_id, v.product_id)
     WHERE oli.order_id=$1
       AND NOT EXISTS (
         SELECT 1 FROM ebook_asset ea
         WHERE ea.variant_id=oli.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
       )`,
    [orderId]
  )
  return {
    order: order.rows[0],
    lines: lines.rows
      .map((line: any) => ({
        ...line,
        quantity: Number(line.quantity),
        unit_price: Number(line.unit_price),
        unit_weight: ghnWeightGrams(line.catalog_weight, defaultWeight),
      }))
      .filter((line: PhysicalLine) => line.quantity > 0) as PhysicalLine[],
  }
}

function buildGhnRequest(order: any, lines: PhysicalLine[]) {
  const toWardName = String(order.city ?? "").trim()
  const toProvinceName = String(order.province ?? "").trim()
  const toName = [order.first_name, order.last_name].filter(Boolean).join(" ").trim()
  const toAddress = [order.address_1, order.address_2, toWardName, toProvinceName].filter(Boolean).join(", ")
  if (String(order.country_code ?? "").trim().toLowerCase() !== "vn") {
    throw Object.assign(new Error("GHN chỉ nhận địa chỉ giao hàng tại Việt Nam"), { statusCode: 400 })
  }
  if (!toName || !order.phone || !toAddress || !toWardName || !toProvinceName) {
    throw Object.assign(
      new Error("Địa chỉ GHN thiếu tên người nhận, số điện thoại, địa chỉ, phường/xã hoặc tỉnh/thành phố"),
      { statusCode: 400 }
    )
  }
  const length = positiveInt(process.env.GHN_DEFAULT_LENGTH_CM, 25)
  const width = positiveInt(process.env.GHN_DEFAULT_WIDTH_CM, 18)
  const height = positiveInt(process.env.GHN_DEFAULT_HEIGHT_CM, 8)
  const weight = lines.reduce((sum, line) => sum + line.unit_weight * line.quantity, 0)
  const serviceTypeId = weight >= 20_000 ? 5 : 2
  const declaredValue = Math.min(
    lines.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
    5_000_000
  )
  return {
    client_order_code: `LUPUS-${order.display_id}`,
    to_name: toName,
    to_phone: String(order.phone),
    to_address: toAddress,
    to_ward_name: toWardName,
    to_province_name: toProvinceName,
    is_new_to_address: true,
    weight,
    length,
    width,
    height,
    service_type_id: serviceTypeId,
    payment_type_id: 1,
    required_note: process.env.GHN_REQUIRED_NOTE ?? "CHOXEMHANGKHONGTHU",
    cod_amount: 0,
    insurance_value: declaredValue,
    order_value: declaredValue,
    content: lines.map((line) => `${line.title} x${line.quantity}`).join(", ").slice(0, 2000),
    items: lines.map((line) => ({
      name: line.title.slice(0, 512),
      code: line.sku ?? undefined,
      quantity: line.quantity,
      price: line.unit_price,
      weight: line.unit_weight,
      ...(serviceTypeId === 5 ? { length, width, height } : {}),
    })),
  }
}

async function createWithGhn(request: Record<string, any>) {
  const token = process.env.GHN_TOKEN?.trim()
  const shopId = process.env.GHN_SHOP_ID?.trim()
  if (!token || !shopId) {
    throw Object.assign(new Error("Thiếu GHN_TOKEN hoặc GHN_SHOP_ID"), { statusCode: 503 })
  }
  const base = (process.env.GHN_API_BASE_URL ?? "https://dev-online-gateway.ghn.vn/shiip/public-api").replace(/\/$/, "")
  const controller = new AbortController()
  const timeoutMs = positiveInt(process.env.GHN_TIMEOUT_MS, 60_000)
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${base}/v2/shipping-order/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Token: token, ShopId: shopId },
      body: JSON.stringify(request),
      signal: controller.signal,
    })
    const body = (await response.json().catch(() => null)) as any
    if (!response.ok || body?.code !== 200 || !body?.data?.order_code) {
      throw Object.assign(new Error(body?.message ?? `GHN trả HTTP ${response.status}`), { statusCode: 502, providerResponse: body })
    }
    const trackingNumber = String(body.data.order_code)
    return {
      trackingNumber,
      trackingUrl: `https://donhang.ghn.vn/?order_code=${encodeURIComponent(trackingNumber)}`,
      labelUrl: "",
      response: body,
    }
  } catch (error: any) {
    if (error?.name === "AbortError") {
      throw Object.assign(
        new Error(`GHN không phản hồi trong ${Math.round(timeoutMs / 1000)} giây. Vui lòng thử lại; mã đơn nội bộ sẽ ngăn tạo trùng vận đơn.`),
        { statusCode: 504, cause: error }
      )
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

function createMock(order: any, request: Record<string, any>) {
  const trackingNumber = `DEMO-GHN-${String(order.display_id).padStart(6, "0")}`
  return {
    trackingNumber,
    trackingUrl: "",
    labelUrl: "",
    response: {
      code: 200,
      message: "Mock GHN order created",
      data: { order_code: trackingNumber, client_order_code: request.client_order_code, total_fee: 0 },
    },
  }
}

export class CarrierShippingService {
  async createForPaidOrder(orderId: string): Promise<CarrierShipmentResult> {
    const provider = configuredProvider()
    const idempotencyKey = `carrier:${orderId}`
    await pool.query(
      `INSERT INTO carrier_shipment (order_id, provider, status, idempotency_key)
       VALUES ($1,$2,'pending',$3) ON CONFLICT (order_id) DO NOTHING`,
      [orderId, provider, idempotencyKey]
    )
    const claimed = await pool.query(
      `UPDATE carrier_shipment
       SET provider=$2, status='processing', attempts=attempts+1, last_error=NULL, updated_at=NOW()
       WHERE order_id=$1 AND status IN ('pending','failed')
       RETURNING *`,
      [orderId, provider]
    )
    if (!claimed.rows[0]) {
      const current = (await pool.query(`SELECT * FROM carrier_shipment WHERE order_id=$1`, [orderId])).rows[0]
      return {
        provider: current.provider,
        status: current.status === "skipped" ? "skipped" : current.status === "created" ? "created" : "processing",
        tracking_number: current.tracking_number ?? null,
        tracking_url: current.tracking_url ?? null,
        label_url: current.label_url ?? null,
        fulfillment_id: current.fulfillment_id ?? null,
        duplicate: true,
      }
    }

    try {
      const { order, lines } = await loadOrder(orderId)
      if (lines.length === 0) {
        const skipped = await pool.query(
          `UPDATE carrier_shipment SET status='skipped', response=$2, updated_at=NOW() WHERE order_id=$1 RETURNING *`,
          [orderId, JSON.stringify({ reason: "no_physical_items_remaining" })]
        )
        return { provider, status: "skipped", tracking_number: null, tracking_url: null, label_url: null, fulfillment_id: null }
      }

      const request = buildGhnRequest(order, lines)
      await pool.query(`UPDATE carrier_shipment SET request=$2, updated_at=NOW() WHERE order_id=$1`, [orderId, JSON.stringify(request)])
      const created = provider === "ghn" ? await createWithGhn(request) : createMock(order, request)
      const fulfillment = await fulfillmentService.createFulfillment(
        orderId,
        lines.map((line) => ({ line_item_id: line.line_item_id, quantity: line.quantity })),
        order.shipping_option_id ?? undefined
      )
      const carrierData = {
        provider,
        status: "ready_to_pick",
        idempotency_key: idempotencyKey,
        tracking_number: created.trackingNumber,
        tracking_url: created.trackingUrl,
        label_url: created.labelUrl,
      }
      await pool.query(
        `UPDATE fulfillment
         SET provider_id=$2, data=COALESCE(data,'{}'::jsonb) || $3::jsonb
         WHERE id=$1`,
        [fulfillment.id, provider === "ghn" ? "ghn" : "mock_ghn", JSON.stringify({ carrier: carrierData, labels: [carrierData] })]
      )
      await pool.query(
        `UPDATE carrier_shipment
         SET status='created', fulfillment_id=$2, tracking_number=$3, tracking_url=$4, label_url=$5, response=$6, updated_at=NOW()
         WHERE order_id=$1`,
        [orderId, fulfillment.id, created.trackingNumber, created.trackingUrl, created.labelUrl, JSON.stringify(created.response)]
      )
      return {
        provider,
        status: "created",
        tracking_number: created.trackingNumber,
        tracking_url: created.trackingUrl,
        label_url: created.labelUrl,
        fulfillment_id: fulfillment.id,
      }
    } catch (error: any) {
      await pool.query(
        `UPDATE carrier_shipment SET status='failed', last_error=$2, response=COALESCE($3,response), updated_at=NOW() WHERE order_id=$1`,
        [orderId, error?.message ?? String(error), error?.providerResponse ? JSON.stringify(error.providerResponse) : null]
      )
      throw error
    }
  }
}

export const carrierShippingService = new CarrierShippingService()

import { pool } from "../../db"

type GhnAddressUnit = {
  _id: number
  name: string
  extension_names?: string[]
  status?: number
}

type QuoteLine = {
  title: string
  sku: string | null
  quantity: number
  unit_price: number
  unit_weight: number
}

type QuoteOwner = {
  currency_code: string
  address_1: string | null
  address_2: string | null
  city: string | null
  province: string | null
  country_code: string | null
}

export type GhnShippingQuote = {
  amount: number
  currency_code: "vnd"
  provider: "ghn"
  service_type_id: number
  weight: number
  ward_id: number
  ward_name: string
  province_id: number
  province_name: string
  fee_breakdown: Record<string, number>
}

const positiveInt = (value: unknown, fallback: number) => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function ghnWeightGrams(value: unknown, fallback: number) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  const unit = String(process.env.GHN_CATALOG_WEIGHT_UNIT ?? "kg").trim().toLowerCase()
  const grams = unit === "kg" ? parsed * 1000 : parsed
  return Math.max(1, Math.round(grams))
}

export function normalizeGhnAddressName(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function withoutAdministrativePrefix(value: string) {
  return value.replace(/^(thanh pho|tp|tinh|phuong|p|xa|thi tran)\s+/, "")
}

function findAddressUnit(units: GhnAddressUnit[], input: string, label: string) {
  const wanted = normalizeGhnAddressName(input)
  const wantedShort = withoutAdministrativePrefix(wanted)
  const active = units.filter((unit) => unit.status == null || unit.status === 1)
  const exact = active.find((unit) =>
    [unit.name, ...(unit.extension_names ?? [])].some((name) => normalizeGhnAddressName(name) === wanted)
  )
  if (exact) return exact
  const relaxed = active.find((unit) =>
    [unit.name, ...(unit.extension_names ?? [])].some(
      (name) => withoutAdministrativePrefix(normalizeGhnAddressName(name)) === wantedShort
    )
  )
  if (relaxed) return relaxed
  throw Object.assign(new Error(`Không tìm thấy ${label} “${input}” trong danh mục địa chỉ mới của GHN.`), { statusCode: 400 })
}

const masterCache = new Map<string, { expiresAt: number; data: GhnAddressUnit[] }>()
const quoteCache = new Map<string, { expiresAt: number; data: GhnShippingQuote }>()

function ghnConfig() {
  const token = process.env.GHN_TOKEN?.trim()
  const shopId = process.env.GHN_SHOP_ID?.trim()
  if (!token || !shopId) {
    throw Object.assign(new Error("Thiếu GHN_TOKEN hoặc GHN_SHOP_ID để tính phí giao hàng."), { statusCode: 503 })
  }
  return {
    token,
    shopId,
    base: (process.env.GHN_API_BASE_URL ?? "https://dev-online-gateway.ghn.vn/shiip/public-api").replace(/\/$/, ""),
    timeoutMs: positiveInt(process.env.GHN_TIMEOUT_MS, 60_000),
  }
}

async function ghnRequest(path: string, init?: RequestInit) {
  const config = ghnConfig()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const response = await fetch(`${config.base}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Token: config.token,
        ShopId: config.shopId,
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    })
    const body = (await response.json().catch(() => null)) as any
    if (!response.ok || body?.code !== 200) {
      throw Object.assign(new Error(body?.message ?? `GHN trả HTTP ${response.status}`), {
        statusCode: response.status >= 500 ? 502 : 400,
        providerResponse: body,
      })
    }
    return body.data
  } catch (error: any) {
    if (error?.name === "AbortError") {
      throw Object.assign(new Error(`GHN không phản hồi trong ${Math.round(config.timeoutMs / 1000)} giây khi tính cước.`), {
        statusCode: 504,
        cause: error,
      })
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

async function cachedMasterData(key: string, load: () => Promise<GhnAddressUnit[]>) {
  const cached = masterCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.data
  const data = await load()
  masterCache.set(key, { expiresAt: Date.now() + 15 * 60_000, data })
  return data
}

async function resolveNewAddress(provinceInput: string, wardInput: string) {
  const provinces = await cachedMasterData("provinces", async () => {
    const data = await ghnRequest("/v3/master-data/province/all?offset=0&limit=200")
    return Array.isArray(data) ? data : []
  })
  const province = findAddressUnit(provinces, provinceInput, "tỉnh/thành phố")
  const wards = await cachedMasterData(`wards:${province._id}`, async () => {
    const data = await ghnRequest(
      `/v3/master-data/ward/all-by-province-id?province_id=${province._id}&offset=0&limit=200`
    )
    return Array.isArray(data) ? data : []
  })
  return { province, ward: findAddressUnit(wards, wardInput, "phường/xã") }
}

async function loadOwner(kind: "cart" | "order", id: string): Promise<{ owner: QuoteOwner; lines: QuoteLine[] }> {
  const owner =
    kind === "cart"
      ? await pool.query(
          `SELECT c.currency_code, a.address_1, a.address_2, a.city, a.province, a.country_code
           FROM cart c LEFT JOIN cart_address a ON a.cart_id=c.id AND a.kind='shipping'
           WHERE c.id=$1 AND c.deleted_at IS NULL`,
          [id]
        )
      : await pool.query(
          `SELECT o.currency_code, a.address_1, a.address_2, a.city, a.province, a.country_code
           FROM "order" o LEFT JOIN order_address a ON a.order_id=o.id AND a.kind='shipping'
           WHERE o.id=$1 AND o.deleted_at IS NULL`,
          [id]
        )
  if (!owner.rows[0]) {
    throw Object.assign(new Error(kind === "cart" ? "Cart not found" : "Order not found"), { statusCode: 404 })
  }

  const defaultWeight = positiveInt(process.env.GHN_DEFAULT_ITEM_WEIGHT_GRAMS, 300)
  const lines =
    kind === "cart"
      ? await pool.query(
          `SELECT li.title, v.sku, li.quantity, li.unit_price,
                  COALESCE(NULLIF(v.weight,0), NULLIF(p.weight,0)) AS catalog_weight
           FROM cart_line_item li
           LEFT JOIN product_variant v ON v.id=li.variant_id
           LEFT JOIN product p ON p.id=COALESCE(li.product_id, v.product_id)
           WHERE li.cart_id=$1 AND li.deleted_at IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM ebook_asset ea
               WHERE ea.variant_id=li.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
             )`,
          [id]
        )
      : await pool.query(
          `SELECT li.title, v.sku, li.quantity, li.unit_price,
                  COALESCE(NULLIF(v.weight,0), NULLIF(p.weight,0)) AS catalog_weight
           FROM order_line_item li
           LEFT JOIN product_variant v ON v.id=li.variant_id
           LEFT JOIN product p ON p.id=COALESCE(li.product_id, v.product_id)
           WHERE li.order_id=$1
             AND NOT EXISTS (
               SELECT 1 FROM ebook_asset ea
               WHERE ea.variant_id=li.variant_id AND ea.is_active=TRUE AND ea.deleted_at IS NULL
             )`,
          [id]
        )

  return {
    owner: owner.rows[0],
    lines: lines.rows.map((line: any) => ({
      title: String(line.title),
      sku: line.sku ? String(line.sku) : null,
      quantity: Number(line.quantity),
      unit_price: Number(line.unit_price),
      unit_weight: ghnWeightGrams(line.catalog_weight, defaultWeight),
    })),
  }
}

async function calculate(kind: "cart" | "order", id: string): Promise<GhnShippingQuote> {
  const { owner, lines } = await loadOwner(kind, id)
  if (String(owner.currency_code).toLowerCase() !== "vnd") {
    throw Object.assign(new Error("GHN chỉ báo giá bằng VND."), { statusCode: 400 })
  }
  if (String(owner.country_code ?? "").toLowerCase() !== "vn") {
    throw Object.assign(new Error("GHN chỉ nhận địa chỉ giao hàng tại Việt Nam."), { statusCode: 400 })
  }
  const address1 = String(owner.address_1 ?? "").trim()
  const address2 = String(owner.address_2 ?? "").trim()
  const wardInput = String(owner.city ?? "").trim()
  const provinceInput = String(owner.province ?? "").trim()
  if (!address1 || !wardInput || !provinceInput) {
    throw Object.assign(new Error("Vui lòng nhập đầy đủ địa chỉ, phường/xã và tỉnh/thành phố để GHN tính cước."), {
      statusCode: 400,
    })
  }
  if (!lines.length) {
    throw Object.assign(new Error("Giỏ hàng không có sách giấy cần GHN giao."), { statusCode: 400 })
  }

  const fingerprint = JSON.stringify({ owner, lines })
  const cacheKey = `${kind}:${id}:${fingerprint}`
  const cached = quoteCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.data

  const { province, ward } = await resolveNewAddress(provinceInput, wardInput)
  const weight = lines.reduce((sum, line) => sum + line.unit_weight * line.quantity, 0)
  const serviceTypeId = weight >= 20_000 ? 5 : 2
  const length = positiveInt(process.env.GHN_DEFAULT_LENGTH_CM, 25)
  const width = positiveInt(process.env.GHN_DEFAULT_WIDTH_CM, 18)
  const height = positiveInt(process.env.GHN_DEFAULT_HEIGHT_CM, 8)
  const declaredValue = Math.min(
    lines.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
    5_000_000
  )
  const fullAddress = [address1, address2, ward.name, province.name].filter(Boolean).join(", ")
  const data = await ghnRequest("/v2/shipping-order/fee", {
    method: "POST",
    body: JSON.stringify({
      is_new_to_address: true,
      to_ward_id_v2: ward._id,
      to_address_v2: fullAddress,
      service_type_id: serviceTypeId,
      weight,
      length,
      width,
      height,
      insurance_value: declaredValue,
      cod_value: 0,
      items: lines.map((line) => ({
        name: line.title.slice(0, 512),
        code: line.sku ?? undefined,
        quantity: line.quantity,
        price: line.unit_price,
        weight: line.unit_weight,
        ...(serviceTypeId === 5 ? { length, width, height } : {}),
      })),
    }),
  })
  const amount = Number(data?.total)
  if (!Number.isFinite(amount) || amount < 0) {
    throw Object.assign(new Error("GHN không trả về tổng cước hợp lệ."), { statusCode: 502 })
  }
  const quote: GhnShippingQuote = {
    amount,
    currency_code: "vnd",
    provider: "ghn",
    service_type_id: serviceTypeId,
    weight,
    ward_id: ward._id,
    ward_name: ward.name,
    province_id: province._id,
    province_name: province.name,
    fee_breakdown: Object.fromEntries(
      Object.entries(data ?? {})
        .filter(([, value]) => typeof value === "number")
        .map(([key, value]) => [key, Number(value)])
    ),
  }
  quoteCache.set(cacheKey, { expiresAt: Date.now() + 60_000, data: quote })
  return quote
}

export const ghnQuoteService = {
  forCart: (cartId: string) => calculate("cart", cartId),
  forOrder: (orderId: string) => calculate("order", orderId),
}

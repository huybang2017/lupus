import "dotenv/config"

type GhnShop = {
  _id: number
  name?: string
  status?: number
  address?: string
}

async function main() {
  const token = process.env.GHN_TOKEN?.trim()
  const shopId = process.env.GHN_SHOP_ID?.trim()
  const baseUrl = (process.env.GHN_API_BASE_URL ?? "").trim().replace(/\/$/, "")

  if (process.env.SHIPPING_PROVIDER !== "ghn") {
    throw new Error("SHIPPING_PROVIDER phải là ghn")
  }
  if (!token) throw new Error("Thiếu GHN_TOKEN trong server/.env")
  if (!shopId) throw new Error("Thiếu GHN_SHOP_ID trong server/.env")
  if (!baseUrl) throw new Error("Thiếu GHN_API_BASE_URL trong server/.env")

  const response = await fetch(`${baseUrl}/v2/shop/all?offset=0&limit=100`, {
    headers: { Token: token },
  })
  const body = (await response.json().catch(() => null)) as any
  if (!response.ok || body?.code !== 200) {
    throw new Error(`GHN trả ${response.status}: ${body?.message ?? "Không đọc được phản hồi"}`)
  }

  const shops: GhnShop[] = Array.isArray(body?.data?.shops) ? body.data.shops : []
  const shop = shops.find((item) => String(item._id) === shopId)
  if (!shop) {
    throw new Error(`Token hợp lệ nhưng không quản lý GHN_SHOP_ID=${shopId}`)
  }
  if (shop.status !== 1) {
    throw new Error(`Shop ${shopId} đang không hoạt động (status=${shop.status})`)
  }
  const pickupAddress = shop.address?.trim()
  if (!pickupAddress) {
    throw new Error(`Shop ${shopId} chưa có địa chỉ lấy hàng; hãy cập nhật kho trên cổng GHN rồi chạy lại`)
  }

  const environment = baseUrl.includes("dev-online-gateway") ? "Staging" : "Production"
  console.log(`GHN ${environment}: kết nối thành công`)
  console.log(`ShopId: ${shop._id}`)
  console.log(`Tên shop: ${shop.name ?? "(không có)"}`)
  console.log(`Địa chỉ lấy hàng: ${pickupAddress}`)
}

main().catch((error) => {
  console.error(`Kiểm tra GHN thất bại: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})

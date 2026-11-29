# Kịch bản demo đề tài 03 — BI, TMĐT đa kênh và dự báo

Tài liệu này bám theo ba ý phải trình bày trong buổi demo:

1. Admin tạo sản phẩm đa biến thể (màu, size, SKU), sau đó khách đặt hàng trên Storefront.
2. Hệ thống sinh VietQR động, nhận webhook thanh toán thành công và tự tạo mã vận đơn.
3. Dashboard BI chạy Linear Regression để dự báo doanh thu tháng kế tiếp.

> Ghi chú đồng bộ báo cáo: phần triển khai thống nhất chọn **GHN**. Cước không còn cố định 30.000đ; checkout gọi API GHN để tính theo địa chỉ, khối lượng, kích thước và giá trị bảo hiểm, sau đó cộng cước vào tổng VietQR. Khi chốt báo cáo nên ghi rõ “báo giá GHN động và tự động tạo vận đơn GHN sau webhook VietQR thành công”.

## 1. Chuẩn bị một lần

Backend chỉ đọc `server/.env`. Dùng `server/.env.template` làm danh sách tham khảo, rồi điền cấu hình PostgreSQL, VietQR và GHN vào `server/.env`. Sau đó chạy migration bổ sung:

```powershell
npm.cmd run db:migrate:vietqr-carrier --workspace @dtc/lupus-backend
npm.cmd run db:migrate:ghn-shipping --workspace @dtc/lupus-backend
```

Chạy toàn bộ dự án ở thư mục gốc:

```powershell
npm.cmd run dev
```

Khi chưa có tài khoản GHN, giữ cấu hình sau để demo ổn định, không phụ thuộc mạng ngoài:

```dotenv
SHIPPING_PROVIDER=mock
ALLOW_PAYMENT_WEBHOOK_SIMULATION=true
```

Chế độ `mock` vẫn chạy toàn bộ nghiệp vụ sau thanh toán và tạo một mã vận đơn demo có tính lặp an toàn. Khi có thông tin GHN thật, thay `mock` bằng `ghn` theo mục 4.

## 2. Luồng demo đề xuất

### Bước 1 — Sản phẩm đa biến thể

1. Vào Admin > Products và tạo sản phẩm.
2. Tạo hai option, ví dụ `Màu` và `Size`.
3. Tạo các biến thể tương ứng; mỗi biến thể phải có SKU riêng, giá và tồn kho.
4. Mở Storefront, chọn đúng màu/size rồi thêm vào giỏ và hoàn tất checkout.

### Bước 2 — VietQR, webhook và mã vận đơn

1. Nhập địa chỉ nhận hàng đúng tên phường/xã và tỉnh/thành phố trong danh mục mới của GHN.
2. Ở bước giao hàng, chỉ ra cước GHN được báo động và được cộng vào tổng đơn.
3. Chọn thanh toán VietQR; chỉ ra số tiền QR đã gồm tiền sách và cước giao hàng.
4. Trong Admin > Orders, mở đơn đang chờ thanh toán và bấm **Giả lập webhook VietQR**.
5. Quan sát đơn được ghi nhận thanh toán đúng một lần và phần Fulfillment xuất hiện nhà vận chuyển cùng mã vận đơn.
6. Có thể bấm/gửi lại cùng giao dịch để chứng minh webhook idempotent: hệ thống không tạo thêm payment, fulfillment hoặc vận đơn.

Nút mô phỏng gọi đúng cùng một service với webhook công khai. Ở production, nút bị khóa trừ khi chủ động đặt `ALLOW_PAYMENT_WEBHOOK_SIMULATION=true`.

Webhook công khai:

```http
POST /webhooks/vietqr
x-vietqr-webhook-secret: <VIETQR_WEBHOOK_SECRET>
Content-Type: application/json
```

Payload chuẩn hóa mà backend nhận:

```json
{
  "event_id": "evt-demo-001",
  "transaction_id": "bank-txn-001",
  "status": "success",
  "amount": 350000,
  "currency": "VND",
  "reference": "LUPUS-47",
  "paid_at": "2026-11-13T04:30:00.000Z"
}
```

Backend kiểm tra secret, mã tham chiếu, đúng đơn hàng, đúng tiền/tệ và khóa giao dịch trước khi capture. `event_id` và `transaction_id` đều được lưu để chống xử lý lặp.

### Bước 3 — BI và Linear Regression

1. Vào Admin > Dashboard.
2. Bấm **Run Linear Regression**.
3. Trình bày doanh thu dự báo tháng kế tiếp, xu hướng doanh thu mỗi tháng, hệ số R² và 12 điểm dữ liệu huấn luyện.

Đây là mô hình hồi quy tuyến tính OLS đơn giản phù hợp yêu cầu demo. Dự báo có thể âm khi xu hướng giảm; API sẽ chặn kết quả hiển thị ở mức 0 đồng. Trong hệ thống thật nên bổ sung mùa vụ, khuyến mãi và khoảng tin cậy.

## 3. VietQR có cần API key không?

Không cần API key để **sinh QR chuyển khoản**. Thư viện hiện tại mã hóa BIN ngân hàng, số tài khoản, số tiền và nội dung chuyển khoản theo chuẩn VietQR ngay trong backend.

VietQR chỉ là dữ liệu QR, không tự chứng minh tiền đã vào tài khoản. Production cần webhook từ ngân hàng hoặc nhà cung cấp đối soát giao dịch. Adapter của nhà cung cấp cần chuyển payload riêng của họ thành payload chuẩn hóa ở trên rồi gọi service hiện tại; tuyệt đối không cho trình duyệt tự xác nhận đã thanh toán.

## 4. Lấy và áp dụng API GHN

### Lấy Token và ShopId

1. Tạo tài khoản môi trường thử nghiệm tại cổng developer GHN.
2. Vào **Quản lý token**, xác thực OTP và sao chép token của môi trường thử nghiệm.
3. Gọi API lấy danh sách cửa hàng `GET /v2/shop/all` với header `Token`; trường `_id` của cửa hàng là `GHN_SHOP_ID`.
4. Token staging và production tách biệt. Không đưa token vào frontend hoặc commit lên Git.

Tài liệu chính thức:

- Token: <https://developer.ghn.dev/vi/docs/token/get-token>
- Shop/ShopId: <https://developer.ghn.dev/vi/docs/shop/get-shop>
- Tạo đơn: <https://developer.ghn.dev/en/docs/order/create>

### Cấu hình staging

```dotenv
SHIPPING_PROVIDER=ghn
GHN_TOKEN=<token-staging>
GHN_SHOP_ID=<shop-id>
GHN_API_BASE_URL=https://dev-online-gateway.ghn.vn/shiip/public-api
```

Khởi động lại backend sau khi đổi `.env`. Service gửi request đến `/v2/shipping-order/create` với headers `Token` và `ShopId`, đồng thời dùng `client_order_code=LUPUS-<mã-đơn>` để retry an toàn. Vì khách đã thanh toán VietQR nên `cod_amount=0`.

Trước khi khách chọn phương thức giao hàng, backend gọi `/v2/shipping-order/fee` theo địa chỉ người nhận và khối lượng sách. Giá trả về được lưu vào shipping method, hiển thị trong tóm tắt đơn và cộng vào payment collection/VietQR. Vận đơn dùng `payment_type_id=1`: GHN thu cước từ Shop, còn khách hoàn lại khoản cước đó cho Shop trong tổng thanh toán VietQR.

Kiểm tra token, môi trường và ShopId trước khi chạy demo:

```powershell
cd D:\lupus\server
npm.cmd run ghn:check
```

Mô hình địa chỉ mới của GHN lấy tên phường/xã và tỉnh/thành trực tiếp từ địa chỉ người nhận đã nhập ở checkout. Địa chỉ kho lấy hàng được GHN lấy từ hồ sơ của `GHN_SHOP_ID`; không cần khai báo lại bằng biến môi trường. Trước buổi demo nên kiểm tra tên địa chỉ người nhận khớp danh mục GHN, nếu không API sẽ từ chối đơn.

### Chuyển production

Đổi base URL thành:

```dotenv
GHN_API_BASE_URL=https://online-gateway.ghn.vn/shiip/public-api
```

Sau đó thay bằng token và ShopId production. Nên giữ `ALLOW_PAYMENT_WEBHOOK_SIMULATION=false` ở production.

## 5. Checklist trước khi trình bày

- Sản phẩm có ít nhất 2 option và nhiều SKU, mỗi SKU có giá/tồn kho.
- QR hiển thị đúng số tiền và mã tham chiếu của đơn.
- Cước GHN hiển thị tại bước giao hàng, phần tóm tắt và đã nằm trong tổng VietQR.
- Đơn trước webhook ở trạng thái chờ thanh toán.
- Sau webhook chỉ có đúng 1 payment capture, 1 fulfillment và 1 carrier shipment.
- Có mã vận đơn mock hoặc mã GHN thật trong phần Fulfillment.
- Dashboard hiển thị đúng tháng kế tiếp theo múi giờ Việt Nam.
- Giải thích được R² là độ phù hợp của đường hồi quy, không phải phần trăm chắc chắn của dự báo.
- Không để secret/token xuất hiện trên màn hình demo hoặc trong Git.

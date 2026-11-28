# Khắc Phục Sự Cố Khi Reset Database & Rebuild Docker

---

## 1. Cơ Chế Tự Động (Đã Cấu Hình Sẵn)

Khi bạn khởi động lại Docker Dev bằng lệnh:
```powershell
docker compose --env-file ./.env.dev -f docker-compose.dev.yml up -d
```
Service `migrate` sẽ **tự động**:
1. Chạy 13 migrations tạo đầy đủ schema database.
2. Seed sẵn các quyền: `Admin`, `Author`, `User`.
3. Seed sẵn 2 tài khoản mặc định:
   - **Admin**: `admin@example.com` / `ExamplePass123!`
   - **Author**: `author_test@example.com` / `Password123!`

---

## 2. Lệnh Cứu Hộ Thủ Công (Nếu Cần Khởi Tạo Lại Thủ Công)

Nếu vì lý do nào đó cơ chế tự động bị ngắt quãng hoặc bạn muốn reset dữ liệu thủ công:

### Cách 1 Lệnh Duy Nhất (Khuyên Dùng):
```powershell
# Chạy từ máy host khi API đang nằm trong Docker:
npm run docker:db:setup

# Hoặc khi chạy backend trên host:
npm run db:setup
```

Lệnh trên sẽ tự động hoàn tất cả 2 bước: `migration:run` + `seed:dev`.

---

## 3. Bảng Tra Cứu Lỗi Phổ Biến

| Mã lỗi / Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `500 relation "users" does not exist` | Database trống do vừa xóa volume | Chạy `npm run docker:db:setup` |
| `401 Wrong credentials` khi đăng nhập Admin | Chưa seed tài khoản Admin | Chạy `npm run docker:seed` |
| `400 property order should not exist` | Request body thừa trường `order` | Xóa trường `order` trong body request |
| `Port 3000 already in use` | Tiến trình API cũ chưa giải phóng port | Chạy `npm run docker:dev:down` rồi bật lại |

---

## 4. Kiểm Tra Nhanh Sau Khi Xử Lý

```powershell
# Kiểm tra đăng nhập Admin:
Invoke-RestMethod -Uri "http://127.0.0.1:3000/auth/sign-in" -Method POST `
  -ContentType "application/json" `
  -Body '{"email":"admin@example.com","password":"ExamplePass123!"}'

# Kiểm tra đăng nhập Author:
Invoke-RestMethod -Uri "http://127.0.0.1:3000/auth/sign-in" -Method POST `
  -ContentType "application/json" `
  -Body '{"email":"author_test@example.com","password":"Password123!"}'
```
Cả hai request phải trả về mã `201` cùng `access_token` và `refresh_token`.

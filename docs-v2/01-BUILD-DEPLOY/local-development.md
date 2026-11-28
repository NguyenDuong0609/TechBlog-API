# Hướng Dẫn Phát Triển Local (Local Development)

Hướng dẫn thiết lập và chạy dự án NestJS Blog Technical Platform trên máy phát triển local.

---

## 1. Yêu Cầu Môi Trường
- **Node.js**: >= 24.15.0
- **Docker Desktop** (hỗ trợ Docker Compose v2)
- **Git**

---

## 2. Cài Đặt & Cấu Hình Ban Đầu

```powershell
# 1. Cài đặt thư viện
npm ci

# 2. Tạo file cấu hình môi trường từ mẫu
Copy-Item .env.example .env.dev
```

> [!NOTE]
> File `.env.dev` đã được cấu hình sẵn các giá trị mặc định cho local:
> - Port API: `3000`
> - Port PostgreSQL exposed: `5433` (DB: `nestjs_boilerplate`, User: `postgres`, Pass: `BlogTechnical`)
> - Port Redis exposed: `6379` (Pass: `BlogTechnical`)

---

## 3. Khởi Chạy Môi Trường Phát Triển

Bạn có thể chọn **1 trong 2 cách** tùy nhu cầu:

### Cách A: Chạy Full Docker (Đơn giản nhất, không cần cài DB/Redis trên máy)
Docker Compose sẽ khởi chạy API, PostgreSQL, Redis và **tự động chạy migration + seed tài khoản**:

```powershell
# Khởi động ngầm tất cả dịch vụ
docker compose --env-file ./.env.dev -f docker-compose.dev.yml up -d

# Xem log API
docker compose -f docker-compose.dev.yml logs -f api

# Dừng hệ thống
docker compose --env-file ./.env.dev -f docker-compose.dev.yml down
```

---

### Cách B: Chạy Backend trên Host + DB/Redis trong Docker (Hot-Reload nhanh nhất)

```powershell
# 1. Bật PostgreSQL và Redis
npm run docker:infra:up

# 2. Khởi tạo Database (chạy 13 migrations và seed tài khoản Admin, Author)
npm run db:setup

# 3. Khởi động NestJS backend với chế độ watch (hot-reload)
npm run start:dev
```

---

## 4. Quản Lý Database (Migrations & Seeds)

Các lệnh thao tác Database chuẩn:

```powershell
# 1. Setup nhanh toàn bộ Database (Migration + Seed Admin & Author):
npm run db:setup                   # Chạy trên Host
npm run docker:db:setup            # Chạy khi API đang nằm trong Docker

# 2. Chỉ chạy Migrations:
npm run migration:run              # Trên Host
npm run docker:migrate             # Trong Docker

# 3. Chỉ chạy Seed tài khoản:
npm run seed:dev                   # Trên Host
npm run docker:seed                # Trong Docker

# 4. Tạo Migration mới sau khi sửa Entity:
npm run migration:generate -- src/database/migrations/<TenMigration>

# 5. Kiểm tra trạng thái Migration:
npm run migration:show
```

---

## 5. Kiểm Tra Hoạt Động (Health Check & API Docs)

- **API Health Check**: `http://localhost:3000/health/ready`
- **Swagger UI**: `http://localhost:3000/api-docs` (Đăng nhập Basic Auth với `local-docs` / `replace-with-at-least-16-characters`)
- **Redis Cache UI**: `http://localhost:5540` (RedisInsight)
- **Tài khoản test có sẵn**:
  - Admin: `admin@example.com` / `ExamplePass123!`
  - Author: `author_test@example.com` / `Password123!`

---

## 6. Chạy Kiểm Thử (Tests & Lint)

```powershell
# Chạy Unit Tests
npm test

# Chạy E2E Tests
npm run test:e2e

# Kiểm tra cú pháp Code (Lint)
npm run lint
```

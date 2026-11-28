# Hướng Dẫn Build & Deploy (Gọn Nhẹ & Chuẩn Hóa)

Tài liệu hướng dẫn khởi chạy, build và deploy dự án **NestJS Blog Technical Platform** theo chuẩn backend & database.

---

## ⚡ Quick Start (Bảng Lệnh Nhanh)

### Cách 1: Chạy Full Docker (Khuyên Dùng – Tự động 100%)
> Tự động migrate database và khởi tạo sẵn tài khoản Admin, Author khi khởi động!

```powershell
# 1. Khởi động toàn bộ hệ thống (API, Database, Redis, Migrations & Seeds)
docker compose --env-file ./.env.dev -f docker-compose.dev.yml up -d

# Hoặc dùng npm script có sẵn:
npm run docker:dev

# Kiểm tra log API:
docker compose -f docker-compose.dev.yml logs -f api
```

---

### Cách 2: Chạy Backend Trên Host + Database Trong Docker
> Phù hợp khi muốn code, debug và hot-reload trực tiếp trên máy host.

```powershell
# Bước 1: Khởi động PostgreSQL & Redis trong Docker
npm run docker:infra:up

# Bước 2: Setup Database (chạy 13 migrations + seed tài khoản Admin/Author)
npm run db:setup

# Bước 3: Chạy NestJS Backend trên Host
npm run start:dev
```

---

## 🗄️ Các Lệnh Quản Lý Database Chuẩn Backend

Dự án cung cấp các lệnh npm chuẩn để thao tác database y hệt môi trường local:

| Thao tác | Chạy trên Host | Chạy qua Docker |
|---|---|---|
| **Chạy Migrations** | `npm run migration:run` | `npm run docker:migrate` |
| **Seed Tài Khoản (Admin/Author)** | `npm run seed:dev` | `npm run docker:seed` |
| **Setup Toàn Bộ DB (Migrate + Seed)** | `npm run db:setup` | `npm run docker:db:setup` |
| **Xem trạng thái Migrations** | `npm run migration:show` | `docker compose exec api npm run migration:show` |
| **Tạo Migration mới** | `npm run migration:generate -- src/database/migrations/<TenMigration>` | — |

---

## 🚀 Triển Khai Production (1 Lệnh)

```bash
# Build và chạy toàn bộ stack production (tự động chạy migration trước khi API start)
APP_VERSION=$(git rev-parse HEAD) docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build

# Hoặc bằng npm script:
npm run docker:prod
```

---

## 🌐 Danh Sách Port & Dịch Vụ Chuẩn

| Dịch vụ | URL / Port Host | Tài khoản mặc định |
|---|---|---|
| **NestJS API** | `http://localhost:3000` | — |
| **Swagger UI** | `http://localhost:3000/api-docs` | `SWAGGER_USERNAME` / `SWAGGER_PASSWORD` trong `.env.dev` |
| **PostgreSQL** | `localhost:5433` (DB: `nestjs_boilerplate`) | `postgres` / `BlogTechnical` |
| **Redis** | `localhost:6379` | Password: `BlogTechnical` |
| **RedisInsight (Cache UI)** | `http://localhost:5540` | Giao diện trực quan xem Redis keys |
| **Grafana Dashboard** | `http://localhost:3001` | `admin` / cấu hình trong `.env.dev` |

---

## 👥 Tài Khoản Test Được Seed Sẵn

Sau khi chạy `npm run db:setup` (hoặc khởi động Docker Dev):

| Role | Email | Password |
|---|---|---|
| 🔴 **Admin** | `admin@example.com` | `ExamplePass123!` |
| 🟢 **Author** | `author_test@example.com` | `Password123!` |

---

## 📂 Chi Tiết Từng Phần

- [local-development.md](local-development.md) – Hướng dẫn chi tiết phát triển local trên host & Docker
- [docker-setup.md](docker-setup.md) – Cấu trúc Docker Compose, Multi-stage Dockerfile và Volumes
- [production-deploy.md](production-deploy.md) – Hướng dẫn cấu hình và checklist triển khai Production
- [troubleshooting-docker-rebuild.md](troubleshooting-docker-rebuild.md) – Khắc phục sự cố khi reset/rebuild volume
- [ci-cd-pipeline.md](ci-cd-pipeline.md) – Quy trình pipeline CI/CD tự động

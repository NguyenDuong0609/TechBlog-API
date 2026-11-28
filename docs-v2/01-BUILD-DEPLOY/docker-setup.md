# Thiết Lập & Vận Hành Docker (Docker Setup)

Hướng dẫn ngắn gọn cách quản lý các dịch vụ Docker Compose trong dự án.

---

## 1. Các File Docker Compose

| File | Mục đích | Cách chạy nhanh |
|---|---|---|
| `docker-compose.dev.yml` | Toàn bộ môi trường dev (API, DB, Redis, Migrate tự động) | `npm run docker:dev` |
| `docker-compose-infrastructure.yml` | Chỉ DB + Redis (phục vụ chạy NestJS trên host) | `npm run docker:infra:up` |
| `docker-compose.prod.yml` | Môi trường Production chuẩn tối ưu | `npm run docker:prod` |
| `docker-compose.audit.yml` | Observability stack (Grafana, Loki, Prometheus, Alloy) | Kích hoạt với profile `monitoring` |

---

## 2. Thao Tác Thường Dùng Với Docker Dev

```powershell
# 1. Khởi động hệ thống (tự động migrate & seed)
docker compose --env-file ./.env.dev -f docker-compose.dev.yml up -d

# 2. Build lại image khi có thay đổi package.json / Dockerfile
docker compose --env-file ./.env.dev -f docker-compose.dev.yml up -d --build

# 3. Xem logs API theo thời gian thực
docker compose -f docker-compose.dev.yml logs -f api

# 4. Kiểm tra trạng thái containers
docker compose --env-file ./.env.dev -f docker-compose.dev.yml ps

# 5. Dừng các container (giữ nguyên dữ liệu database)
docker compose --env-file ./.env.dev -f docker-compose.dev.yml down

# 6. Reset toàn bộ dữ liệu (xóa volume DB) và khởi động lại
docker compose --env-file ./.env.dev -f docker-compose.dev.yml down -v
docker compose --env-file ./.env.dev -f docker-compose.dev.yml up -d
```

> [!TIP]
> **Cơ chế tự động hóa**: Khi bạn chạy `up`, service `migrate` sẽ chạy trước để hoàn tất toàn bộ 13 migrations và seed sẵn tài khoản `Admin` (`admin@example.com` / `ExamplePass123!`) cùng `Author` (`author_test@example.com` / `Password123!`). Sau đó `api` mới khởi động. Bạn không cần gõ lệnh migrate thủ công.

---

## 3. Quản Lý Database Qua Docker

Nếu cần thao tác database trực tiếp từ ngoài host:

```powershell
# Setup lại Database (Migrate + Seed):
npm run docker:db:setup

# Chỉ chạy migration:
npm run docker:migrate

# Chỉ chạy seed:
npm run docker:seed

# Mở psql console trực tiếp vào container PostgreSQL:
docker exec -it nestjs_blog_technical-postgres_db-1 psql -U postgres -d nestjs_boilerplate
```

---

## 4. Mapping Port Trên Máy Host

- **API**: `3000` (`http://localhost:3000`)
- **PostgreSQL**: `5433` (kết nối qua DBeaver / pgAdmin với `localhost:5433`, db: `nestjs_boilerplate`, user: `postgres`, pass: `BlogTechnical`)
- **Redis**: `6379`
- **RedisInsight UI**: `5540` (`http://localhost:5540`)
- **Grafana Dashboard**: `3001` (`http://localhost:3001` khi bật profile monitoring)

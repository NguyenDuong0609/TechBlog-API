# Triển Khai Production (Production Deploy)

Hướng dẫn ngắn gọn quy trình build và deploy dự án trong môi trường Production.

---

## 1. Yêu Cầu Trước Khi Deploy
1. Máy chủ đã cài đặt **Docker** & **Docker Compose v2**.
2. Đã tạo file `.env.prod` với các biến bảo mật thực tế (sử dụng mật khẩu mạnh, JWT secrets ngẫu nhiên ít nhất 32 ký tự).
3. Đặt cờ bảo mật: `SWAGGER_ENABLED=false` và `ENABLE_METRICS=true`.

---

## 2. Lệnh Triển Khai (Deploy)

### Deploy Stack Tiêu Chuẩn (API + DB + Redis + Auto Migration)

```bash
# 1. Gán phiên bản phát hành và chạy build + up
APP_VERSION=$(git rev-parse HEAD) docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build

# 2. Hoặc sử dụng npm script có sẵn:
npm run docker:prod
```

> [!NOTE]
> Trong `docker-compose.prod.yml`, service `migrate` sẽ chạy TypeORM migration tự động trước. Khi migration thành công (`service_completed_successfully`), service `api` mới chính thức khởi động và nhận traffic.

### Deploy Kèm Observability Stack (Grafana, Loki, Prometheus, Alloy)

```bash
APP_VERSION=$(git rev-parse HEAD) docker compose --env-file .env.prod --profile audit-ui \
  -f docker-compose.prod.yml -f docker-compose.audit.yml up -d --build
```

---

## 3. Kiểm Tra Trạng Thái Sau Khi Deploy

```bash
# 1. Kiểm tra trạng thái containers
docker compose -f docker-compose.prod.yml ps

# 2. Kiểm tra Health Endpoint
curl -i http://localhost:3000/health/ready

# 3. Xem log API
docker compose -f docker-compose.prod.yml logs -f api
```

---

## 4. Dừng & Khởi Động Lại Hệ Thống

```bash
# Dừng stack production:
docker compose --env-file .env.prod -f docker-compose.prod.yml down

# Khởi động lại khi chỉ cập nhật config:
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d
```

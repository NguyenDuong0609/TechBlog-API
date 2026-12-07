# API Documentation - Tổng quan

Tài liệu tổng quan về API của dự án NestJS Base.

## Tổng quan

API RESTful được xây dựng với NestJS 12, sử dụng:

- **Authentication**: JWT Bearer tokens
- **Documentation**: Swagger/OpenAPI 3.0
- **Response Format**: JSON envelope chuẩn hóa
- **Validation**: class-validator + class-transformer
- **Error Handling**: Centralized exception filter

## Base URL

- **Development**: `http://localhost:3000`
- **Staging**: `https://staging.yourdomain.com`
- **Production**: `https://yourdomain.com`

## Authentication

### JWT Bearer Token

```http
Authorization: Bearer <access_token>
```

### Cookie-based Auth (tùy chọn)

```http
Cookie: access_token=<token>; refresh_token=<token>
x-csrf-token: <csrf_token>
```

## Response Format

### Success Response

```json
{
  "success": true,
  "message": "Operation successful",
  "data": { ... }
}
```

### Error Response

```json
{
  "success": false,
  "message": "Error message",
  "error": {
    "code": "ERROR_CODE",
    "details": { ... }
  }
}
```

### Paginated Response

```json
{
  "success": true,
  "data": [ ... ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 100,
    "totalPages": 10
  }
}
```

## HTTP Status Codes

| Code | Meaning | Usage |
|------|---------|-------|
| 200 | OK | Request thành công |
| 201 | Created | Resource tạo thành công |
| 204 | No Content | Delete thành công |
| 400 | Bad Request | Invalid input |
| 401 | Unauthorized | Authentication failed |
| 403 | Forbidden | Authorization failed |
| 404 | Not Found | Resource không tồn tại |
| 409 | Conflict | Resource conflict |
| 422 | Unprocessable Entity | Validation failed |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Internal Server Error | Server error |

## API Categories

> Bảng dưới liệt kê các nhóm chính. Danh sách đầy đủ mọi endpoint (170 operations, gồm posts, admin/*, notifications, series, chat, dashboard...) xem [Endpoint Index]() — generate từ OpenAPI spec.

### 1. Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/auth/sign-up` | Đăng ký người dùng mới |
| POST | `/api/v1/auth/sign-in` | Đăng nhập |
| POST | `/api/v1/auth/refresh` | Làm mới access token |
| POST | `/api/v1/auth/logout` | Đăng xuất |
| GET | `/api/v1/auth/csrf-token` | Lấy CSRF token |
| GET | `/api/v1/auth/google` | Bắt đầu Google OAuth |
| GET | `/api/v1/auth/google/callback` | Xử lý OAuth callback |
| POST | `/api/v1/auth/password-reset/request` | Yêu cầu reset password |
| POST | `/api/v1/auth/password-reset/confirm` | Xác nhận reset password |
| POST | `/api/v1/auth/email-verification/request` | Yêu cầu xác minh email |
| POST | `/api/v1/auth/email-verification/confirm` | Xác minh email |

**Chi tiết:** Xem [Authentication API](../03-CHUC-NANG/authentication.md)

### 2. Users

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/admin/users` | Danh sách users | Admin |
| POST | `/api/v1/admin/users` | Tạo user mới | Admin |
| GET | `/api/v1/users/me` | Profile hiện tại | User |
| GET | `/api/v1/users/:id` | Chi tiết user | Admin/Owner |
| PATCH | `/api/v1/users/:id` | Cập nhật user | Admin/Owner |
| DELETE | `/api/v1/admin/users/:id` | Xóa user | Admin |
| POST | `/api/v1/admin/users/student-cards` | Upload student card | Admin |

**Chi tiết:** Xem [User Management](../03-CHUC-NANG/user-management.md)

### 3. User Roles

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/admin/user-roles` | Danh sách roles | Admin |
| POST | `/api/v1/admin/user-roles` | Tạo role mới | Admin |
| GET | `/api/v1/admin/user-roles/:id` | Chi tiết role | Admin |
| PATCH | `/api/v1/admin/user-roles/:id` | Cập nhật role | Admin |
| DELETE | `/api/v1/admin/user-roles/:id` | Xóa role | Admin |

### 4. Topics (Feature Flag)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/topics` | Danh sách topics | Auth |
| POST | `/api/v1/admin/topics` | Tạo topic mới | Auth |
| GET | `/api/v1/topics/:id` | Chi tiết topic | Auth |
| PATCH | `/api/v1/admin/topics/:id` | Cập nhật topic | Auth |
| DELETE | `/api/v1/admin/topics/:id` | Xóa topic | Auth |

**Feature Flag:** `ENABLE_TOPICS`

### 5. Collections (Feature Flag)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/collections` | Danh sách collections | Auth |
| POST | `/api/v1/collections` | Tạo collection mới | Auth |
| GET | `/api/v1/collections/:id` | Chi tiết collection | Auth |
| PATCH | `/api/v1/collections/:id` | Cập nhật collection | Auth |
| DELETE | `/api/v1/collections/:id` | Xóa collection | Auth |

**Feature Flag:** `ENABLE_COLLECTIONS`

### 6. Flash Cards (Feature Flag)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/flash-cards` | Danh sách flash cards | Auth |
| POST | `/api/v1/flash-cards` | Tạo flash card mới | Auth |
| GET | `/api/v1/flash-cards/:id` | Chi tiết flash card | Auth |
| PATCH | `/api/v1/flash-cards/:id` | Cập nhật flash card | Auth |
| DELETE | `/api/v1/flash-cards/:id` | Xóa flash card | Auth |

**Feature Flag:** `ENABLE_FLASH_CARDS`

### 7. Flash Cards State (Feature Flag)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/flash-cards-state` | Danh sách cards | Auth |
| POST | `/api/v1/flash-cards-state` | Tạo draft mới | Auth |
| GET | `/api/v1/flash-cards-state/:id` | Chi tiết card | Auth |
| PATCH | `/api/v1/flash-cards-state/:id` | Cập nhật draft | Auth |
| POST | `/api/v1/flash-cards-state/:id/submit` | Gửi để review | Auth |
| POST | `/api/v1/flash-cards-state/:id/approve` | Phê duyệt | Auth |
| POST | `/api/v1/flash-cards-state/:id/reject` | Từ chối | Auth |
| POST | `/api/v1/flash-cards-state/:id/publish` | Xuất bản | Auth |
| GET | `/api/v1/flash-cards-state/:id/transitions` | Lịch sử chuyển state | Auth |
| GET | `/api/v1/flash-cards-state/:id/allowed-transitions` | State được phép | Auth |

**Feature Flag:** `ENABLE_FLASH_CARD_STATES`

### 8. Comments (Feature Flag)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/comments/posts/:postId` | Tạo comment gốc | Auth |
| POST | `/api/v1/comments/:commentId/replies` | Tạo reply | Auth |
| GET | `/api/v1/comments/posts/:postId/tree` | Lấy cây comment | Auth |
| GET | `/api/v1/comments/:id/ancestors` | Lấy ancestors | Auth |
| GET | `/api/v1/comments/:id/descendants` | Lấy descendants | Auth |
| PATCH | `/api/v1/comments/:id` | Cập nhật comment | Auth |
| DELETE | `/api/v1/comments/:id` | Xóa comment | Auth |

**Feature Flag:** `ENABLE_COMMENTS`

### 9. Check-in (Feature Flag)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/checkin` | Check-in hằng ngày | Auth |
| GET | `/api/v1/checkin/history` | Lịch sử check-in | Auth |
| GET | `/api/v1/checkin/stats` | Thống kê | Auth |
| GET | `/api/v1/checkin/status` | Trạng thái hôm nay | Auth |

**Feature Flag:** `ENABLE_CHECKIN`

### 10. Media

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/media/upload` | Upload file | Auth |
| GET | `/api/v1/media/:id` | Metadata file | Auth |
| GET | `/api/v1/media/:id/download` | Download URL | Auth |
| DELETE | `/api/v1/media/:id` | Xóa file | Auth |

**Cấu hình:** `ENABLE_S3=true`

### 11. Queue

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/admin/queues/:name/status` | Thống kê queue | Admin |
| GET | `/api/v1/admin/queues/:name/jobs/:jobId` | Chi tiết job | Admin |

### 12. Audit

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/admin/audit/events` | Lọc audit events | Admin |
| GET | `/api/v1/admin/audit/user/:userId` | Audit theo user | Admin |
| GET | `/api/v1/admin/audit/resource/:resourceType/:resourceId` | Audit theo resource | Admin |

### 13. Health & Metrics

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1` | Welcome message | Public |
| GET | `/health` | Liveness check | Public |
| GET | `/health/live` | Liveness check | Public |
| GET | `/health/ready` | Readiness check | Public |
| GET | `/metrics` | Prometheus metrics | Private |

**Feature Flag:** `ENABLE_METRICS`

## Rate Limiting

- Auth endpoints: 10 requests/minute
- Public endpoints: 100 requests/minute
- Authenticated endpoints: 1000 requests/minute

## Pagination

Query parameters phổ biến:

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `page` | number | 1 | Page number (một số endpoint) |
| `limit` | number | 10 | Items per page (max 100) |
| `offset` | number | 0 | Offset pagination (posts, lists) |
| `sort` | string | — | Sort enum **tùy endpoint** — vd posts: `newest\|oldest\|popular\|trending\|submittedAt_asc\|submittedAt_desc` |

> Lưu ý: không phải endpoint nào cũng hỗ trợ `page`/`sort`/`order` — kiểm tra DTO từng endpoint trong [api-reference](api-reference.md) hoặc Swagger UI.

## Filtering

Common filter parameters:

| Parameter | Type | Description |
|-----------|------|-------------|
| `search` | string | Search in text fields |
| `filter[field]` | any | Filter by specific field |

## Error Codes

| Code | HTTP | Description |
|------|------|-------------|
| `AUTH_FAILED` | 401 | Authentication failed |
| `TOKEN_EXPIRED` | 401 | Token expired |
| `FORBIDDEN` | 403 | Access denied |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 422 | Input validation failed |
| `CONFLICT` | 409 | Resource conflict |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Internal server error |

## Swagger UI

Khi `SWAGGER_ENABLED=true`:

- **Swagger UI**: `/api-docs` (cũng mount tại `/api`)
- **OpenAPI JSON**: `/api-docs-json`

**Authentication:** Basic Auth với `SWAGGER_USERNAME` và `SWAGGER_PASSWORD`

## Postman Collection

Sinh collection từ OpenAPI:

```bash
npm run postman:generate
```

Files được tạo:
- `postman_blog_technical_collection.json`
- `postman_blog_technical_environment.json`

**Chi tiết:** Xem [Swagger & Postman](

## Tài liệu liên quan

- [API Reference](api-reference.md)
- [Endpoint Index]() — index đầy đủ 170 operations generate từ OpenAPI (posts, admin/*, notifications, series, chat...)
- [Workflows](../03-CHUC-NANG/workflows.md) — luồng nghiệp vụ đầu-cuối
- [Response Contract](
- [Swagger & Postman](
- [Authentication](../03-CHUC-NANG/authentication.md)
# Swagger & Postman

Hướng dẫn sử dụng Swagger UI và Postman để test API.

## Swagger UI

### Bật Swagger

Trong `.env.dev`:

```env
SWAGGER_ENABLED=true
SWAGGER_USERNAME=admin
SWAGGER_PASSWORD=your_secure_swagger_password_min_16_chars
```

### Truy cập Swagger

- **URL**: `http://localhost:3000/api-docs`
- **Authentication**: Basic Auth
  - Username: `admin`
  - Password: (giá trị `SWAGGER_PASSWORD`)

### Sử dụng Swagger UI

1. **Mở Swagger UI**
   ```
   http://localhost:3000/api-docs
   ```

2. **Đăng nhập**
   - Click "Authorize" button
   - Nhập username/password
   - Click "Authorize"

3. **Test endpoint**
   - Chọn endpoint
   - Click "Try it out"
   - Nh nhập parameters/body
   - Click "Execute"
   - Xem response

### Swagger Decorators

Trong controller:

```typescript
@ApiTags('Users')
@Controller('users')
export class UsersController {
  @Get()
  @ApiOperation({ summary: 'Get all users' })
  @ApiResponse({ status: 200, description: 'Success' })
  async findAll() {
    return this.usersService.findAll();
  }
}
```

Trong DTO:

```typescript
export class CreateUserDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Password123!' })
  @IsString()
  @MinLength(8)
  password: string;
}
```

## Postman Collection

> [!IMPORTANT]
> Dự án có **2 bộ Postman files**:
> - `postman_blog_technical_collection.json` + `postman_blog_technical_environment.json` → **Dùng file này** (đầy đủ sample data, auto token capture, tất cả Phase 1–4)
> - File cũ `postman_blog_technical_collection.json` / `postman_blog_technical_environment.json` đã **bị xóa** (auto-generated từ Swagger, thiếu sample data)
>
> Xem hướng dẫn import chi tiết tại [POSTMAN_GUIDE.md](../../POSTMAN_GUIDE.md).

### Generate Collection

```bash
# Set environment variables
$env:OPENAPI_URL = "http://localhost:3000/api-docs-json"
$env:SWAGGER_USERNAME = "admin"
$env:SWAGGER_PASSWORD = "your_secure_swagger_password_min_16_chars"

# Generate collection
npm run postman:generate
```

Files được tạo:
- `postman_blog_technical_collection.json` - Collection với tất cả endpoints
- `postman_blog_technical_environment.json` - Environment variables

### Import vào Postman

1. **Mở Postman**
2. **Import collection**
   - Click "Import"
   - Chọn `postman_blog_technical_collection.json`
   - Click "Import"

3. **Import environment**
   - Click "Import"
   - Chọn `postman_blog_technical_environment.json`
   - Click "Import"

4. **Select environment**
   - Click environment dropdown (top-right)
   - Chọn "NestJS Base API - Local"

### Environment Variables

Collection sử dụng các biến:

| Variable | Giá trị mặc định | Mô tả |
|----------|----------------|--------|
| `base_url` | `http://localhost:3000` | API base URL |
| `frontend_origin` | `http://localhost:4200` | Frontend URL |
| `access_token` | (auto-set) | JWT access token |
| `refresh_token` | (auto-set) | JWT refresh token |
| `user_id` | (auto-set) | ID user hiện tại |
| `media_id` | (auto-set) | ID media file |
| `post_id` | (auto-set) | ID post/comment |

### Thứ tự thực hiện gợi ý

1. **Health Check**
   - `GET /health/live`
   - `GET /health/ready`

2. **Authentication**
   - `POST /api/v1/auth/sign-up`
   - `POST /api/v1/auth/sign-in`
   - Token tự động lưu vào environment

3. **User Operations**
   - `GET /api/v1/users/me`
   - `PATCH /api/v1/users/me`

4. **Domain Features** (nếu đã bật)
   - `POST /api/v1/topics`
   - `POST /api/v1/collections`
   - `POST /api/v1/flash-cards`
   - `POST /api/v1/checkin`

5. **Admin Operations** (với admin token)
   - `GET /api/v1/admin/users`
   - `POST /api/v1/admin/user-roles`
   - `GET /api/v1/admin/audit/events`

### Script tự động

Collection có script tự động:

**Sau sign-in/sign-up:**
```javascript
if (pm.response.code === 200 || pm.response.code === 201) {
    const response = pm.response.json();
    pm.environment.set('access_token', response.access_token);
    pm.environment.set('refresh_token', response.refresh_token);
    if (response.user) {
        pm.environment.set('user_id', response.user.id);
    }
}
```

**Sau tạo resource:**
```javascript
if (pm.response.code === 201) {
    const response = pm.response.json();
    if (response.data && response.data.id) {
        pm.environment.set('resource_id', response.data.id);
    }
}
```

### Authentication trong Postman

**Option 1: Bearer Token**

1. Mở request
2. Tab "Authorization"
3. Type: "Bearer Token"
4. Token: `{{access_token}}`

**Option 2: Header thủ công**

1. Tab "Headers"
2. Add header:
   - Key: `Authorization`
   - Value: `Bearer {{access_token}}`

### Test một endpoint cụ thể

Nếu cần test endpoint cụ thể với ID:

1. Update biến trong environment:
   ```
   user_id = <specific-uuid>
   ```

2. Hoặc dùng inline variable:
   ```
   {{user_id}} → <specific-uuid>
   ```

### Cookie-based Auth

Nếu dùng cookie auth:

1. **Lấy CSRF token**
   - `GET /api/v1/auth/csrf-token`
   - Cookie và token tự động lưu

2. **Gửi request**
   - Header `x-csrf-token`: `{{csrfToken}}`
   - Cookie được gửi tự động

### Troubleshooting

#### 401 Unauthorized

- Kiểm tra `access_token` trong environment
- Token có thể hết hạn → gọi `/api/v1/auth/refresh`
- Đảm bảo header `Authorization` đúng format

#### 403 Forbidden

- User không có quyền truy cập endpoint
- Check role của user
- Dùng admin token cho endpoints admin

#### 404 Not Found

- Endpoint bị tắt bởi feature flag
- Kiểm tra `.env.dev` các flag `ENABLE_*`
- Resource ID không tồn tại

#### Collection không import được

- Kiểm tra file JSON format
- Đảm bảo file không bị corrupted
- Thử import từng file riêng

#### Variables không set

- Kiểm tra test script trong response
- Đảm bảo response format đúng
- Xem console Postman cho lỗi

## Re-generate Collection

Khi thay đổi API:

1. Thay đổi code (controller, DTO, Swagger decorators)
2. Restart API
3. Re-generate collection:
   ```bash
   npm run postman:generate
   ```
4. Import lại vào Postman

## Best Practices

### Testing Workflow

1. **Smoke test** - Test các endpoint cơ bản
2. **Integration test** - Test luồng hoàn chỉnh
3. **Negative test** - Test lỗi và edge cases
4. **Performance test** - Test với nhiều request

### Collection Organization

- Group endpoints theo module
- Sử dụng folders để tổ chức
- Add description cho từng request
- Sử dụng saved examples

### Environment Management

- Tạo environment riêng cho mỗi môi trường
- Local, Staging, Production
- Không commit secrets
- Sử dụng Postman Vault cho secrets

## Automation

### Newman CLI

Test collection từ command line:

```bash
npm install -g newman

# Run collection
newman run postman_blog_technical_collection.json \
  -e postman_blog_technical_environment.json \
  --bail

# With reporters
newman run postman_blog_technical_collection.json \
  -e postman_blog_technical_environment.json \
  -r cli,json \
  --reporter-json-export results.json
```

### CI/CD Integration

Add vào pipeline:

```yaml
test:api:
  script:
    - npm install -g newman
    - newman run postman_blog_technical_collection.json -e postman_blog_technical_environment.json
```

## Tài liệu liên quan

- [API Reference](api-reference.md)
- [Response Contract](
- [Authentication](../03-CHUC-NANG/authentication.md)

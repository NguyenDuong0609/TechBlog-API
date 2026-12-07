# Chức năng hệ thống - Tổng quan

Tài liệu mô tả các chức năng chính của **TechBlog API** — blog kỹ thuật xây trên NestJS: bài viết có workflow duyệt, bình luận realtime, thông báo, series, chat 1-1.

## Tổng quan

Dự án gồm 3 nhóm module:

1. **Core Modules** (Bắt buộc) — auth, users, RBAC, media, queue
2. **Blog Modules** (Bắt buộc) — posts, categories, tags, comments, notifications, follows, reactions, series, chat, dashboard
3. **Feature Modules** (Tùy chọn) — domain mẫu có thể bật/tắt qua feature flag

## Core Modules

### 1. Authentication (Auth)

**Mô tả:** Xử lý xác thực và phân quyền người dùng

**Tính năng:**
- Đăng ký bằng email/password
- Đăng nhập với JWT
- Refresh token rotation
- Google OAuth2 (tùy chọn)
- Email verification (tùy chọn)
- Password reset (tùy chọn)

**Endpoints:**
- `POST /api/v1/auth/sign-up` - Đăng ký
- `POST /api/v1/auth/sign-in` - Đăng nhập
- `POST /api/v1/auth/refresh` - Làm mới token
- `POST /api/v1/auth/logout` - Đăng xuất
- `GET /api/v1/auth/google` - OAuth Google
- `GET /api/v1/auth/google/callback` - OAuth callback

**Chi tiết:** [Authentication](authentication.md)

### 2. User Management (Users)

**Mô tả:** Quản lý tài khoản và hồ sơ người dùng

**Tính năng:**
- CRUD người dùng
- Profile management
- Password update
- Avatar upload
- User search

**Endpoints:**
- `GET /api/v1/admin/users` - Danh sách (Admin)
- `POST /api/v1/admin/users` - Tạo user (Admin)
- `GET /api/v1/users/me` - Profile hiện tại
- `GET /api/v1/users/:id` - Chi tiết user
- `PATCH /api/v1/users/:id` - Cập nhật user
- `DELETE /api/v1/admin/users/:id` - Xóa user (Admin)

**Chi tiết:** [User Management](user-management.md)

### 3. Role-Based Access Control (User Roles)

**Mô tả:** Phân quyền theo vai trò (RBAC)

**Tính năng:**
- Định nghĩa roles
- Gán role cho user
- Decorator @Roles
- Guard kiểm tra quyền

**Roles mặc định:**
- `Admin` - Toàn quyền (moderation, quản lý users/settings)
- `Author` - Tạo/sửa bài viết, series, chat với reader
- `User` - Reader: comment, react, follow, chat
- `TeamLeader` - Quyền mở rộng (ít dùng trong blog)

**Endpoints:**
- `GET /api/v1/admin/user-roles` - Danh sách roles
- `POST /api/v1/admin/user-roles` - Tạo role
- `GET /api/v1/admin/user-roles/:id` - Chi tiết role
- `PATCH /api/v1/admin/user-roles/:id` - Cập nhật role
- `DELETE /api/v1/admin/user-roles/:id` - Xóa role

## Blog Modules

### Posts

Bài viết blog với workflow duyệt: Author tạo DRAFT → submit PENDING → Admin approve/publish/reject/schedule. Hỗ trợ TipTap content, tags theo tên, revisions, preview token, sitemap, view count dedup (Redis 30 phút).

**Endpoints chính:** `GET/POST /api/v1/posts`, `GET/PATCH/DELETE /api/v1/posts/:idOrSlug`, `POST /api/v1/posts/:id/submit`, `GET /api/v1/posts/my`, moderation qua `/api/v1/admin/posts/:id/{publish,approve,reject,schedule,cancel-schedule,pending-count}`.

**Chi tiết:** [api-reference §14–15](../04-API/api-reference.md) · [workflows §2](workflows.md)

### Categories & Tags

Phân loại bài viết. Categories có follow/subscribe (reader nhận noti bài mới trong category); Tags gắn tự do theo tên khi tạo post.

**Endpoints:** public `GET /api/v1/categories`, `GET /api/v1/tags`; admin CRUD `/api/v1/admin/categories`, `/api/v1/admin/tags`; follows `/api/v1/categories/:id/follow|subscribe`.

### Comments

Bình luận phân cấp (Closure Table) + **post-moderation**: comment live ngay, admin giám sát qua noti `SYSTEM` + hide/unhide realtime. Fan-out noti `NEW_COMMENT`/`REPLY`/`MENTION`; socket events `new_comment`, `comment_updated`, `comment_deleted`, `comment_hidden/unhidden`.

**Endpoints:** `POST /api/v1/comments/posts/:postId`, `GET .../tree`, replies/ancestors/descendants; admin `PATCH /api/v1/admin/comments/:id/{hide,unhide}`.

**Chi tiết:** [api-reference §8](../04-API/api-reference.md) · [workflows §3](workflows.md)

### Notifications

Hộp thư in-app: 10 loại (`NEW_POST_FROM_FOLLOWING`, `NEW_POST_IN_CATEGORY`, `NEW_COMMENT`, `REPLY`, `MENTION`, `POST_PENDING`, `POST_APPROVED`, `POST_REJECTED`, `NEW_MESSAGE`, `SYSTEM`). Preferences per-type (in-app/email), unsubscribe link, realtime `new_notification` theo room `user:{id}`.

**Endpoints:** `GET /api/v1/notifications`, `PATCH .../read-all`, `GET/PUT .../preferences`, `GET/POST .../unsubscribe`.

**Chi tiết:** [api-reference §17](../04-API/api-reference.md) · [workflows §4](workflows.md) · [realtime.md](realtime.md)

### Follows & Reactions

- **Follows:** user↔user và user↔category — điều khiển noti `NEW_POST_FROM_FOLLOWING` / `NEW_POST_IN_CATEGORY`.
- **Reactions:** like/upvote trên post — `GET/POST/DELETE /api/v1/posts/:id/reactions`, public count.

### Series

Nhóm bài thành series có thứ tự — reader xem prev/next. Xem [api-reference §19](../04-API/api-reference.md).

### Chat (1-on-1)

Chat trực tiếp user↔user: REST fallback + Socket.io `new_message` tới room `conversation:{id}`, noti `NEW_MESSAGE` cho người nhận. Xem [api-reference §20](../04-API/api-reference.md).

### Dashboard

Thống kê cho Admin (global) và Author (của mình): post counts theo status, tổng views/comments/reactions, top posts. Cache 30s. Xem [api-reference §21](../04-API/api-reference.md).

## Feature Modules

### 4. Media Upload

**Mô tả:** Tải lên và quản lý file media

**Tính năng:**
- Upload file multipart
- Validation file type/size
- Tích hợp AWS S3
- Presigned download URL
- Metadata tracking

**Endpoints:**
- `POST /api/v1/media/upload` - Upload file
- `GET /api/v1/media/:id` - Metadata
- `GET /api/v1/media/:id/download` - Download URL
- `DELETE /api/v1/media/:id` - Xóa file

**Feature Flag:** `ENABLE_S3`

**Chi tiết:** [File Upload](file-upload.md)

### 5. Background Jobs (Queue)

**Mô tả:** Xử lý tác vụ nền với BullMQ

**Tính năng:**
- Email queue
- Image processing queue
- Notification queue
- Job monitoring
- Retry with backoff

**Endpoints:**
- `GET /api/v1/admin/queues/:name/status` - Thống kê queue
- `GET /api/v1/admin/queues/:name/jobs/:jobId` - Chi tiết job

**Chi tiết:** [Background Jobs](background-jobs.md)

### 6. Comments

**Mô tả:** Hệ thống bình luận phân cấp

**Tính năng:**
- Cây comment (Closure Table)
- Reply unlimited depth
- Ancestor/descendant queries
- Ownership checks

**Endpoints:**
- `POST /api/v1/comments/posts/:postId` - Tạo comment gốc
- `POST /api/v1/comments/:commentId/replies` - Tạo reply
- `GET /api/v1/comments/posts/:postId/tree` - Lấy cây comment
- `GET /api/v1/comments/:id/ancestors` - Lấy ancestors
- `GET /api/v1/comments/:id/descendants` - Lấy descendants
- `PATCH /api/v1/comments/:id` - Cập nhật
- `DELETE /api/v1/comments/:id` - Xóa

**Feature Flag:** `ENABLE_COMMENTS`

### 7. Check-in

**Mô tả:** Theo dõi điểm danh hằng ngày

**Tính năng:**
- Daily check-in
- Streak tracking
- Reward system
- Statistics

**Endpoints:**
- `POST /api/v1/checkin` - Check-in
- `GET /api/v1/checkin/history` - Lịch sử
- `GET /api/v1/checkin/stats` - Thống kê
- `GET /api/v1/checkin/status` - Trạng thái hôm nay

**Feature Flag:** `ENABLE_CHECKIN`

### 8. Flash Cards

**Mô tả:** Quản lý flash card học tập

**Tính năng:**
- CRUD flash cards
- Gắn topic
- Collection support
- Search/filter

**Endpoints:**
- `GET /api/v1/flash-cards` - Danh sách
- `POST /api/v1/flash-cards` - Tạo mới
- `GET /api/v1/flash-cards/:id` - Chi tiết
- `PATCH /api/v1/flash-cards/:id` - Cập nhật
- `DELETE /api/v1/flash-cards/:id` - Xóa

**Feature Flag:** `ENABLE_FLASH_CARDS`

### 9. Flash Cards State

**Mô tả:** Workflow phê duyệt flash card (State Machine)

**Tính năng:**
- 5 trạng thái: DRAFT → IN_REVIEW → APPROVED_ONE → APPROVED_TWO → PUBLISHED
- State transitions validation
- Role-based transitions
- History tracking

**Endpoints:**
- `GET /api/v1/flash-cards-state` - Danh sách
- `POST /api/v1/flash-cards-state` - Tạo draft
- `POST /api/v1/flash-cards-state/:id/submit` - Gửi review
- `POST /api/v1/flash-cards-state/:id/approve` - Phê duyệt
- `POST /api/v1/flash-cards-state/:id/reject` - Từ chối
- `POST /api/v1/flash-cards-state/:id/publish` - Xuất bản
- `GET /api/v1/flash-cards-state/:id/transitions` - Lịch sử
- `GET /api/v1/flash-cards-state/:id/allowed-transitions` - State được phép

**Feature Flag:** `ENABLE_FLASH_CARD_STATES`

### 10. Collections

**Mô tả:** Quản lý bộ sưu tập flash cards

**Tính năng:**
- Tạo collection
- Thêm card vào collection
- Phân trang
- Filter/Search

**Endpoints:**
- `GET /api/v1/collections` - Danh sách
- `POST /api/v1/collections` - Tạo mới
- `GET /api/v1/collections/:id` - Chi tiết
- `PATCH /api/v1/collections/:id` - Cập nhật
- `DELETE /api/v1/collections/:id` - Xóa

**Feature Flag:** `ENABLE_COLLECTIONS`

### 11. Topics

**Mô tả:** Phân loại theo chủ đề

**Tính năng:**
- CRUD topics
- Gán flash cards vào topic
- Hierarchical (tương lai)

**Endpoints:**
- `GET /api/v1/topics` - Danh sách
- `POST /api/v1/topics` - Tạo mới
- `GET /api/v1/topics/:id` - Chi tiết
- `PATCH /api/v1/topics/:id` - Cập nhật
- `DELETE /api/v1/topics/:id` - Xóa

**Feature Flag:** `ENABLE_TOPICS`

## Feature Flags

Điều khiển các module tùy chọn qua biến môi trường:

```env
# Domain modules
ENABLE_FLASH_CARDS=false
ENABLE_COLLECTIONS=false
ENABLE_TOPICS=false
ENABLE_CHECKIN=false
ENABLE_COMMENTS=false
ENABLE_FLASH_CARD_STATES=false
ENABLE_STUDENT_CARD_UPLOADS=false

# Integrations
ENABLE_S3=false
ENABLE_GOOGLE_OAUTH=false
ENABLE_ACCOUNT_EMAIL_FLOWS=false
REQUIRE_VERIFIED_EMAIL=false

# Observability
ENABLE_METRICS=false
```

**Lưu ý:**
- Feature flag chỉ ẩn route, không xóa module/schema
- Để loại bỏ hoàn toàn, cần xóa module code và migration

## Audit & Observability

### Audit Logging

**Mô tả:** Ghi log các sự kiện quan trọng

**Events được ghi:**
- Authentication (login, logout, failed attempts)
- User lifecycle (create, update, delete)
- Role changes
- Check-in
- Admin actions

**Endpoints:**
- `GET /api/v1/admin/audit/events` - Lọc events (Admin)
- `GET /api/v1/admin/audit/user/:userId` - Events theo user
- `GET /api/v1/admin/audit/resource/:type/:id` - Events theo resource

### Health Checks

**Endpoints:**
- `GET /health/live` - Process liveness
- `GET /health/ready` - Dependency readiness (PostgreSQL, Redis)

### Metrics

**Endpoint:** `GET /metrics` (Prometheus format)

**Metrics được thu thập:**
- HTTP request counts
- Request duration
- Queue sizes
- Cache hit/miss

**Feature Flag:** `ENABLE_METRICS`

## Bảng tổng quan module

| Module | Bắt buộc | Database | Feature Flag | Trạng thái |
|--------|----------|----------|--------------|------------|
| auth | ✅ | ✅ | - | Core |
| users | ✅ | ✅ | - | Core |
| user-roles | ✅ | ✅ | - | Core |
| posts | ✅ | ✅ | - | Blog |
| categories | ✅ | ✅ | - | Blog |
| tags | ✅ | ✅ | - | Blog |
| comments | ✅ | ✅ | ENABLE_COMMENTS | Blog |
| notifications | ✅ | ✅ | - | Blog |
| follows | ✅ | ✅ | - | Blog |
| reactions | ✅ | ✅ | - | Blog |
| series | ✅ | ✅ | - | Blog |
| chat | ✅ | ✅ | - | Blog |
| dashboard | ✅ | ✅ | - | Blog |
| media | ❌ | ✅ | ENABLE_S3 | Optional |
| queue | ❌ | Redis | - | Optional |
| comments | ❌ | ✅ | ENABLE_COMMENTS | Domain mẫu |
| checkin | ❌ | ✅ | ENABLE_CHECKIN | Domain mẫu |
| flash-cards | ❌ | ✅ | ENABLE_FLASH_CARDS | Domain mẫu |
| flash-cards-state | ❌ | ✅ | ENABLE_FLASH_CARD_STATES | Domain mẫu |
| collections | ❌ | ✅ | ENABLE_COLLECTIONS | Domain mẫu |
| topics | ❌ | ✅ | ENABLE_TOPICS | Domain mẫu |

## Tài liệu liên quan

- [Authentication](authentication.md)
- [User Management](user-management.md)
- [File Upload](file-upload.md)
- [Background Jobs](background-jobs.md)
- [Realtime — Socket.io](realtime.md) — rooms, events, luồng realtime, test bằng Postman & UI
- [Domain Modules](domain-modules.md)
- [Workflows](workflows.md) — luồng hoạt động đầu-cuối (auth, post lifecycle, comment fan-out, realtime, cache)
- [Configuration](../05-CAU-HINH/feature-flags.md)

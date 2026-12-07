# Hướng Dẫn Sử Dụng Postman Collection – NestJS Blog Technical Platform

Tài liệu này hướng dẫn cách import và thực hiện test toàn bộ các chức năng (Phase 1 đến Phase 4) của hệ thống **NestJS Blog Technical Platform** bằng Postman.

---

## 1. Hướng Dẫn Import Vào Postman

Trong thư mục gốc của project đã có sẵn 2 file:
1. **`postman_blog_technical_collection.json`**: Chứa toàn bộ các request APIs kèm request body mẫu, headers và test script tự động bắt token/ID.
2. **`postman_blog_technical_environment.json`**: Chứa các biến môi trường cấu hình sẵn (`baseUrl`, `accessToken`, `adminToken`, v.v.).

### Các bước thực hiện:
1. Mở ứng dụng **Postman**.
2. Nhấn nút **Import** ở góc trên bên trái.
3. Kéo thả hoặc chọn 2 file:
   - `postman_blog_technical_collection.json`
   - `postman_blog_technical_environment.json`
4. Ở góc trên bên phải của Postman, chọn Environment là: **`NestJS Blog Technical - Local`**.
5. Đảm bảo biến `baseUrl` trỏ tới `http://localhost:3000` (hoặc cổng mà backend đang chạy).

> [!TIP]
> **Cơ Chế Auto Token & Variable Capture**: 
> Khi bạn chạy request **"Sign In (Admin)"** hoặc **"Sign In (Author)"**, Postman Test Scripts sẽ **tự động lưu `adminToken` và `accessToken` vào Environment**. 
> Tương tự, khi tạo Category, Tag, Post, Comment, Conversation, các ID sinh ra (`createdPostId`, `createdCategoryId`...) sẽ tự động gán vào biến môi trường cho các request tiếp theo dùng lại.

---

## 2. Chuẩn Bị Dữ Liệu: Khởi Tạo Database & Tài Khoản Admin/Author

> [!NOTE]
> **Tự động hóa hoàn toàn khi dùng Docker**:
> Khi bạn khởi động hệ thống bằng `docker compose up` (hoặc `npm run docker:dev` / `start-docker.bat`), service `migrate` sẽ **tự động chạy toàn bộ 13 migrations và seed sẵn tài khoản Admin & Author**. Bạn có thể test ngay mà không cần làm gì thêm!

Nếu bạn chạy backend trên host hoặc muốn khởi tạo/reset lại database thủ công, chỉ cần **1 lệnh duy nhất**:

### 🔹 Cách 1: Khởi tạo nhanh bằng 1 lệnh npm (Khuyến nghị)
- **Nếu đang chạy Docker**:
  ```powershell
  npm run docker:db:setup
  ```
- **Nếu đang chạy Backend trên Host**:
  ```powershell
  npm run db:setup
  ```

Lệnh trên sẽ tự động:
1. Chạy toàn bộ 13 migrations.
2. Tạo các vai trò: `Admin`, `Author`, `User`.
3. Tạo sẵn 2 tài khoản:
   - **Admin**: `admin@example.com` / `ExamplePass123!`
   - **Author**: `author_test@example.com` / `Password123!`

---

### 🔹 Cách 2: Sử dụng Script Bootstrap Admin
```powershell
# Trên Docker:
docker compose --env-file ./.env.dev -f docker-compose.dev.yml exec -e BOOTSTRAP_ADMIN_EMAIL="admin@example.com" -e BOOTSTRAP_ADMIN_PASSWORD="ExamplePass123!" -e BOOTSTRAP_ADMIN_FIRST_NAME="System" -e BOOTSTRAP_ADMIN_LAST_NAME="Admin" api npm run bootstrap:admin:dev

# Trên Host:
$env:BOOTSTRAP_ADMIN_EMAIL="admin@example.com"; $env:BOOTSTRAP_ADMIN_PASSWORD="ExamplePass123!"; $env:BOOTSTRAP_ADMIN_FIRST_NAME="System"; $env:BOOTSTRAP_ADMIN_LAST_NAME="Admin"; npm run bootstrap:admin:dev
```

### 🔹 Cách 3: Đăng ký Sign-Up qua Postman rồi gán quyền Admin qua SQL
1. Chạy request **`POST /api/v1/auth/sign-up`** trên Postman với thông tin tài khoản bạn muốn làm Admin:
   ```json
   {
     "first_name": "System",
     "last_name": "Admin",
     "email": "admin@example.com",
     "password": "ExamplePass123!"
   }
   ```
2. Mở PostgreSQL (Terminal, DBeaver hoặc pgAdmin) và chạy lệnh SQL thăng hạng tài khoản thành `Admin`:
   ```sql
   UPDATE users 
   SET role_id = (SELECT id FROM user_roles WHERE name = 'Admin'),
       "isActive" = true,
       "isEmailVerified" = true
   WHERE email = 'admin@example.com';
   ```

### 🔹 Cách 4: Thêm trực tiếp bằng câu lệnh SQL vào Database (DBeaver / pgAdmin / psql)
Chạy trực tiếp đoạn script SQL sau vào database để tạo ngay tài khoản `admin@example.com` với mật khẩu đã mã hóa sẵn là `ExamplePass123!`:
```sql
-- 1. Đảm bảo role Admin đã tồn tại trong bảng user_roles
INSERT INTO user_roles (id, name, _description)
VALUES (gen_random_uuid(), 'Admin', 'System Administrator')
ON CONFLICT (name) DO NOTHING;

-- 2. Thêm hoặc cập nhật tài khoản Admin (Password đã hash bcrypt là ExamplePass123!)
INSERT INTO users (
    id, 
    first_name, 
    last_name, 
    email, 
    username, 
    password, 
    "isEmailVerified", 
    "isActive", 
    role_id
)
VALUES (
    gen_random_uuid(),
    'System',
    'Admin',
    'admin@example.com',
    'admin_root',
    '$2a$12$aSUo6j1u8M7qCKa/uLxBTOLklcFFQArsqZzPiFrkOB/y1sftaEQni',
    true,
    true,
    (SELECT id FROM user_roles WHERE name = 'Admin')
)
ON CONFLICT (email) DO UPDATE SET 
    role_id = EXCLUDED.role_id,
    "isActive" = true,
    "isEmailVerified" = true;
```

---

## 3. Thứ Tự Test Khuyến Nghị theo 3 Luồng (Public / Client / Author / Admin)

Collection được nhóm theo audience — mỗi folder Postman tương ứng một vai trò:

| Folder Postman | Vai trò | Token cần |
|---|---|---|
| `Public` | Khách truy cập, không cần đăng nhập | Không |
| `Client (User)` | User đã đăng nhập | `access_token` |
| `Author` | Tác giả nội dung | `access_token` (role Author) |
| `Admin` | Quản trị viên | `admin_access_token` |
| `Auth & Account` | Đăng nhập / đăng ký / 2FA / OAuth | — |
| `Features` / `System` | Module feature-flag, health/metrics | Tuỳ endpoint |

> **Mẹo**: chạy `Auth & Account → Sign In & Sign Up → sign-in` trước — script tự lưu `access_token`/`refresh_token`. Đăng nhập bằng **admin_email** sẽ tự set thêm `admin_access_token` cho các request Admin.

### 3.1. Luồng CLIENT (User thường) — test độc lập

```mermaid
flowchart LR
    A["1. Auth: sign-up → sign-in"] --> B["2. Public: đọc feed, bài viết, comments"]
    B --> C["3. Social: react, follow author/category, comment"]
    C --> D["4. Notifications: inbox, read, preferences"]
    D --> E["5. Chat 1-1 + Media upload"]
```

| Bước | Folder Postman | Request gợi ý |
|---|---|---|
| 1 | `Auth & Account > Sign In & Sign Up` | `POST /auth/sign-up` → `POST /auth/sign-in` |
| 2 | `Public > Blog > Posts > Feed` | `GET /posts` → lấy `slug` từ response |
| 3 | `Public > Blog > Posts > By Slug / ID` | `GET /posts/{slug}` → `GET /posts/{slug}/related` |
| 4 | `Public > Blog > Comments > Read` | `GET /comments/posts/{postId}/tree` |
| 5 | `Public > Blog > Categories & Tags` | `GET /categories`, `GET /tags/popular` |
| 6 | `Client (User) > Social > Reactions` | `POST /posts/{id}/reactions` → `GET .../reactions/me` |
| 7 | `Client (User) > Social > Follows & Subscriptions` | `POST /users/{id}/follow`, `POST /categories/{id}/subscribe` |
| 8 | `Client (User) > Social > Comments` | `POST /comments/posts/{postId}` → `POST .../replies` |
| 9 | `Client (User) > Notifications` | `GET /notifications/unread-count` → `PATCH /{id}/read` → `PATCH /preferences` |
| 10 | `Client (User) > Chat > Conversations` | `POST /chat/conversations` → `POST .../messages` |
| 11 | `Client (User) > Media` | `POST /media/upload` (cần `s3_enabled` + `enable_file_uploads=true`) |

### 3.2. Luồng AUTHOR — test độc lập

```mermaid
flowchart LR
    A["1. Auth: sign-in (tài khoản Author)"] --> B["2. Taxonomy: tạo tag"]
    B --> C["3. Posts: draft → preview → submit"]
    C --> D["4. Series: tạo, add posts, reorder"]
    D --> E["5. Dashboard: stats, top posts"]
```

| Bước | Folder Postman | Request gợi ý |
|---|---|---|
| 1 | `Auth & Account > Sign In & Sign Up` | `POST /auth/sign-in` (author_test@example.com) |
| 2 | `Author > Taxonomy > Tags` | `POST /tags` tạo tag mới (role Author/Admin). **Lưu ý**: categories do Admin tạo trước (`Admin > Categories`) — bài viết cần `categoryId` có sẵn |
| 3 | `Author > Posts > Create & Edit` | `POST /posts` (TipTap `content` + `tagNames`) → `PATCH /posts/{id}` |
| 4 | `Author > Posts > Preview` | `POST /posts/{id}/preview-token` → `GET /posts/{id}/preview` |
| 5 | `Author > Posts > Revisions` | `GET /posts/{id}/revisions` → `POST .../restore` |
| 6 | `Author > Posts > Workflow` | `POST /posts/{id}/submit` → chờ admin duyệt |
| 7 | `Author > Posts > My Posts` | `GET /posts/my`, `GET /posts/my/{id}` |
| 8 | `Author > Series > Manage` | `POST /series` → `POST /series/{id}/posts` → `PATCH .../reorder` |
| 9 | `Author > Series > My Series` | `GET /series/my` |
| 10 | `Author > Dashboard` | `GET /dashboard/stats`, `GET /dashboard/top-posts` |

### 3.3. Luồng ADMIN — test độc lập

```mermaid
flowchart LR
    A["1. Auth: sign-in admin"] --> B["2. Users: list, role, status"]
    B --> C["3. Taxonomy: categories/tags/topics CRUD"]
    C --> D["4. Posts: pending-count → approve/reject/schedule"]
    D --> E["5. Comments hide/unhide"]
    E --> F["6. Settings, Audit, Queues, Content Sources, Permissions"]
```

| Bước | Folder Postman | Request gợi ý |
|---|---|---|
| 1 | `Auth & Account > Sign In & Sign Up` | `POST /auth/sign-in` bằng `admin_email` → auto set `admin_access_token` |
| 2 | `Admin > Users` | `GET /admin/users` → `PATCH /{id}/role` → `PATCH /{id}/status` |
| 3 | `Admin > Categories / Tags / Topics` | CRUD đầy đủ (POST/PATCH/DELETE) |
| 4 | `Admin > Posts` | `GET /admin/posts` → `GET /pending-count` → `approve` / `reject` (cần `reason`) / `schedule` (cần `scheduledAt`) / `publish` / `cancel-schedule` |
| 5 | `Admin > Comments` | `POST /admin/comments/{id}/hide` → `unhide` |
| 6 | `Admin > Settings` | `PUT /admin/settings/{key}` |
| 7 | `Admin > Audit Logs` | `GET /admin/audit/events` (filter `eventType`, `userId`...) |
| 8 | `Admin > Queues` | `GET /admin/queues/{name}/status` — hoặc mở Bull Board `/queues-ui` |
| 9 | `Admin > Content Sources` | CRUD sources + `viblo/search`, `import`, `create-draft` |
| 10 | `Admin > Permissions / User Roles / Manifest` | RBAC configuration |

### 3.4. Luồng E2E xuyên vai trò (khuyến nghị chạy sau cùng)

```mermaid
flowchart TD
    A["CLIENT: sign-up + follow author/category"] --> B["AUTHOR: tạo post → submit"]
    B --> C["ADMIN: approve/publish bài viết"]
    C --> D["CLIENT: nhận NEW_POST notification + thấy bài trên Public feed"]
    D --> E["CLIENT: comment → AUTHOR/Admin nhận NEW_COMMENT"]
    E --> F["AUTHOR: dashboard stats tăng"]
```

**Các sự kiện realtime/notification cần quan sát** (WebSocket tab hoặc `Client > Notifications`):
- Publish bài → followers nhận `NEW_POST_FROM_FOLLOWING`, subscribers nhận `NEW_POST_IN_CATEGORY` (fan-out qua `notification-queue`)
- Comment mới → `NEW_COMMENT` / `MENTION` cho author + admins
- Chat message → `new_message` trong room `conversation:{id}` (client phải `join_conversation` trước)

---

## 4. Danh Sách Chi Tiết Toàn Bộ API, Request Data & Sample Response

### 📁 1. Authentication (`/api/v1/auth`)

#### `POST /api/v1/auth/sign-in` (Đăng nhập Author hoặc Admin)
- **Auth**: Public
- **Request Body**:
```json
{
  "email": "author_test@example.com",
  "password": "Password123!"
}
```
- **Response (200 OK)**:
```json
{
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "email": "author_test@example.com",
      "username": "author_test",
      "role": { "name": "Author" }
    }
  },
  "message": "Login successful",
  "timestamp": "2026-11-14T13:30:00.000Z"
}
```

---

### 📁 2. Quản Trị Users (`/api/v1/users` + `/api/v1/admin/users`)

#### `GET /api/v1/admin/users` (Admin - Danh sách Users kèm lọc)
- **Auth**: Bearer `adminToken`
- **Query Params**:
  - `role`: `User` | `Author` | `Admin`
  - `isActive`: `true` | `false`
  - `page`: `1`
  - `limit`: `10`
- **Response (200 OK)**:
```json
{
  "data": {
    "items": [
      {
        "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        "email": "author_test@example.com",
        "username": "author_test",
        "isActive": true,
        "role": { "name": "Author" }
      }
    ],
    "total": 1
  }
}
```

#### `PATCH /api/v1/admin/users/:id/role` (Admin - Thay đổi vai trò người dùng)
- **Auth**: Bearer `adminToken`
- **Request Body**:
```json
{
  "role": "Author"
}
```
- **Response (200 OK)**: User entity với `role.name` mới.

#### `PATCH /api/v1/admin/users/:id/status` (Admin - Khóa / Mở khóa tài khoản)
- **Auth**: Bearer `adminToken`
- **Request Body**:
```json
{
  "isActive": false
}
```
- **Response (200 OK)**: User entity với `isActive: false` (người dùng bị khóa sẽ không thể đăng nhập hoặc kết nối socket).

---

### 📁 3. Categories (`/api/v1/categories`)

#### `POST /api/v1/admin/categories` (Admin tạo chuyên mục)
- **Auth**: Bearer `adminToken`
- **Request Body**:
```json
{
  "name": "Backend Engineering",
  "description": "Architecture, microservices, databases and high performance systems.",
  "icon": "server"
}
```
- **Response (201 Created)**:
```json
{
  "data": {
    "id": "c1d2e3f4-1234-5678-9abc-def012345678",
    "name": "Backend Engineering",
    "slug": "backend-engineering",
    "description": "Architecture, microservices, databases and high performance systems.",
    "postCount": 0
  }
}
```

#### `GET /api/v1/categories` (Lấy danh sách chuyên mục)
- **Auth**: Public
- **Response (200 OK)**: Danh sách categories có cache Redis tự động.

---

### 📁 4. Tags (`/api/v1/tags`)

#### `POST /api/v1/tags` (Tạo thẻ tag mới)
- **Auth**: Bearer `accessToken`
- **Request Body**:
```json
{
  "name": "NestJS"
}
```
- **Response (201 Created)**: Tag entity với slug tự sinh `nestjs`.

#### `GET /api/v1/tags/popular` (Lấy top tags thịnh hành)
- **Auth**: Public
- **Query Params**: `limit=10`

---

### 📁 5. Posts (`/api/v1/posts`)

#### `POST /api/v1/posts` (Tạo bài viết DRAFT)
- **Auth**: Bearer `accessToken` (Author/Admin)
- **Rate Limit**: Tối đa 5 requests / giờ
- **Request Body**:
```json
{
  "title": "Building Scalable Realtime APIs with NestJS and Redis",
  "excerpt": "A comprehensive technical guide to scaling WebSockets with Redis Adapter and BullMQ.",
  "content": "# Introduction\n\nIn this article, we explore horizontally scaling Socket.IO inside NestJS applications...",
  "level": "advanced",
  "categoryId": "{{createdCategoryId}}",
  "tagNames": ["NestJS", "Redis", "WebSockets"],
  "metaTitle": "Building Scalable Realtime APIs with NestJS",
  "metaDescription": "Learn how to scale NestJS WebSockets across multiple nodes with Redis."
}
```
- **Response (201 Created)**: Post entity với trạng thái `DRAFT`, tính toán `readingTime` tự động.

#### `POST /api/v1/posts/:id/submit` (Author gửi bài chờ duyệt)
- **Auth**: Bearer `accessToken`
- **Response (200 OK)**: Post chuyển trạng thái từ `DRAFT` sang `PENDING`.

#### `POST /api/v1/admin/posts/:id/approve` (Admin duyệt bài viết)
- **Auth**: Bearer `adminToken`
- **Response (200 OK)**: Post chuyển sang `PUBLISHED`, gửi thông báo realtime + job email cho author và người theo dõi.

#### `POST /api/v1/admin/posts/:id/reject` (Admin từ chối bài viết)
- **Auth**: Bearer `adminToken`
- **Request Body**:
```json
{
  "reason": "Please format code snippets with syntax highlighting and elaborate on Redis cluster failover."
}
```
- **Response (200 OK)**: Post về `DRAFT` kèm `rejectReason`.

#### `GET /api/v1/posts/search` (Tìm kiếm toàn văn Full-text Search)
- **Auth**: Public
- **Query Params**:
  - `q`: `NestJS Realtime`
  - `page`: `1`
  - `limit`: `10`
- **Response (200 OK)**:
```json
{
  "data": {
    "items": [
      {
        "id": "p1-uuid",
        "title": "Building Scalable Realtime APIs with NestJS and Redis",
        "slug": "building-scalable-realtime-apis-with-nestjs-and-redis",
        "readingTime": 3,
        "viewCount": 15,
        "reactionCount": 4
      }
    ],
    "count": 1
  }
}
```

#### `GET /api/v1/posts/sitemap.xml` (SEO Sitemap)
- **Auth**: Public
- **Response (200 OK)**: XML sitemap hợp lệ theo chuẩn `sitemaps.org`.

---

### 📁 6. Comments (`/api/v1/comments`)

#### `POST /api/v1/comments/posts/:postId` (Bình luận gốc trên bài viết)
- **Auth**: Bearer `accessToken`
- **Rate Limit**: 10 requests / phút
- **Request Body**:
```json
{
  "content": "Excellent guide! Could you explain how to configure Redis TLS certificates?"
}
```
- **Response (201 Created)**: Comment cấp 0 (`depth: 0`).

#### `POST /api/v1/comments/:commentId/replies` (Trả lời bình luận con)
- **Auth**: Bearer `accessToken`
- **Request Body**:
```json
{
  "postId": "{{createdPostId}}",
  "content": "For TLS, you can pass ca, cert, and key buffers in the redis createClient options!"
}
```
- **Response (201 Created)**: Comment cấp 1 (`depth: 1`), liên kết quan hệ trong bảng `comment_closures`.

#### `GET /api/v1/comments/posts/:postId/tree` (Lấy cây bình luận phân cấp)
- **Auth**: Bearer `accessToken`
- **Response (200 OK)**: Danh sách comment cha kèm mảng `replies` đệ quy.

---

### 📁 7. Reactions & Follows

#### `POST /api/v1/posts/:id/reactions` (Thả Like / Reaction)
- **Auth**: Bearer `accessToken`
- **Request Body**:
```json
{
  "type": "like"
}
```
- **Response (200 OK)**: Tự động cộng/trừ số lượng `reactionCount` của bài viết theo cơ chế toggle.

#### `POST /api/v1/users/:id/follow` (Theo dõi tác giả)
- **Auth**: Bearer `accessToken`
- **Response (200 OK)**: `{ "success": true, "message": "Followed author successfully" }`

#### `POST /api/v1/categories/:id/subscribe` (Đăng ký theo dõi chuyên mục)
- **Auth**: Bearer `accessToken`
- **Response (200 OK)**: `{ "success": true, "message": "Subscribed to category successfully" }`

---

### 📁 8. Chat Realtime (`/api/v1/chat`)

#### `POST /api/v1/chat/conversations` (Bắt đầu cuộc trò chuyện 1-on-1)
- **Auth**: Bearer `accessToken`
- **Request Body**:
```json
{
  "participantId": "{{targetUserId}}"
}
```
- **Response (200 OK)**: Conversation entity (nếu đã tồn tại cuộc trò chuyện giữa 2 người thì trả về conversation cũ, nếu chưa thì tạo mới).

#### `POST /api/v1/chat/conversations/:id/messages` (Gửi tin nhắn)
- **Auth**: Bearer `accessToken`
- **Rate Limit**: 30 requests / phút
- **Request Body**:
```json
{
  "content": "Hello! I read your post about NestJS scaling and had a question."
}
```
- **Response (201 Created)**: Tin nhắn mới được lưu và đồng thời broadcast qua WebSocket room `conversation:<id>`.

---

### 📁 9. Settings (`/api/v1/settings`)

#### `PUT /api/v1/admin/settings/:key` (Admin cấu hình hệ thống)
- **Auth**: Bearer `adminToken`
- **Request Body**:
```json
{
  "value": "true",
  "description": "Require administrator approval before posts become public"
}
```

---

## 4. Hướng Dẫn Test WebSocket Realtime (Socket.IO)

Trong Postman, bạn có thể tạo một tab **Socket.IO** request để kiểm tra realtime:

1. **URL**: `ws://localhost:3000`
2. **Auth Header / Handshake Auth**:
   - `auth: { "token": "<your_jwt_access_token>" }`
3. **Events để Listen**:
   - `connected`: Nhận thông báo kết nối thành công.
   - `new_notification`: Nhận thông báo khi có bài viết được duyệt hoặc có bình luận mới.
   - `new_message`: Nhận tin nhắn chat realtime.
   - `user_typing`: Trạng thái đang gõ phím.
4. **Events để Emit**:
   - `join_post_room`: `{ "postId": "uuid" }`
   - `join_conversation`: `{ "conversationId": "uuid" }`
   - `typing`: `{ "conversationId": "uuid", "isTyping": true }`


---

## 5. Reset Docker & Verify Toàn Bộ API (Khuyến nghị)

Khi xóa Docker volumes và build lại, DB được seed lại tự động (service `migrate` chạy `migration:run` + `seed:dev` trước khi API start). Dùng script smoke-test để verify toàn bộ API trong ~1 phút:

```bash
# 1. Xóa toàn bộ Docker resources + volumes, build lại & chạy (1 lệnh)
npm run docker:reset

# (tương đương thủ công:)
# docker compose --env-file .env.dev -f docker-compose.dev.yml --profile monitoring down -v
# docker compose --env-file .env.dev -f docker-compose.dev.yml --profile monitoring up -d --build

# 2. Đợi migrate + API sẵn sàng, rồi chạy smoke test (~47 requests, 3 roles)
npm run test:smoke
# hoặc: bash scripts/api-smoke-test.sh
```

**Credentials seed sau reset** (từ `src/database/seeds/user.seed.ts`):

| Email | Password | Role |
|---|---|---|
| `admin@example.com` | `ExamplePass123!` | Admin |
| `author_test@example.com` | `Password123!` | Author |
| `thangtd90@example.com`, `alice_dev@example.com`, `hmquan08011996@example.com`, `viettq@example.com` | `Password123!` | Author |
| Client | sign-up mới trong Postman (`Auth & Account > Sign Up`) | User |

**Lưu ý:**
- Script tự sign-up một client mới (`smoke<random>@test.dev`) nếu cần.
- Nếu chỉ `down` (không `-v`) thì DB giữ nguyên, credentials cũ vẫn dùng được.
- Rate limit auth: ~10 req/min — script có `sleep` tránh 429; nếu chạy tay liên tục thì đợi 1 phút giữa các lần sign-in.
- `/queues-ui` (Bull Board) yêu cầu build image mới (`--build`) để có `@bull-board/*` trong `node_modules`.
- Test realtime (Socket.IO) không nằm trong smoke-test — dùng Postman Socket.IO tab theo §4.

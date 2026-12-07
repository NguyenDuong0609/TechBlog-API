# Luồng hoạt động (Workflows)

Tài liệu mô tả các luồng nghiệp vụ đầu-cuối: ai gọi API nào, hệ thống xử lý ra sao, notification/realtime bắn về đâu. Đọc cùng [domain-modules.md](domain-modules.md) (chi tiết module) và [api-reference.md](../04-API/api-reference.md) (schema request/response).

---

## 1. Authentication & Bảo mật

```
Client                          API (/api/v1/auth)              Redis / DB
  │  POST /auth/sign-in {email, password}        │
  │ ────────────────────────────────────────────►│
  │                                              │ check auth:lockout:{email}
  │                                              │ ── đang lock? → 401 "Too many failed..."
  │                                              │ bcrypt verify + isActive + isEmailVerified
  │                                              │ ── sai? INCR auth:fail:{email} (window 15m)
  │                                              │    ≥5 lần → SET auth:lockout 15m
  │                                              │ ── đúng? DEL auth:fail:{email}
  │                                              │ 2FA? → { requiresTwoFactor, challengeToken }
  │  ◄── { access_token (15m), refresh_token (7d) } ── access+refresh JWT, refresh rotation
  │
  │  POST /auth/refresh (Bearer refresh_token)   │
  │ ────────────────────────────────────────────►│ atomic consume → rotate refresh token
  │                                              │ (reuse token cũ = đánh cắp → revoke chain)
  │
  │  Cookie-auth clients: GET /auth/csrf-token → gửi X-CSRF-Token trên mutation
```

**Liên kết:** chi tiết guards/throttle/audit → [authentication.md](authentication.md); account lockout → mục *Account Lockout* trong file đó; endpoints → [api-reference.md §1](../04-API/api-reference.md#1-authentication).

---

## 2. Vòng đời bài viết (Post Lifecycle)

```
Author                          API                              Admin / Queue
  │ POST /posts ────────────────►│ status = DRAFT
  │ PATCH /posts/:id (n lần)     │ revision lưu tối đa 50 bản
  │ POST /posts/:id/submit ─────►│ DRAFT → PENDING
  │                              │ ├─ ghi post_moderation_logs (SUBMITTED)
  │                              │ ├─ notif POST_PENDING → tất cả admin (realtime)
  │                              │ └─ author sửa lúc PENDING → tự rút về DRAFT (WITHDRAWN)
  │                              │
  │         ┌────────────────────┤ Admin moderation (/api/v1/admin/posts)
  │         │ approve/reject     │
  │         ▼                    │
  │   PUBLISHED ◄── approve      │ notifyAfterApprove → author POST_APPROVED (in-app+email)
  │         │                    │ enqueue post-published-fanout
  │   REJECTED ◄── reject        │ author nhận POST_REJECTED + reason (in-app+email)
  │         │
  │   ARCHIVED ◄── archive/soft-delete/restore (author hoặc admin)
  │
  │   SCHEDULED ◄── admin /posts/:id/schedule {scheduledAt}
  │         │ BullMQ delayed job post:{id}:publish + cron quét bù */5 phút
  │         ▼
  │       PUBLISHED (tự động, qua cùng notifyAfterApprove)
```

**Điểm cần nhớ:**
- `POST /admin/posts/:id/publish` (publish trực tiếp) **và** `approve` đều gọi `notifyAfterApprove` — author luôn được báo.
- Fan-out sau publish lần đầu: `NEW_POST_FROM_FOLLOWING` → followers (in-app + realtime, **không email**), `NEW_POST_IN_CATEGORY` → category subscribers (in-app only). Batch 500, dedup author.
- Cache: post detail 15s; publish/unpublish/archive/restore/delete invalidate namespace `posts` + aggregate counts (`users`/`categories`/`tags`).

**Liên kết:** module chi tiết → [domain-modules.md §Posts Moderation](domain-modules.md#posts-moderation-revisions--preview-techblog); endpoints → [api-reference.md §14–15](../04-API/api-reference.md#14-posts-blog).

---

## 3. Comment — Post-Moderation & Notification Fan-out

Blog chọn **post-mod**: comment hiển thị ngay, admin giám sát sau.

```
Reader                     API (/api/v1/comments)              Notifications / Socket.io
  │ POST /comments/posts/:postId {content} ─►│
  │ POST /comments/:id/replies              │ persist (closure table, threaded)
  │                                          │
  │                                          ├─ NEW_COMMENT → tác giả bài (nếu không tự comment)
  │                                          ├─ REPLY → tác giả comment cha (có email)
  │                                          ├─ MENTION → user được tag @username
  │                                          │   (regex /@([A-Za-z0-9_.-]{2,50})/g,
  │                                          │    dedup vs REPLY/NEW_COMMENT)
  │                                          └─ SYSTEM → tất cả admin
  │                                              "Bình luận mới cần kiểm duyệt"
  │                                              data: {postId, commentId, postSlug}
  │
  │  ◄── socket room post:{postId}: 'new_comment' (realtime cho người đọc)
  │  ◄── socket room user:{id}: 'new_notification' (từng recipient)
  │
Admin: POST/PATCH /admin/comments/:id/hide|unhide → emit comment_hidden/unhidden
Author: PATCH/DELETE /comments/:id → emit comment_updated/comment_deleted
```

**Liên kết:** schema & moderation → [api-reference.md §8 Comments](../04-API/api-reference.md#8-comments-feature-flag) + [§Admin Comments](../04-API/endpoint-index.md); module → [domain-modules.md §5 Comments](domain-modules.md#5-comments).

---

## 4. Realtime (Socket.io)

> Chi tiết đầy đủ: rooms, events, payload, sequence diagram, hướng dẫn test Postman & UI → [realtime.md](realtime.md)

| Room | Ai join | Events |
|------|---------|--------|
| `post:{postId}` | Mọi client (kể cả anonymous) | `new_comment`, `comment_updated`, `comment_deleted`, `comment_hidden`, `comment_unhidden`, `user_typing` |
| `user:{userId}` | User đã auth | `new_notification` |
| `admins` | User có role Admin | (dự phòng broadcast admin) |

- Socket endpoint: `/socket.io` (không qua `/api/v1` prefix).
- Mọi notification đi qua `NotificationsService.createMany` → tôn trọng `notification_preferences` (in-app/email toggle per type; `POST_APPROVED`/`POST_REJECTED` bắt buộc in-app).

---

## 5. Cache Strategy (Redis)

`AppCacheService` global — version-based namespace invalidation, single-flight + distributed lock (chống stampede), TTL jitter, **fail-open** (Redis chết → query DB trực tiếp).

| Namespace | TTL | Chứa | Invalidate khi |
|-----------|-----|------|----------------|
| `posts` | 15–30s | Post detail (15s), public list (30s), admin list (10s) | Mọi mutation post/comment |
| `users` | 10–30s | Admin user list (10s), profile | `updateRole`, publish/unpublish (postCount) |
| `admin-users` | 60s | `getAdminUserIds` (notification fan-out) | `updateRole` |
| `categories`/`tags`/`topics` | 60s | Lists | CRUD + aggregate counts |
| `comments` | — | Comment tree per post | create/update/delete/hide |
| `notifications` | ngắn | `unread-count` | read/read-all/delete |
| `auth:fail:*` / `auth:lockout:*` | 15m | Login attempts | Xóa khi login đúng |
| `post:view:*` | 30m | View dedup `SET NX` | TTL hết hạn |

Chi tiết giám sát cache → [redis-cache-monitoring.md](../06-OBSERVABILITY/redis-cache-monitoring.md).

---

## 6. Tra cứu nhanh

| Muốn biết | Đọc |
|-----------|-----|
| Build & chạy local/docker | [01-BUILD-DEPLOY](../01-BUILD-DEPLOY/README.md) |
| Cấu trúc module/code | [02-CODE-CHUC-NANG](../02-CODE-CHUC-NANG/README.md) |
| Chi tiết từng module | [03-CHUC-NANG](../03-CHUC-NANG/README.md) |
| Request/response schema | [04-API/api-reference.md](../04-API/api-reference.md) + [endpoint-index.md](../04-API/endpoint-index.md) |
| Test bằng Postman | [POSTMAN_GUIDE.md](../../POSTMAN_GUIDE.md) |
| Biến môi trường | [05-CAU-HINH](../05-CAU-HINH/README.md) |
| Metrics/logs/Grafana | [06-OBSERVABILITY](../06-OBSERVABILITY/README.md) |

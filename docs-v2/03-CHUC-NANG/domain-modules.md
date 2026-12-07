# Domain Modules

Các module domain mẫu có thể bật/tắt theo feature flags.

## Tổng quan

Dự án bao gồm các module domain mẫu để demo hoặc sử dụng lại:

- **Topics** - Phân loại theo chủ đề
- **Collections** - Bộ sưu tập
- **Flash Cards** - Flash card học tập
- **Flash Cards State** - Workflow phê duyệt
- **Comments** - Bình luận phân cấp
- **Check-in** - Điểm danh hằng ngày

## Feature Flags

```env
# Bật/tắt các module domain
ENABLE_TOPICS=false
ENABLE_COLLECTIONS=false
ENABLE_FLASH_CARDS=false
ENABLE_FLASH_CARD_STATES=false
ENABLE_COMMENTS=false
ENABLE_CHECKIN=false
ENABLE_STUDENT_CARD_UPLOADS=false
```

**Lưu ý quan trọng:**
- Feature flag chỉ ẩn route (trả 404)
- Không xóa module, entity, hoặc migration
- Để loại bỏ hoàn toàn: xóa code và migration

## 1. Topics

### Mô tả
Phân loại flash cards theo chủ đề.

### Entity

```typescript
@Entity('topics')
export class Topic {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string;

  @Column({ default: 0 })
  flash_cards_count: number;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
```

### Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/v1/topics` | Auth | Danh sách topics |
| POST | `/api/v1/admin/topics` | Auth | Tạo topic mới |
| GET | `/api/v1/topics/:id` | Auth | Chi tiết topic |
| PATCH | `/api/v1/admin/topics/:id` | Auth | Cập nhật topic |
| DELETE | `/api/v1/admin/topics/:id` | Auth | Xóa topic |

### Example

**Tạo topic:**
```json
{
  "name": "JavaScript Basics",
  "description": "Core JavaScript concepts"
}
```

**Feature Flag:** `ENABLE_TOPICS`

---

## 2. Collections

### Mô tả
Bộ sưu tập flash cards theo user.

### Entity

```typescript
@Entity('collections')
export class Collection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string;

  @Column({ nullable: true })
  cover_image_url: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => FlashCard, flashCard => flashCard.collection)
  flash_cards: FlashCard[];

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
```

### Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/v1/collections` | Auth | Danh sách collections |
| POST | `/api/v1/collections` | Auth | Tạo collection mới |
| GET | `/api/v1/collections/:id` | Auth | Chi tiết collection |
| PATCH | `/api/v1/collections/:id` | Auth | Cập nhật collection |
| DELETE | `/api/v1/collections/:id` | Auth | Xóa collection |

### Example

**Tạo collection:**
```json
{
  "name": "Frontend Fundamentals",
  "description": "HTML, CSS, JS basics"
}
```

**Feature Flag:** `ENABLE_COLLECTIONS`

---

## 3. Flash Cards

### Mô tả
Flash card học tập với câu hỏi/câu trả lời.

### Entity

```typescript
@Entity('flash_cards')
export class FlashCard {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  question: string;

  @Column()
  answer: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Topic)
  @JoinColumn({ name: 'topic_id' })
  topic: Topic;

  @ManyToOne(() => Collection, { nullable: true })
  @JoinColumn({ name: 'collection_id' })
  collection: Collection;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
```

### Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/v1/flash-cards` | Auth | Danh sách flash cards |
| POST | `/api/v1/flash-cards` | Auth | Tạo flash card mới |
| GET | `/api/v1/flash-cards/:id` | Auth | Chi tiết flash card |
| PATCH | `/api/v1/flash-cards/:id` | Auth | Cập nhật flash card |
| DELETE | `/api/v1/flash-cards/:id` | Auth | Xóa flash card |

### Example

**Tạo flash card:**
```json
{
  "question": "What is closure in JavaScript?",
  "answer": "A function that has access to variables from its outer scope",
  "topic_id": "topic-uuid",
  "collection_id": "collection-uuid"
}
```

**Feature Flag:** `ENABLE_FLASH_CARDS`

---

## 4. Flash Cards State

### Mô tả
Workflow phê duyệt flash card với State Machine pattern.

### States

```
DRAFT → IN_REVIEW → APPROVED_ONE → APPROVED_TWO → PUBLISHED
         ↓                    ↓                    ↓
         DRAFT               DRAFT               DRAFT
```

### Entity

```typescript
@Entity('flash_card_states')
export class FlashCardState {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @OneToOne(() => FlashCard)
  @JoinColumn({ name: 'flash_card_id' })
  flash_card: FlashCard;

  @Column({
    type: 'enum',
    enum: FlashCardStateEnum,
    default: FlashCardStateEnum.DRAFT,
  })
  state: FlashCardStateEnum;

  @Column('jsonb', { default: [] })
  transition_history: TransitionHistory[];

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
```

### Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/v1/flash-cards-state` | Auth | Danh sách cards |
| POST | `/api/v1/flash-cards-state` | Auth | Tạo draft mới |
| GET | `/api/v1/flash-cards-state/:id` | Auth | Chi tiết card |
| PATCH | `/api/v1/flash-cards-state/:id` | Auth | Cập nhật draft |
| POST | `/api/v1/flash-cards-state/:id/submit` | Auth | Gửi review |
| POST | `/api/v1/flash-cards-state/:id/approve` | Auth | Phê duyệt |
| POST | `/api/v1/flash-cards-state/:id/reject` | Auth | Từ chối |
| POST | `/api/v1/flash-cards-state/:id/publish` | Auth | Xuất bản |
| GET | `/api/v1/flash-cards-state/:id/transitions` | Auth | Lịch sử |
| GET | `/api/v1/flash-cards-state/:id/allowed-transitions` | Auth | State được phép |

### Transition Rules

| From State | To State | Roles Required |
|------------|----------|----------------|
| DRAFT | IN_REVIEW | Author |
| IN_REVIEW | APPROVED_ONE | Reviewer 1 |
| IN_REVIEW | DRAFT | Reviewer 1 |
| APPROVED_ONE | APPROVED_TWO | Reviewer 2 |
| APPROVED_ONE | DRAFT | Reviewer 2 |
| APPROVED_TWO | PUBLISHED | Admin |
| APPROVED_TWO | DRAFT | Admin |

### Example

**Tạo draft:**
```json
{
  "question": "What is React?",
  "answer": "A JavaScript library for building UIs"
}
```

**Submit for review:**
```bash
POST /api/v1/flash-cards-state/{id}/submit
```

**Approve:**
```bash
POST /api/v1/flash-cards-state/{id}/approve
{
  "comment": "Good content"
}
```

**Feature Flag:** `ENABLE_FLASH_CARD_STATES`

---

## 5. Comments

### Mô tả
Hệ thống bình luận phân cấp dùng Closure Table pattern.

### Architecture

Closure Table cho phép truy vấn hiệu quả:
- O(1) để lấy tất cả descendants
- O(1) để lấy tất cả ancestors
- Unlimited nesting depth

### Entity

```typescript
@Entity('comments')
export class Comment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text')
  content: string;

  @Column({ default: 0 })
  depth: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'author_id' })
  author: User;

  @Column()
  post_id: string;  // Resource being commented

  @Column({ default: 0 })
  likes_count: number;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}

@Entity('comment_closure')
export class CommentClosure {
  @Column()
  ancestor_id: string;

  @Column()
  descendant_id: string;

  @Column()
  depth: number;

  @PrimaryColumn()
  ancestor_descendant: string;
}
```

### Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/v1/comments/posts/:postId` | Auth | Tạo comment gốc |
| POST | `/api/v1/comments/:commentId/replies` | Auth | Tạo reply |
| GET | `/api/v1/comments/posts/:postId/tree` | Auth | Lấy cây comment |
| GET | `/api/v1/comments/:id/ancestors` | Auth | Lấy ancestors |
| GET | `/api/v1/comments/:id/descendants` | Auth | Lấy descendants |
| PATCH | `/api/v1/comments/:id` | Auth | Cập nhật comment |
| DELETE | `/api/v1/comments/:id` | Auth | Xóa comment |
| POST/PATCH | `/api/v1/admin/comments/:id/hide` | Admin | Ẩn comment (moderation) |
| POST/PATCH | `/api/v1/admin/comments/:id/unhide` | Admin | Bỏ ẩn comment |

### Moderation & Realtime (post-mod)

Blog dùng **post-moderation**: comment hiển thị công khai ngay khi tạo, admin giám sát & ẩn sau — không qua hàng chờ duyệt.

**Notification fan-out** (tất cả qua `NotificationsService.createMany`, tôn trọng user preferences, emit realtime `new_notification` về room `user:{id}`):

| Loại | Người nhận | Điều kiện |
|---|---|---|
| `NEW_COMMENT` | Tác giả bài viết | Comment gốc, không phải tự comment |
| `REPLY` | Tác giả comment cha | Reply, không reply chính mình (có email) |
| `MENTION` | User được tag `@username` | Parse regex `/@([A-Za-z0-9_.-]{2,50})/g` trên content; dedup với REPLY/NEW_COMMENT |
| `SYSTEM` | Tất cả admin | Mỗi comment mới → "cần kiểm duyệt" (kèm `postId`/`commentId`/`postSlug` trong `data`) |

**Socket.io realtime** — room `post:{postId}` (anonymous được join):

| Event | Khi nào |
|---|---|
| `new_comment` | Comment/reply mới |
| `comment_updated` | Tác giả sửa comment |
| `comment_deleted` | Xóa comment |
| `comment_hidden` / `comment_unhidden` | Admin ẩn/hiện |
| `user_typing` | User đang gõ |

Room `user:{userId}` nhận `new_notification`; room `admins` cho admin user.

**Cache:** comment tree cache theo post; `commentCount` trên post invalidate namespace `posts` sau mỗi create/delete; post detail cache 15s.

### Example

**Tạo comment gốc:**
```bash
POST /api/v1/comments/posts/post-123
{
  "content": "Great article!"
}
```

**Tạo reply:**
```bash
POST /api/v1/comments/comment-456/replies
{
  "content": "I agree!"
}
```

**Lấy cây comment:**
```bash
GET /api/v1/comments/posts/post-123/tree?offset=0&limit=10
```

**Feature Flag:** `ENABLE_COMMENTS`

---

## 6. Check-in

### Mô tả
Theo dõi điểm danh hằng ngày và streak.

### Entity

```typescript
@Entity('checkins')
export class Checkin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'date' })
  checkin_date: Date;

  @Column({ default: 0 })
  streak_count: number;

  @Column({ default: 0 })
  total_checkins: number;

  @Column({ default: 0 })
  points_earned: number;

  @CreateDateColumn()
  created_at: Date;
}
```

### Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/v1/checkin` | Auth | Check-in hôm nay |
| GET | `/api/v1/checkin/history` | Auth | Lịch sử check-in |
| GET | `/api/v1/checkin/stats` | Auth | Thống kê streak |
| GET | `/api/v1/checkin/status` | Auth | Trạng thái hôm nay |

### Logic

- Check-in: Tăng streak nếu ngày trước đã check-in
- Streak reset: Nếu có ngày bỏ sót
- Points: Tính dựa trên streak length
- Rewards: Milestone rewards (7, 30, 100 days)

### Example

**Check-in:**
```bash
POST /api/v1/checkin
```

**Thống kê:**
```json
{
  "current_streak": 15,
  "longest_streak": 30,
  "total_checkins": 145,
  "points": 1500
}
```

**Feature Flag:** `ENABLE_CHECKIN`

---

## Relationships

```mermaid
erDiagram
    users ||--o{ topics : creates
    users ||--o{ collections : creates
    users ||--o{ flash_cards : creates
    users ||--o{ comments : writes
    users ||--o{ checkins : performs

    flash_cards }o--|| topics : belongs_to
    flash_cards }o--|| collections : belongs_to
    flash_cards ||--|| flash_card_states : has

    comments ||--o{ comment_closure : "parent/child"
    comments }o--|| comments : replies_to
```

## Khi nào sử dụng module nào

### Topics
- Khi cần phân loại nội dung
- Hierarchical classification (future)
- Tagging system

### Collections
- Khi cần nhóm nhiều items
- User-defined collections
- Shared collections (future)

### Flash Cards
- Learning/Quiz apps
- Q&A systems
- Knowledge base

### Flash Cards State
- Content approval workflow
- Multi-stage review
- Publishing pipeline

### Comments
- Discussion systems
- Feedback systems
- Nested conversations

### Check-in
- Habit tracking
- Daily challenges
- Gamification

## Loại bỏ module

Nếu không cần một module domain:

1. **Off feature flag** (để giữ code tham khảo):
   ```env
   ENABLE_FLASH_CARDS=false
   ```

2. **Xóa hoàn toàn** (không cần code):
   - Xóa thư mục module: `src/modules/flash-cards/`
   - Xóa entity migrations
   - Xóa khỏi `app.module.ts`
   - Xóa bảng database (migration mới)

**Lưu ý:** Migration xóa bảng phải review kỹ vì có data relationship.

## Tài liệu liên quan

- [Configuration - Feature Flags](../05-CAU-HINH/feature-flags.md)
- [Architecture](../02-CODE-CHUC-NANG/architecture.md)
- [API Reference](../04-API/api-reference.md)
- [Workflows](workflows.md) — luồng nghiệp vụ đầu-cuối (auth, post lifecycle, comment fan-out, realtime, cache)

## Posts Moderation, Revisions & Preview (TechBlog)

- **Lịch sử duyệt (`post_moderation_logs`)**: Lưu toàn bộ sự kiện `SUBMITTED`, `APPROVED`, `REJECTED`, `ARCHIVED`, `RESTORED`, `WITHDRAWN`, `PUBLISHED` trong cùng transaction với chuyển trạng thái.
- **Khóa sửa khi `PENDING`**: Author sửa bài `PENDING` sẽ tự rút về `DRAFT` (ghi log `WITHDRAWN`, trả `withdrawnFromReview: true`); Admin sửa trực tiếp và ghi audit log.
- **Lịch sử phiên bản (`post_revisions`)**: Lưu tối đa `POST_MAX_REVISIONS` (mặc định 50) bản ghi mỗi bài. Lưu ý: sửa bài `PUBLISHED` hiện được lưu vết bằng revision + audit log; luồng "bản sửa chờ duyệt" cho bài `PUBLISHED` nằm trong backlog.
- **Preview bài chưa publish**: `GET /api/v1/posts/:id/preview` (owner/admin) và `POST /api/v1/posts/:id/preview-token` -> `GET /api/v1/posts/preview/:token` (signed HMAC, không tăng `viewCount`).
- **Admin moderation endpoints** (`/api/v1/admin/posts`, Admin only): `GET /admin/posts` (list-all mọi status), `GET /admin/posts/pending-count`, `POST /admin/posts/:id/publish|approve|reject|schedule|cancel-schedule`. `publish`/`approve` đều gọi `notifyAfterApprove` → author nhận `POST_APPROVED` (in-app + email mandatory) rồi fan-out `post-published-fanout` (`NEW_POST_FROM_FOLLOWING` in-app only — không email; `NEW_POST_IN_CATEGORY` in-app only).
- **Cache post**: detail `findBySlug`/`findByIdOrSlug` cache 15s (view count vẫn ghi mỗi request); publish/unpublish/archive/restore/delete invalidate namespace `posts` + aggregate counts (`users`/`categories`/`tags`).

### Đợt 3 — Khám phá, Preferences & Hẹn giờ xuất bản

- **Chống đếm trùng lượt xem**: Redis `SET post:view:{postId}:{userId|ipHash} 1 EX 1800 NX` (`POST_VIEW_DEDUP_TTL_SECONDS`), fail-open khi Redis lỗi.
- **Composite Indexes (`1796000000000`)**: `posts(status, publishedAt)`, `posts(authorId, status, created_at)`, `posts(status, submittedAt)`, `posts(status, scheduledAt)` phục vụ feed public, `my posts`, hàng đợi `PENDING` và quét bài `SCHEDULED` quá hạn. (Lưu ý: chạy `EXPLAIN (ANALYZE, BUFFERS)` sau `npm run migration:run` trên PostgreSQL thực tế để kiểm chứng Index Scan).
- **Notification Preferences & Unsubscribe**: `GET/PATCH /api/v1/notifications/preferences` (không cho tắt in-app với `POST_APPROVED`, `POST_REJECTED`), `GET/POST /api/v1/notifications/unsubscribe?token=...` tắt `emailEnabled` bằng HMAC token.
- **Khám phá**: `GET /api/v1/posts/:slug/related` (cùng category/tag, cache theo slug + limit) và `GET /api/v1/authors/:identifier` (public, chỉ trả thông tin công khai + bài `PUBLISHED`).
- **Hẹn giờ xuất bản (`SCHEDULED`)**: `POST /api/v1/admin/posts/:id/schedule` & `POST /api/v1/admin/posts/:id/cancel-schedule` (Admin only), BullMQ delayed job `post:{id}:publish` + cron quét bù mỗi 5 phút (`*/5 * * * *`).

## Notifications & Realtime

### Endpoints

| Method | Endpoint | Auth | Mô tả |
|--------|----------|------|-------|
| GET | `/api/v1/notifications` | Auth | Danh sách thông báo (phân trang) |
| GET | `/api/v1/notifications/unread-count` | Auth | Số thông báo chưa đọc (cache Redis) |
| PATCH | `/api/v1/notifications/{id}/read` | Auth | Đánh dấu đã đọc |
| PATCH | `/api/v1/notifications/read-all` | Auth | Đánh dấu tất cả đã đọc |
| DELETE | `/api/v1/notifications/{id}` | Auth | Xóa thông báo |
| GET/PATCH | `/api/v1/notifications/preferences` | Auth | Notification preferences |
| GET/POST | `/api/v1/notifications/unsubscribe` | Public | Tắt email bằng HMAC token |

### Loại notification

| Type | Người nhận | Ghi chú |
|------|-----------|---------|
| `NEW_COMMENT` | Tác giả bài | Comment gốc |
| `REPLY` | Tác giả comment cha | Có email |
| `MENTION` | User được tag `@username` | Parse từ comment content |
| `NEW_POST_FROM_FOLLOWING` | Followers của author | In-app + realtime, **không email** (chống spam) |
| `NEW_POST_IN_CATEGORY` | Subscriber của category | In-app only |
| `POST_PENDING` | Tất cả admin | Author submit bài chờ duyệt |
| `POST_APPROVED` / `POST_REJECTED` | Tác giả bài | Mandatory email |
| `SYSTEM` | Tất cả admin | Comment mới cần kiểm duyệt (post-mod) |
| `NEW_MESSAGE` | Người nhận chat | Realtime |

### Realtime

- Mọi notification mới → emit `new_notification` tới room `user:{userId}` qua Socket.io.
- Comment events trên room `post:{postId}`: `new_comment`, `comment_updated`, `comment_deleted`, `comment_hidden`, `comment_unhidden`, `user_typing`.
- Admin user socket join thêm room `admins`.

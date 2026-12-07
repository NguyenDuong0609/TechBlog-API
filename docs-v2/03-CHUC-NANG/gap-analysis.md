# Gap Analysis — Nghiệp vụ TechBlog-API (Phase 2)

Báo cáo rà soát thực tế các module: `posts`, `comments`, `reactions`, `follows`, `collections`, `series`, `tags`, `topics`, `categories`, `users`, `user-roles`, `permissions`, `media`, `dashboard`, `settings`, `audit`, `mail`, `notifications`, `queue`, `observability`.

> Chú thích trạng thái: **ĐÃ ĐỦ** | **CÓ NHƯNG THIẾU** | **CHƯA CÓ** | **CẦN SỬA**  
> Mức ưu tiên: **P0** (Critical / Security / Data integrity) | **P1** (Core blog UX & moderation) | **P2** (Nice-to-have / Growth / Ops)  
> Độ khó: **S** (Small, ≤ 0.5 ngày) | **M** (Medium, 1–2 ngày) | **L** (Large, ≥ 3 ngày)

---

## A. Vòng đời bài viết

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| State machine trạng thái tập trung | CẦN SỬA | Chuyển trạng thái nằm rải rác bằng `if` thủ công trong `posts.service.ts` (`submit` :336, `publishInTransaction` :391, `archive` :421, `approveInTransaction` :465, `rejectInTransaction` :505). `archive()` không kiểm tra trạng thái nguồn (cho phép archive cả `DRAFT`/`PENDING`/`ARCHIVED` làm sai ngữ nghĩa), và `updateInTransaction()` (:225) dùng `Object.assign(post, dto)` không chặn đổi trạng thái hay field nhạy cảm nếu DTO mở rộng. | Tạo state machine tập trung (`PostStatusTransitionMap`: `DRAFT->PENDING`, `PENDING->PUBLISHED/DRAFT`, `PUBLISHED->ARCHIVED`, `ARCHIVED->DRAFT/PUBLISHED` theo role) và hàm `assertTransition(from, to, role)`. | P0 | S |
| Author sửa bài đang PENDING / PUBLISHED | CẦN SỬA | `posts.service.ts:179-234` (`updateInTransaction`) cho phép author sửa trực tiếp mọi bài viết bất kể `status` là `PENDING` hay `PUBLISHED`, không khóa khi `PENDING` và không qua duyệt lại khi sửa bài `PUBLISHED` (author có thể sửa nội dung vi phạm sau khi admin đã duyệt). | Khóa sửa trực tiếp khi bài đang `PENDING` (hoặc tự động rút về `DRAFT` khi sửa); với bài `PUBLISHED`, lưu bản chỉnh sửa vào bảng `post_revisions` (pending review) để bản `PUBLISHED` hiện tại giữ nguyên cho tới khi admin duyệt. | P0 | L |
| Lịch sử phiên bản (revision history) & khôi phục | CHƯA CÓ | Chưa có entity/module `post_revisions`; mọi lần `PATCH /api/v1/posts/:id` ghi đè trực tiếp lên bảng `posts` (`posts.service.ts:225-231`). | Thêm bảng `post_revisions` (`postId`, `version`, `title`, `content`, `excerpt`, `status`, `createdBy`, `created_at`) + API xem lịch sử và khôi phục phiên bản cũ. | P1 | M |
| Autosave bản nháp | CHƯA CÓ | Chưa có endpoint autosave nhẹ (không tạo revision rác, không đổi slug khi đang gõ). Hiện tại `PATCH /api/v1/posts/:id` (`posts.service.ts:196-201`) tự đổi `slug` mỗi lần `title` đổi. | Thêm endpoint `PATCH /api/v1/posts/:id/autosave` (chỉ cập nhật `title/content/excerpt`, bỏ qua đổi slug và audit log nặng, throttle phù hợp). | P2 | S |
| Hẹn giờ xuất bản (SCHEDULED + BullMQ delayed) | CHƯA CÓ | `PostStatus` chỉ có `DRAFT, PENDING, PUBLISHED, ARCHIVED` (`posts/entities/post.entity.ts:41-46`), chưa có `SCHEDULED`, `scheduledAt` và job BullMQ delayed. | Thêm `SCHEDULED` vào `post_status_enum`, cột `scheduledAt`, và BullMQ delayed job kích hoạt publish đúng giờ (hủy/reschedule job nếu author/admin sửa hoặc hủy lịch). | P1 | M |
| Link xem trước (preview) bài chưa publish | CHƯA CÓ | `findBySlug()` (`posts.service.ts:629-633`) và `findByIdOrSlug()` (:641-656) trả 404 nếu `status !== PUBLISHED`. `GET /api/v1/posts/my/:id` chỉ cho chính owner xem (`posts.service.ts:665-675`), admin hoặc reviewer/link chia sẻ không có preview token. | Thêm endpoint `GET /api/v1/posts/:id/preview` (cho owner/admin) và `GET /api/v1/posts/preview/:token` (signed short-lived token hoặc `previewToken` có TTL) trả bài chưa publish và **không** tăng `viewCount`. | P1 | S |
| Lịch sử đổi slug & redirect 301 | CHƯA CÓ | `updateInTransaction()` (`posts.service.ts:196-201`) ghi đè `post.slug` trực tiếp; không lưu slug cũ nên link đã chia sẻ/SEO bị 404. | Thêm bảng `post_slug_history` (`postId`, `oldSlug`, `created_at`); khi `findBySlug` không thấy ở `posts`, tra cứu `post_slug_history` và trả metadata redirect / HTTP 301 tới slug mới. | P2 | M |
| Soft delete, khôi phục & nhất quán count | CẦN SỬA | `softDeleteInTransaction` (`posts.service.ts:257-280`) và `restoreInTransaction` (:283-311) cập nhật `user.postCount` và `category.postCount` nếu `status === PUBLISHED`, nhưng: (1) `restoreInTransaction` không kiểm tra `post.deleted_at` có đang bị xóa không (gọi restore 2 lần sẽ cộng `postCount` 2 lần!); (2) `tags.usageCount` không được cập nhật đồng bộ khi publish/unpublish/delete/restore; (3) `posts.service.ts:246` bản `softDelete` không transaction vẫn tồn tại. | Kiểm tra `if (!post.deleted_at)` trước khi restore và cộng count; đồng bộ `tag.usageCount` khi publish/archive/soft-delete/restore; loại bỏ các method non-transaction dư thừa để tránh lệch logic. | P0 | S |

---

## B. Kiểm duyệt

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| Hàng đợi bài chờ duyệt cho admin | CÓ NHƯNG THIẾU | `GET /api/v1/admin/posts` (`posts.controller.ts:90-97`, `post.repository.ts:95-125`) hỗ trợ lọc `status`, `authorId`, `categoryId`, `search`, nhưng luôn `orderBy('post.created_at', 'DESC')` (không sắp xếp theo thời gian gửi duyệt `submittedAt` FIFO), chưa có endpoint đếm nhanh số bài chờ và chưa có duyệt hàng loạt (bulk approve). | Thêm cột `submittedAt` khi `submit()`, cho phép sort theo `submittedAt ASC/DESC`, thêm `GET /api/v1/admin/posts/pending-count` và `POST /api/v1/admin/posts/bulk-approve` (có transaction + audit + enqueue fan-out sau commit). | P1 | M |
| Lưu người duyệt, thời điểm duyệt & lịch sử reject | CÓ NHƯNG THIẾU | `Post` entity (`posts/entities/post.entity.ts:73-83`) chỉ lưu `publishedAt` và `rejectReason` (ghi đè mỗi lần reject, bị xóa về `null` khi approve ở `posts.service.ts:470`). Không lưu `approvedBy`, `approvedAt`, và lịch sử các lần reject trước. | Thêm `approvedById`, `approvedAt` trên `posts` và bảng `post_moderation_logs` (`postId`, `action`, `actorId`, `reason`, `created_at`) để lưu đầy đủ lịch sử duyệt/từ chối. | P1 | M |
| Moderator / Editor role | CHƯA CÓ | `USER_ROLE` (`user-roles/entities/user-role.entity.ts:6-11`) chỉ có `ADMIN, AUTHOR, USER, TEAM_LEADER`; chưa có `MODERATOR`/`EDITOR`, và các endpoint duyệt dùng `@Roles(USER_ROLE.ADMIN)` cứng (`posts.controller.ts:343, 375`). | Bổ sung role `MODERATOR` / `EDITOR` (hoặc dùng `PermissionsGuard` với permission `posts:moderate`) cho phép duyệt/từ chối bài và ẩn comment mà không cần full quyền `ADMIN`. | P2 | M |

---

## C. Tương tác

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| Comments: duyệt/ẩn, báo cáo vi phạm, throttle, noti reply & mention | CÓ NHƯNG THIẾU | Đã có `isHidden`/`hiddenReason` (`comments.service.ts:354-375`), `@Throttle(10/60s)` (`comments.controller.ts:51,87`), và noti `NEW_COMMENT`/`REPLY` (`comments.service.ts:147-177`). **Thiếu:** (1) `createComment` không kiểm tra `post.status === PUBLISHED` (có thể comment vào bài `DRAFT`/`PENDING` nếu biết UUID!); (2) `NotificationType.MENTION` có trong enum nhưng chưa parse `@username` để gửi noti mention; (3) Chưa có tính năng báo cáo vi phạm (`comment_reports`); (4) Comment module đang bị khóa sau `@FeatureFlag('comments')` (`comments.controller.ts:46`). | Chặn comment trên bài chưa `PUBLISHED`; bổ sung parser `@username` gửi `NotificationType.MENTION`; thêm bảng & endpoint `POST /api/v1/comments/:id/report` + hàng đợi xử lý report cho admin/mod. | P1 | M |
| Reactions / bookmark / collections | CẦN SỬA | `PostReaction` có `@Unique(['postId', 'userId', 'type'])` (`post-reaction.entity.ts:7`). Tuy nhiên `ReactionsService.toggleReaction` (`reactions.service.ts:22-71`) đọc `post.reactionCount` trước rồi tính `post.reactionCount +/- 1` và check `existing` ngoài transaction -> **race condition** khi double-click nhanh (gây lỗi duplicate key 500 hoặc sai `updatedCount`). Ngoài ra chưa có bookmark bài viết (`bookmarks` module chưa có; `collections` trong `collections.controller.ts:48` là module flashcard cũ sau `@FeatureFlag('collections')`). | Bọc `toggleReaction` trong transaction (hoặc `INSERT ... ON CONFLICT DO NOTHING` / catch `23505`) và đọc lại `reactionCount` sau atomic update. Bổ sung bảng `post_bookmarks` (unique `userId, postId`) cho tính năng lưu bài viết. | P0 | M |
| Follow author / category / tag | CÓ NHƯNG THIẾU | `FollowsService` (`follows.service.ts:27-168`) đã có follow/unfollow author & category, danh sách đang theo dõi, và chặn tự follow (`if (followerId === followingId)` ở `:28`). **Thiếu:** Chưa có follow/subscribe **Tag** (`tag_follows`), và `followCategory` / `followUser` không bọc catch unique race condition. | Bổ sung `tag_follows` (`FollowsController` + `FollowsService`) nếu cần theo dõi theo tag; xử lý idempotent khi concurrent follow. | P2 | M |

---

## D. Thông báo

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| Cài đặt noti theo user (in-app/email theo loại sự kiện) | CHƯA CÓ | `NotificationsService.create/createMany` (`notifications.service.ts:31-130`) gửi cố định theo `EMAIL_NOTIFICATION_TYPES`, chưa có bảng `notification_preferences` cho user tự bật/tắt theo `NotificationType` và kênh (`inApp`, `email`). | Tạo bảng `notification_preferences` (`userId`, `type`, `inAppEnabled`, `emailEnabled`) + API `GET/PATCH /api/v1/notifications/preferences` và check preference trước khi tạo noti/enqueue email. | P1 | M |
| Email digest hàng ngày/tuần | CHƯA CÓ | Mỗi bài mới từ author được follow đều gửi ngay 1 email riêng lẻ qua `enqueueEmails` (`notifications.service.ts:105-125`). Nếu author đăng nhiều bài/ngày, follower bị spam email. | Thêm BullMQ cron job `email-digest` (daily/weekly) gom các `NEW_POST_FROM_FOLLOWING` chưa gửi email thành 1 email tổng hợp theo preference của user. | P2 | L |
| Link hủy đăng ký email (unsubscribe) | CHƯA CÓ | Chưa có `unsubscribeToken` / endpoint `GET|POST /api/v1/notifications/unsubscribe` và link unsubscribe trong email template (`src/modules/mail/`). | Thêm signed unsubscribe token (HMAC/JWT) gắn vào footer email template và endpoint public `GET /api/v1/notifications/unsubscribe?token=...` cập nhật `notification_preferences.emailEnabled = false`. | P1 | S |

---

## E. Khám phá và SEO

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| Bài liên quan, bài nổi bật, series, trang tác giả công khai | CÓ NHƯNG THIẾU | Series đã có thứ tự và prev/next (`series.service.ts:139-168`); bài nổi bật có `isFeatured`, `isEditorsChoice`, `sort=trending/popular`. **Thiếu:** (1) Chưa có endpoint bài liên quan (`GET /api/v1/posts/:slug/related` theo category/tags); (2) Chưa có endpoint trang tác giả công khai (`GET /api/v1/users/:id/profile` hoặc `/api/v1/authors/:username` — hiện `UsersController` khóa toàn bộ bằng `JwtAccessTokenGuard` ở `users.controller.ts:58`!). | Thêm `GET /api/v1/posts/:slug/related` (cùng category/tags, loại trừ bài hiện tại) và endpoint public `GET /api/v1/authors/:id` (trả bio, avatar, socialLinks, postCount, danh sách bài `PUBLISHED`). | P1 | M |
| RSS/Atom feed, sitemap, canonical, OG meta | CÓ NHƯNG THIẾU | Sitemap XML đã có (`posts.controller.ts:109-114`, `posts.service.ts:609-627`) nhưng giới hạn cứng `limit: 1000` và `baseUrl` mặc định `'https://blog.tech'` không lấy từ `FRONTEND_URL`. **Thiếu:** Chưa có RSS/Atom feed (`/api/v1/posts/rss.xml`), `canonicalUrl`, và OG meta (`ogTitle`, `ogDescription`, `ogImage`) trên `Post`. | Thêm `GET /api/v1/posts/rss.xml`, dùng `FRONTEND_URL` cho sitemap/RSS, thêm `canonicalUrl` (optional) và computed `og` metadata trong `PostResponseDto`. | P2 | M |
| Đếm lượt xem chống đếm trùng | CẦN SỬA | `findBySlug()` (`posts.service.ts:636`) và `findByIdOrSlug()` (:651) gọi `incrementView(post.id)` không điều kiện mỗi lần GET -> F5 liên tục tăng `viewCount` giả tạo. | Dùng Redis key `post:view:{postId}:{userIdOrIpHash}` với TTL (ví dụ 15–30 phút) hoặc HyperLogLog/Set để chống đếm trùng lượt xem trong cửa sổ thời gian. | P1 | S |

---

## F. Phân quyền và bảo mật

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| Author chỉ sửa/xóa/submit bài của mình & IDOR theo `:id` | CÓ NHƯNG THIẾU | `PostsService` đã kiểm tra `assertOwnershipOrAdmin` (`posts.service.ts:650-659`) ở `update`, `softDelete`, `restore`, `submit`, `archive`, và `findMyPostById` (:672). Tuy nhiên `findByIdOrSlug` (`posts.service.ts:641-656`) kiểm tra `status === PUBLISHED`; nếu là `DRAFT` thì rơi xuống `findBySlug` trả 404 (an toàn), nhưng cần rà soát nhất quán ở `SeriesService`, `MediaController`, `CommentsService` (ví dụ `MediaController` check ownership ở `:66-111`, ok). | Rà soát và bổ sung e2e/unit test IDOR cho tất cả endpoint `:id` (`posts`, `series`, `comments`, `notifications`, `media`). | P1 | S |
| Sanitize nội dung rich text (XSS) | CHƯA CÓ | Không có sanitization cho `Post.content` (JSONB rich text), `Post.excerpt`, hoặc `Comment.content` khi lưu hoặc trả về (`git grep sanitize` không có kết quả ở `src/modules/`). Rủi ro Stored XSS nếu client render HTML/link `javascript:` từ rich text hoặc comment. | Thêm helper sanitize rich text JSON (allowlist node types, strip `javascript:`/`data:` URLs, sanitize HTML strings bằng thư viện hoặc parser an toàn) khi tạo/cập nhật `Post` và `Comment`. | P0 | M |
| Rate limit & validate file upload | CÓ NHƯNG THIẾU | `CommentsController` có `@Throttle(10/60s)` (`comments.controller.ts:51,87`), `PostsController.create` có `@Throttle(100/60s)` (:131), `upload-validation.ts` kiểm tra MIME + magic bytes (`validateFileSignature` :53-84) và `MAX_UPLOAD_SIZE`. **Thiếu:** (1) `POST /api/v1/posts/:id/submit` chưa có `@Throttle` riêng (author có thể spam submit/unsubmit); (2) `MediaController.uploadFile` (`media.controller.ts:36-57`) chưa gọi `validateFileSignature(file)` (chỉ dùng `singleFileUploadOptions` check `file.mimetype` header giả mạo được!) và chưa có `@Throttle` riêng cho upload. | Gọi `validateFileSignature(file)` trong `MediaController.uploadFile` / `MediaService.uploadFile`; thêm `@Throttle` chặt hơn cho `POST /api/v1/posts/:id/submit` và `POST /api/v1/media/upload`. | P0 | S |
| Audit log hành động duyệt/từ chối/xóa | ĐÃ ĐỦ | `PostsController` đã ghi `AuditLogService.recordEvent` trong transaction cho `POST_CREATED`, `POST_UPDATED`, `POST_DELETED`, `POST_RESTORED`, `POST_PUBLISHED`, `POST_APPROVED`, `POST_REJECTED`, và ngoài transaction cho `POST_SUBMITTED_FOR_REVIEW`, `POST_ARCHIVED` (`posts.controller.ts:148-402`). | Giữ nguyên; có thể đưa `submit` và `archive` vào transaction để audit log atomic cùng DB update. | P2 | S |

---

## G. Vận hành

| Hạng mục | Hiện trạng | Vấn đề (file:dòng) | Đề xuất | Ưu tiên | Độ khó |
|---|---|---|---|---|---|
| Index DB cho truy vấn nóng | CÓ NHƯNG THIẾU | `Post` entity (`post.entity.ts:19-24`) đã có index đơn trên `slug`, `status`, `authorId`, `publishedAt`, `categoryId`, `level`. `Notification` entity (`notification.entity.ts:13-14`) đã có composite index `(userId, isRead, created_at)`. **Thiếu:** Composite index trên `posts(status, publishedAt)` và `posts(authorId, status, created_at)` cho feed public và trang `my posts` tránh sort/filter chậm khi dữ liệu lớn. | Thêm migration tạo composite index `idx_posts_status_published_at` (`status, publishedAt`) và `idx_posts_author_status_created` (`authorId, status, created_at`). | P1 | S |
| Cache invalidate khi đổi trạng thái bài | CÓ NHƯNG THIẾU | `PostsService` gọi `cache?.invalidate(POSTS_CACHE_NAMESPACE)` ở create/update/delete/restore/submit/publish/archive/approve/reject. **Thiếu:** `DashboardService` cache stats trong `dashboard-stats` (`dashboard.service.ts:14-51`) TTL 30s không bị invalidate khi post đổi trạng thái, và `CategoriesService`/`TagsService` nếu cache list thì `postCount` có thể lệch nhẹ trong TTL. | Invalidate `dashboard-stats` (hoặc expose helper invalidation) khi post được tạo/publish/approve/archive/delete. | P2 | S |
| Health, metrics cho queue (fail, retry, dead-letter) | CÓ NHƯNG THIẾU | `QueueService.getMetricsSnapshot()` và `MetricsRegistry.setQueueDepth` (`metrics.registry.ts:67-125`) đã có gauge `app_queue_jobs` theo state (`waiting, active, completed, failed, delayed`) và `GET /api/v1/admin/queues/:name/status`. **Thiếu:** Chưa có alert/counter cho job fail vĩnh viễn (exhausted retries / dead-letter), chưa có endpoint retry/requeue failed jobs cho admin, và `QueueController` chưa rõ phân quyền admin (cần kiểm tra). | Bổ sung dead-letter/failed job counter metric, endpoint admin xem danh sách failed jobs và retry thủ công (`POST /api/v1/admin/queues/:name/jobs/:jobId/retry`). | P2 | M |


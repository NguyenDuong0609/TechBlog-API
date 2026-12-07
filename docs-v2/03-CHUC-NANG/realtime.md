# Realtime — Socket.io

Tài liệu chuyên sâu về hệ thống realtime của TechBlog API: kiến trúc, rooms, events, luồng dữ liệu, và hướng dẫn test bằng **Postman** lẫn **UI (frontend)**.

> Liên quan: [workflows.md §4](workflows.md) (realtime trong luồng nghiệp vụ), [api-reference.md §20 Chat](../04-API/api-reference.md), [POSTMAN_GUIDE.md §4](../../POSTMAN_GUIDE.md).

---

## 1. Kiến trúc

```
Client (browser / mobile / Postman)
        │  WebSocket (Socket.io protocol)
        ▼
┌─────────────────────────────────────────────────┐
│ MainGateway  (src/modules/socket/gateways/)      │
│  - handshake auth: JWT qua auth.token / header   │
│  - rooms: user:{id}, admins, post:{id},          │
│          conversation:{id}                       │
└──────────────┬──────────────────────────────────┘
               │ SocketService.emitTo*
   ┌───────────┼────────────┬──────────────┐
   ▼           ▼            ▼              ▼
Notifications Chat      Comments     Reactions
Service     Service     Service      Service
```

- **Endpoint**: `ws://<host>/socket.io` — **không** qua `/api/v1` prefix, không cần `/api` prefix.
- **Auth**: JWT access token gửi trong handshake (`auth.token`) hoặc header `Authorization: Bearer <token>`. Anonymous vẫn connect được (nhận public events như `new_comment` trên post room).
- **CORS**: theo `CORS_ORIGINS` env (không phải `*`).
- Server chính: `src/modules/socket/gateways/main.gateway.ts` · helper emit: `src/modules/socket/services/socket.service.ts`.

### Rooms

| Room | Ai được join | Ghi chú |
|---|---|---|
| `user:{userId}` | Tự động khi connect có JWT hợp lệ | Nhận `new_notification` |
| `admins` | Tự động nếu role = `Admin` | Dự phòng broadcast admin |
| `post:{postId}` | `join_post_room` — post phải tồn tại + `PUBLISHED` | Nhận comment/reaction/typing của bài |
| `conversation:{id}` | `join_conversation` — phải là participant | Nhận `new_message`, `user_typing` |

---

## 2. Events: Client → Server

| Event | Payload | Yêu cầu | Kết quả |
|---|---|---|---|
| `join_post_room` | `{ postId }` | Post tồn tại + `PUBLISHED` | Join `post:{postId}`, trả `{status:'ok'}`; sai → `{status:'error'}` |
| `leave_post_room` | `{ postId }` | — | Rời room |
| `join_conversation` | `{ conversationId }` | **Phải là participant** + đã auth | Join room; không phải member → `{status:'forbidden'}` |
| `leave_conversation` | `{ conversationId }` | Participant | Rời room |
| `typing` | `{ conversationId?, postId?, isTyping }` | Participant (conversation) / bất kỳ (post room public) | Broadcast `user_typing` tới room (trừ người gửi) |

Lưu ý bảo mật: `join_conversation`/`typing` tới conversation đều verify participant trong `conversation_participants` — anonymous hoặc user lạ sẽ bị từ chối.

---

## 3. Events: Server → Client

| Event | Room | Nguồn phát | Payload (rút gọn) | Khi nào |
|---|---|---|---|---|
| `connected` | — | Gateway | `{status:'ok'\|'anonymous', socketId}` | Ngay sau handshake |
| `new_notification` | `user:{id}` | `NotificationsService.emitRealtime` | `{id, type, title, message, data, createdAt, isRead, actorId}` | Mỗi notification in-app được tạo (kể cả fan-out hàng loạt) |
| `new_message` | `conversation:{id}` | `ChatService` | `{id, conversationId, sender:{id,fullName,avatarUrl}, content, createdAt, ...}` | Tin nhắn chat mới |
| `new_comment` | `post:{postId}` | `CommentsService` | `{id, postId, content, authorId, parentId, depth, createdAt, ...}` | Comment gốc/reply mới |
| `comment_updated` | `post:{postId}` | `CommentsService` | comment payload | Tác giả sửa comment |
| `comment_deleted` | `post:{postId}` | `CommentsService` | `{commentId, postId}` | Xóa comment |
| `comment_hidden` / `comment_unhidden` | `post:{postId}` | `CommentsService` | `{commentId, postId}` | Admin ẩn/hiện comment |
| `reaction_updated` | `post:{postId}` | `ReactionsService` | `{postId, counts...}` | Like/dislike thay đổi |
| `user_typing` | `conversation:{id}` / `post:{id}` | Gateway | `{userId, isTyping}` | User đang gõ |

> `new_notification` được bắn **per recipient** — fan-out 500 followers = 500 emit tới 500 room `user:*` khác nhau.

---

## 4. Luồng dữ liệu (sequence)

### 4.1. Notification realtime (đại diện mọi loại noti)

```
Client A                API                     BullMQ/Service        Client B (socket)
   │  POST /comments       │                          │                      │
   │──────────────────────►│ CommentsService.create   │                      │
   │                       │─ emitToPost 'new_comment'┼─────────────────────►│ (nếu join post room)
   │                       │─ NotificationsService    │                      │
   │                       │   .create(REPLY/MENTION) │                      │
   │                       │─ emitToUser 'new_notification'                │
   │                       │   ───────────────────────┼─────────────────────►│ user:{B}
   │  ◄── REST response    │                          │                      │
```

### 4.2. Chat 1-1

```
Client A (socket)                API                        Client B (socket)
   │ join_conversation {id}       │                              │
   │ (verify participant ✓)       │                              │
   │                              │  POST /chat/conversations/   │
   │  emit 'typing' ─────────────►│   {id}/messages              │
   │                              │─ save DB                     │
   │                              │─ emitToConversation          │
   │                              │   'new_message' ─────────────┼──► room conversation:{id}
   │ ◄── 'new_message'            │                              │
   │ ◄── 'new_notification'       │  NotificationsService        │ (NEW_MESSAGE → user:{B})
   │    (room user:{A} nếu A là recipient của noti khác)         │
```

### 4.3. Post publish → fan-out notification

```
Admin approve/publish          API              notification-queue      Followers
   │ POST /admin/posts/:id/      │                    │                     │
   │   approve                   │                    │                     │
   │────────────────────────────►│ publish tx commit   │                     │
   │                             │─ enqueue fan-out ──►│ processor:          │
   │                             │                    │ query followers +   │
   │                             │                    │ category subs       │
   │                             │                    │─ createMany (batch) │
   │                             │                    │─ emitToUser × N ────┼──► user:{each}
```

### 4.4. Comment trên bài viết (độc giả realtime)

```
Reader (anonymous OK)          API                 Post author
   │ join_post_room {postId}     │                      │
   │ (post PUBLISHED ✓)          │                      │
   │                             │  POST /comments      │
   │  User B comment ───────────►│─ save (closure table)│
   │ ◄── 'new_comment'           │─ emitToPost ─────────┼──► post:{postId}
   │                             │─ noti NEW_COMMENT ───┼──► user:{author}
```

---

## 5. Test bằng Postman (Socket.IO Request)

Không cần UI — Postman hỗ trợ Socket.IO request native.

### 5.1. Tạo request

1. **New → Socket.IO Request** (hoặc `+` → Other → Socket.IO Request)
2. **URL**: `ws://localhost:3000` (prod: `wss://<domain>`)
3. Mở tab **Auth** trong request settings → chọn type `Bearer Token` → điền `{{access_token}}` — Postman sẽ đưa vào handshake `auth.token`. Anonymous: để trống.

### 5.2. Listen events

Tab **Events** → thêm các event name cần nghe (để trống = nghe tất cả):

```
connected
new_notification
new_message
new_comment
comment_updated
comment_deleted
comment_hidden
comment_unhidden
reaction_updated
user_typing
```

Bấm **Connect** → thấy `connected {status:'ok', socketId:'...'}`.

### 5.3. Emit events (tab Message)

```
join_post_room      →  { "postId": "<uuid-post-da-publish>" }
join_conversation   →  { "conversationId": "<uuid>" }
typing              →  { "conversationId": "<uuid>", "isTyping": true }
```

Response mẫu khi join sai quyền: `{ "event": "join_conversation", "status": "forbidden" }`.

### 5.4. Kịch bản test gợi ý

| Kịch bản | Bước |
|---|---|
| Notification realtime | Mở 2 Socket.IO requests (2 token user khác nhau) → user A comment vào bài của user B → B nhận `new_comment` (nếu join post room) + `new_notification` |
| Chat | 2 sockets join cùng `conversationId` → A `POST /chat/conversations/{id}/messages` bằng REST → cả 2 nhận `new_message` |
| Publish fan-out | Socket user thường → admin `POST /admin/posts/{id}/publish` → nhận `new_notification` type `NEW_POST_FROM_FOLLOWING`/`NEW_POST_IN_CATEGORY` |
| Typing | A emit `typing {conversationId, isTyping:true}` → B nhận `user_typing` |
| Anonymous post room | Socket không token → `join_post_room` bài PUBLISHED → nhận `new_comment` (không nhận `new_notification`) |

---

## 6. Test bằng UI (frontend)

Backend chỉ phát event — UI quyết định render thế nào. Checklist tích hợp:

### 6.1. Kết nối

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  auth: { token: accessToken },   // JWT — bắt buộc cho user:{id} room
  // transports: ['websocket']    // optional
});

socket.on('connect', () => console.log('connected'));
socket.on('connected', (d) => console.log(d.status)); // 'ok' | 'anonymous'
```

### 6.2. Vòng đời token

- Token hết hạn → socket vẫn connect nhưng mất room `user:{id}` (anonymous) → cần **reconnect với token mới** sau khi refresh:
```ts
socket.auth = { token: newAccessToken };
socket.disconnect().connect();
```
- Access token TTL ngắn → nên refresh chủ động hoặc reconnect on `connect_error`.

### 6.3. Mapping event → UI

| Event | UI action gợi ý |
|---|---|
| `new_notification` | Tăng badge chuông + prepend item vào dropdown; nếu đang ở trang liên quan → refetch |
| `new_comment` | Append comment vào thread của `post:{postId}` nếu đang xem bài đó |
| `comment_hidden/unhidden/deleted/updated` | Update/remove node trong comment tree |
| `reaction_updated` | Set lại reaction counts trên bài |
| `new_message` | Append vào chat window nếu đang mở conversation; tăng badge conversation list |
| `user_typing` | Hiện "X is typing..." (debounce ~3s) |

### 6.4. Join rooms đúng lúc

```ts
// Vào trang chi tiết bài → join post room
socket.emit('join_post_room', { postId });
// Rời trang → leave
socket.emit('leave_post_room', { postId });

// Mở conversation → join (chỉ sau khi GET /chat/conversations xác nhận là member)
socket.emit('join_conversation', { conversationId });
// Lắng nghe status trả về:
socket.on('join_conversation', (res) => {
  if (res.status === 'forbidden') {/* không phải member — ẩn chat */}
});
```

### 6.5. Những gì UI KHÔNG cần làm

- Không cần join `user:{id}`/`admins` — tự động theo JWT.
- Không cần REST polling cho notification/comment/chat nếu socket ổn định — REST chỉ để load initial data.
- Fallback: nếu socket disconnect, vẫn có REST endpoints (`GET /notifications`, `GET /comments/.../tree`, `GET /chat/conversations/{id}/messages`) để load lại state.

---

## 7. Test bằng trang HTML tích hợp (`socket-test.html`)

Repo có sẵn trang test Socket.IO thuần front-end tại **`socket-test.html`** (root project) — tiện hơn Postman khi cần xem ack + log event trực quan.

### 7.1. Chạy trang test

```bash
# Serve ở port nằm trong CORS_ORIGINS (http://localhost:4200 hoặc :3001)
npx serve -l 4200 .
# hoặc: python -m http.server 4200
```

Mở **`http://localhost:4200/socket-test.html`**.

> ⚠️ Không mở trực tiếp bằng `file://` — origin `null` không nằm trong `CORS_ORIGINS` → handshake bị chặn.

### 7.2. Tính năng trang test

- Ô **Access Token**: paste `access_token` từ `POST /auth/sign-in` (để trống = anonymous)
- **Connect/Disconnect** + trạng thái kết nối
- Emit: `join_post_room`, `leave_post_room`, `join_conversation`, `leave_conversation`, `typing` (true/false — gửi theo `conversationId` nếu có, ngược lại theo `postId`)
- Log realtime mọi event: `connected`, `new_notification`, `new_comment`, `comment_*`, `reaction_updated`, `user_typing`, ack của join/leave

### 7.3. Ai nhận `new_notification` khi publish bài

| Đối tượng | Loại noti | Thời điểm |
|---|---|---|
| Tất cả Admin | `POST_PENDING` | Author **submit** bài (`POST /posts/:id/submit`) |
| Author bài viết | `POST_APPROVED` | Admin **approve/publish** |
| Author bài viết | `POST_REJECTED` | Admin **reject** |
| Followers của author | `NEW_POST_FROM_FOLLOWING` | Chỉ khi **first publish** (fan-out job) |
| Subscribers của category | `NEW_POST_IN_CATEGORY` | Chỉ khi **first publish**, trừ người đã nhận `NEW_POST_FROM_FOLLOWING` (dedup) |

Lệnh liên quan:

```
POST /api/v1/users/{authorId}/follow          # client follow author
POST /api/v1/categories/{categoryId}/follow   # client subscribe category
GET  /api/v1/users/me/following               # verify danh sách đang follow
GET  /api/v1/users/{id}/is-following          # check 1 user cụ thể
```

### 7.4. Kịch bản đã kiểm chứng end-to-end

| # | Kịch bản | Các bước | Kết quả |
|---|---|---|---|
| 1 | Notification `POST_APPROVED` | author tạo bài → submit → admin approve; socket author connect sẵn | ✅ `new_notification` đến tab author |
| 2 | `NEW_POST_FROM_FOLLOWING` | client `POST /users/{authorId}/follow` → socket client connect → author đăng bài **mới** → submit → admin approve | ✅ client nhận noti (đã verify follow record trong `user_follows`) |
| 3 | `new_comment` broadcast | anonymous socket `join_post_room` bài PUBLISHED → user khác `POST /comments/posts/{postId}` | ✅ anonymous nhận `new_comment` dù không có tài khoản |
| 4 | Notification chỉ đúng người | comment bài → chỉ author nhận `NEW_COMMENT`; reply → parent author nhận `REPLY`; `@user` → `MENTION`; mọi comment → admin nhận `SYSTEM` | ✅ đúng phân quyền |

**Lưu ý khi test:**

- Fan-out chỉ chạy khi `isFirstPublish = true` — publish lại bài cũ **không** bắn `NEW_POST_FROM_FOLLOWING`.
- Follow phải trỏ đúng `authorId` của bài (`GET /posts/my/{id}` hoặc DB `posts.authorId`) — follow nhầm author khác thì không có noti (đây là behavior đúng, không phải bug).
- Socket client phải connect **trước** khi publish để kịp join room `user:{id}`.

---

## 8. Bảo mật & lưu ý vận hành

- `join_conversation` + `typing` conversation: verify participant server-side — client lạ nhận `forbidden`.
- `join_post_room`: chỉ post `PUBLISHED` — bài draft/pending không leak realtime.
- WS CORS theo `CORS_ORIGINS`; JWT không nhận qua `query.token` (tránh leak trong URL logs).
- Global guards (`CsrfGuard`, `ThrottlerGuard`, `FeatureFlagGuard`) tự skip context non-HTTP — WS messages auth bằng JWT verify trong `MainGateway.handleConnection`, không qua guard pipeline.
- Anonymous connect được → public events (`new_comment`, `reaction_updated`, `user_typing` trên post room) là cố ý public.
- Metric giám sát: `app_socket_connections` (gauge) trên `/metrics` + dashboard *Business Metrics* trong Grafana.
- BullMQ fan-out notification → realtime đến sau khi job xử lý (không realtime tức thì sau publish — chậm vài trăm ms là bình thường).

---

## 9. Tra cứu nhanh

| Câu hỏi | Đáp án |
|---|---|
| Socket URL? | `ws://localhost:3000/socket.io` (không `/api/v1`) |
| Gửi token thế nào? | `auth: { token }` trong handshake hoặc header `Authorization` |
| Ai nhận `new_notification`? | Room `user:{id}` — auto-join khi có JWT |
| Comment realtime cần làm gì? | `join_post_room {postId}` (post phải PUBLISHED) |
| Chat cần làm gì? | `join_conversation {conversationId}` — phải là participant |
| Test nhanh không UI? | Postman Socket.IO Request hoặc `wscat` |
| Event nào cho admin? | `admins` room tồn tại nhưng hiện chưa có event riêng — admin nhận `new_notification` qua `user:{adminId}` như user thường |

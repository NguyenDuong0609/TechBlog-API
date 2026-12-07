# API Reference

Danh sách đầy đủ tất cả API endpoints với request/response examples.

## Base URL

- **Development**: `http://localhost:3000`
- **Staging**: `https://staging.yourdomain.com`
- **Production**: `https://yourdomain.com`

## Authentication

All protected endpoints require Bearer token:

```http
Authorization: Bearer <access_token>
```

Or use cookie-based auth with CSRF token.

## 1. Authentication

### POST /api/v1/auth/sign-up

Register new user.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "first_name": "John",
  "last_name": "Doe"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "first_name": "John",
      "last_name": "Doe",
      "role": {
        "id": "uuid",
        "name": "User"
      }
    }
  }
}
```

**Auth:** Public

### POST /api/v1/auth/sign-in

Sign in with email/password.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

**Response 200:**
```json
{
  "success": true,
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Auth:** Public

### POST /api/v1/auth/refresh

Refresh access token.

**Request:**
```json
{
  "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Response 200:**
```json
{
  "success": true,
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Auth:** Public (refresh token)

### POST /api/v1/auth/logout

Logout and revoke refresh token.

**Request:**
```json
{
  "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

**Auth:** Public (refresh token)

### GET /api/v1/auth/csrf-token

Get CSRF token for cookie-based auth.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "csrfToken": "token-string"
  }
}
```

**Auth:** Public

### GET /api/v1/auth/google

Initiate Google OAuth flow.

**Response:** Redirect to Google

**Auth:** Public

**Feature Flag:** `ENABLE_GOOGLE_OAUTH=true`

### GET /api/v1/auth/google/callback

Handle Google OAuth callback.

**Query params:** `code`

**Response:** Redirect to frontend with tokens

**Auth:** Public

**Feature Flag:** `ENABLE_GOOGLE_OAUTH=true`

### POST /api/v1/auth/password-reset/request

Request password reset.

**Request:**
```json
{
  "email": "user@example.com"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Password reset email sent if account exists"
}
```

**Auth:** Public

**Feature Flag:** `ENABLE_ACCOUNT_EMAIL_FLOWS=true`

### POST /api/v1/auth/password-reset/confirm

Confirm password reset with token.

**Request:**
```json
{
  "token": "reset-token",
  "new_password": "NewSecurePass123!"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Password reset successfully"
}
```

**Auth:** Public

**Feature Flag:** `ENABLE_ACCOUNT_EMAIL_FLOWS=true`

### POST /api/v1/auth/email-verification/request

Request email verification.

**Request:**
```json
{
  "email": "user@example.com"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Verification email sent if account exists"
}
```

**Auth:** Public

**Feature Flag:** `ENABLE_ACCOUNT_EMAIL_FLOWS=true`

### POST /api/v1/auth/email-verification/confirm

Verify email with token.

**Request:**
```json
{
  "token": "verification-token"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Email verified successfully"
}
```

**Auth:** Public

**Feature Flag:** `ENABLE_ACCOUNT_EMAIL_FLOWS=true`

## 2. Users

### GET /api/v1/admin/users

List all users (Admin only).

**Query params:**
- `page` (default: 1)
- `limit` (default: 10, max: 100)
- `role` (filter by role name)
- `search` (search email/username)

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "email": "user@example.com",
      "username": "johndoe",
      "first_name": "John",
      "last_name": "Doe",
      "role": {
        "id": "uuid",
        "name": "User"
      },
      "isEmailVerified": true,
      "created_at": "2026-10-10T10:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 42,
    "totalPages": 5
  }
}
```

**Auth:** Admin

### POST /api/v1/admin/users

Create new user (Admin only).

**Request:**
```json
{
  "email": "newuser@example.com",
  "password": "SecurePass123!",
  "username": "newuser",
  "first_name": "New",
  "last_name": "User",
  "role_id": "role-uuid"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "User created successfully",
  "data": {
    "id": "uuid",
    "email": "newuser@example.com",
    "username": "newuser",
    "first_name": "New",
    "last_name": "User",
    "role": {
      "id": "uuid",
      "name": "User"
    }
  }
}
```

**Auth:** Admin

### GET /api/v1/users/me

Get current user profile.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "username": "johndoe",
    "first_name": "John",
    "last_name": "Doe",
    "role": {
      "id": "uuid",
      "name": "User"
    },
    "isEmailVerified": true,
    "created_at": "2026-10-10T10:00:00.000Z"
  }
}
```

**Auth:** User

### GET /api/v1/users/:id

Get user by ID (Admin or owner).

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "username": "johndoe",
    "first_name": "John",
    "last_name": "Doe",
    "role": {
      "id": "uuid",
      "name": "User"
    }
  }
}
```

**Auth:** Admin or Owner

### PATCH /api/v1/users/:id

Update user (Admin or owner).

**Request (Owner):**
```json
{
  "first_name": "Jane",
  "last_name": "Smith",
  "username": "janesmith"
}
```

**Request (Admin):**
```json
{
  "first_name": "Jane",
  "last_name": "Smith",
  "username": "janesmith",
  "role_id": "admin-role-uuid",
  "isEmailVerified": true
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "User updated successfully",
  "data": {
    "id": "uuid",
    "first_name": "Jane",
    "last_name": "Smith",
    "username": "janesmith"
  }
}
```

**Auth:** Admin or Owner

### DELETE /api/v1/admin/users/:id

Delete user (Admin only, soft delete).

**Response 204:** No Content

**Auth:** Admin

### POST /api/v1/admin/users/student-cards

Upload student card (stub, returns 501).

**Auth:** Admin

**Feature Flag:** `ENABLE_STUDENT_CARD_UPLOADS=true`

## 3. User Roles

### GET /api/v1/admin/user-roles

List all roles (Admin only).

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "name": "Admin",
      "description": "Administrator with full access",
      "created_at": "2026-10-10T10:00:00.000Z"
    },
    {
      "id": "uuid",
      "name": "User",
      "description": "Standard user",
      "created_at": "2026-10-10T10:00:00.000Z"
    }
  ]
}
```

**Auth:** Admin

### POST /api/v1/admin/user-roles

Create new role (Admin only).

**Request:**
```json
{
  "name": "Moderator",
  "description": "Content moderator"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Role created successfully",
  "data": {
    "id": "uuid",
    "name": "Moderator",
    "description": "Content moderator"
  }
}
```

**Auth:** Admin

### GET /api/v1/admin/user-roles/:id

Get role by ID (Admin only).

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Admin",
    "description": "Administrator with full access"
  }
}
```

**Auth:** Admin

### PATCH /api/v1/admin/user-roles/:id

Update role (Admin only).

**Request:**
```json
{
  "description": "Updated description"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Role updated successfully",
  "data": {
    "id": "uuid",
    "name": "Admin",
    "description": "Updated description"
  }
}
```

**Auth:** Admin

### DELETE /api/v1/admin/user-roles/:id

Delete role (Admin only).

**Response 204:** No Content

**Auth:** Admin

## 4. Topics (Feature Flag)

### GET /api/v1/topics

List topics.

**Query params:**
- `page`, `limit`, `search`

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "name": "JavaScript Basics",
      "description": "Core JavaScript concepts",
      "flash_cards_count": 15,
      "created_at": "2026-10-10T10:00:00.000Z"
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_TOPICS=true`

### POST /api/v1/admin/topics

Create topic.

**Request:**
```json
{
  "name": "JavaScript Basics",
  "description": "Core JavaScript concepts"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Topic created successfully",
  "data": {
    "id": "uuid",
    "name": "JavaScript Basics",
    "description": "Core JavaScript concepts"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_TOPICS=true`

### GET /api/v1/topics/:id

Get topic by ID.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "JavaScript Basics",
    "description": "Core JavaScript concepts",
    "flash_cards_count": 15
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_TOPICS=true`

### PATCH /api/v1/admin/topics/:id

Update topic.

**Request:**
```json
{
  "name": "Updated Name",
  "description": "Updated description"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Topic updated successfully",
  "data": {
    "id": "uuid",
    "name": "Updated Name"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_TOPICS=true`

### DELETE /api/v1/admin/topics/:id

Delete topic.

**Response 204:** No Content

**Auth:** User

**Feature Flag:** `ENABLE_TOPICS=true`

## 5. Collections (Feature Flag)

### GET /api/v1/collections

List collections.

**Query params:**
- `page`, `limit`, `search`

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "name": "Frontend Fundamentals",
      "description": "HTML, CSS, JS basics",
      "cover_image_url": "https://s3.amazonaws.com/...",
      "user_id": "uuid",
      "created_at": "2026-10-10T10:00:00.000Z"
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COLLECTIONS=true`

### POST /api/v1/collections

Create collection.

**Request:**
```json
{
  "name": "Frontend Fundamentals",
  "description": "HTML, CSS, JS basics"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Collection created successfully",
  "data": {
    "id": "uuid",
    "name": "Frontend Fundamentals"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COLLECTIONS=true`

### GET /api/v1/collections/:id

Get collection by ID.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Frontend Fundamentals",
    "description": "HTML, CSS, JS basics",
    "flash_cards": [...]
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COLLECTIONS=true`

### PATCH /api/v1/collections/:id

Update collection.

**Response 200:**
```json
{
  "success": true,
  "message": "Collection updated successfully"
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COLLECTIONS=true`

### DELETE /api/v1/collections/:id

Delete collection.

**Response 204:** No Content

**Auth:** User

**Feature Flag:** `ENABLE_COLLECTIONS=true`

## 6. Flash Cards (Feature Flag)

### GET /api/v1/flash-cards

List flash cards.

**Query params:**
- `page`, `limit`, `topic_id`, `collection_id`

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "question": "What is closure?",
      "answer": "Function with access to outer scope",
      "topic_id": "uuid",
      "collection_id": "uuid",
      "created_at": "2026-10-10T10:00:00.000Z"
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARDS=true`

### POST /api/v1/flash-cards

Create flash card.

**Request:**
```json
{
  "question": "What is closure?",
  "answer": "Function with access to outer scope",
  "topic_id": "uuid",
  "collection_id": "uuid"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Flash card created successfully",
  "data": {
    "id": "uuid",
    "question": "What is closure?"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARDS=true`

### GET /api/v1/flash-cards/:id

Get flash card by ID.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "question": "What is closure?",
    "answer": "Function with access to outer scope"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARDS=true`

### PATCH /api/v1/flash-cards/:id

Update flash card.

**Response 200:**
```json
{
  "success": true,
  "message": "Flash card updated successfully"
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARDS=true`

### DELETE /api/v1/flash-cards/:id

Delete flash card.

**Response 204:** No Content

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARDS=true`

## 7. Flash Cards State (Feature Flag)

### GET /api/v1/flash-cards-state

List flash cards with state.

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "flash_card": {
        "question": "What is React?",
        "answer": "A JS library for UIs"
      },
      "state": "DRAFT",
      "transition_history": []
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### POST /api/v1/flash-cards-state

Create draft flash card.

**Request:**
```json
{
  "question": "What is React?",
  "answer": "A JS library for UIs"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Draft created successfully",
  "data": {
    "id": "uuid",
    "state": "DRAFT"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### POST /api/v1/flash-cards-state/:id/submit

Submit for review.

**Response 200:**
```json
{
  "success": true,
  "message": "Submitted for review",
  "data": {
    "state": "IN_REVIEW"
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### POST /api/v1/flash-cards-state/:id/approve

Approve flash card.

**Request:**
```json
{
  "comment": "Good content"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Approved successfully",
  "data": {
    "state": "APPROVED_ONE"
  }
}
```

**Auth:** Reviewer

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### POST /api/v1/flash-cards-state/:id/reject

Reject flash card.

**Request:**
```json
{
  "comment": "Needs more detail"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Rejected successfully",
  "data": {
    "state": "DRAFT"
  }
}
```

**Auth:** Reviewer

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### POST /api/v1/flash-cards-state/:id/publish

Publish flash card.

**Response 200:**
```json
{
  "success": true,
  "message": "Published successfully",
  "data": {
    "state": "PUBLISHED"
  }
}
```

**Auth:** Admin

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### GET /api/v1/flash-cards-state/:id/transitions

Get transition history.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "transitions": [
      {
        "from": "DRAFT",
        "to": "IN_REVIEW",
        "at": "2026-10-10T10:00:00.000Z",
        "by": "user-uuid",
        "comment": "Submitted for review"
      }
    ]
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

### GET /api/v1/flash-cards-state/:id/allowed-transitions

Get allowed state transitions.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "currentState": "DRAFT",
    "allowedTransitions": ["IN_REVIEW"]
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_FLASH_CARD_STATES=true`

## 8. Comments (Feature Flag)

### POST /api/v1/comments/posts/:postId

Create root comment.

**Request:**
```json
{
  "content": "Great article!"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Comment created successfully",
  "data": {
    "id": "uuid",
    "content": "Great article!",
    "depth": 0,
    "likes_count": 0
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COMMENTS=true`

### POST /api/v1/comments/:commentId/replies

Create reply to comment.

**Request:**
```json
{
  "content": "I agree!"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Reply created successfully",
  "data": {
    "id": "uuid",
    "content": "I agree!",
    "depth": 1
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COMMENTS=true`

### GET /api/v1/comments/posts/:postId/tree

Get comment tree.

**Query params:**
- `offset` (default: 0)
- `limit` (default: 10, max: 100)

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "content": "Great article!",
      "depth": 0,
      "replies": [
        {
          "id": "uuid",
          "content": "I agree!",
          "depth": 1
        }
      ]
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COMMENTS=true`

### GET /api/v1/comments/:id/ancestors

Get ancestor comments.

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "content": "Root comment",
      "depth": 0
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COMMENTS=true`

### GET /api/v1/comments/:id/descendants

Get descendant comments.

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "content": "Reply 1",
      "depth": 1
    },
    {
      "id": "uuid",
      "content": "Reply to reply",
      "depth": 2
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_COMMENTS=true`

### PATCH /api/v1/comments/:id

Update comment.

**Request:**
```json
{
  "content": "Updated content"
}
```

**Response 200:**
```json
{
  "success": true,
  "message": "Comment updated successfully"
}
```

**Auth:** Owner

**Feature Flag:** `ENABLE_COMMENTS=true`

### DELETE /api/v1/comments/:id

Delete comment.

**Response 204:** No Content

**Auth:** Owner

**Feature Flag:** `ENABLE_COMMENTS=true`

## 9. Check-in (Feature Flag)

### POST /api/v1/checkin

Daily check-in.

**Response 200:**
```json
{
  "success": true,
  "message": "Check-in successful",
  "data": {
    "streak_count": 15,
    "total_checkins": 145,
    "points_earned": 10
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_CHECKIN=true`

### GET /api/v1/checkin/history

Get check-in history.

**Query params:**
- `page`, `limit`

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "checkin_date": "2026-10-10",
      "streak_count": 15
    }
  ]
}
```

**Auth:** User

**Feature Flag:** `ENABLE_CHECKIN=true`

### GET /api/v1/checkin/stats

Get check-in statistics.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "current_streak": 15,
    "longest_streak": 30,
    "total_checkins": 145,
    "points": 1500
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_CHECKIN=true`

### GET /api/v1/checkin/status

Get today's check-in status.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "checked_in": false,
    "can_check_in": true
  }
}
```

**Auth:** User

**Feature Flag:** `ENABLE_CHECKIN=true`

## 10. Media

### POST /api/v1/media/upload

Upload file.

**Request:** multipart/form-data

**Response 201:**
```json
{
  "success": true,
  "message": "File uploaded successfully",
  "data": {
    "id": "uuid",
    "filename": "image.jpg",
    "s3_key": "uploads/uuid/image.jpg",
    "mimetype": "image/jpeg",
    "size": 1234567,
    "status": "completed"
  }
}
```

**Auth:** User

### GET /api/v1/media/:id

Get file metadata.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "filename": "image.jpg",
    "s3_key": "uploads/uuid/image.jpg",
    "mimetype": "image/jpeg",
    "size": 1234567
  }
}
```

**Auth:** Owner or Admin

### GET /api/v1/media/:id/download

Get presigned download URL.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "download_url": "https://bucket.s3.amazonaws.com/key?signature=...",
    "expires_in": 3600
  }
}
```

**Auth:** Owner or Admin

### DELETE /api/v1/media/:id

Delete file.

**Response 204:** No Content

**Auth:** Owner or Admin

## 11. Queue

### GET /api/v1/admin/queues/:name/status

Get queue statistics.

**Params:**
- `name`: Queue name (email, image, notification)

**Response 200:**
```json
{
  "success": true,
  "data": {
    "name": "email",
    "waiting": 5,
    "active": 2,
    "completed": 1000,
    "failed": 3,
    "delayed": 0,
    "paused": false
  }
}
```

**Auth:** Admin or Internal

### GET /api/v1/admin/queues/:name/jobs/:jobId

Get job details.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "id": "job-id",
    "name": "send-email",
    "data": {
      "to": "user@example.com",
      "subject": "Welcome"
    },
    "progress": 100,
    "attemptsMade": 1,
    "processedOn": 1696944000000
  }
}
```

**Auth:** Admin or Internal

### Bull Board UI — `/queues-ui`

Dashboard trực quan cho BullMQ (không qua `/api/v1` prefix): danh sách job theo trạng thái (waiting/active/completed/failed/delayed), retry, xóa, clean, pause/resume queue, job logs, metrics.

- **URL:** `http://localhost:3000/queues-ui`
- **Queues hiển thị:** `email-queue`, `image-queue`, `notification-queue`, `content-source-queue`
- **Auth:** yêu cầu admin — chấp nhận cookie `access_token` (dùng chung với admin UI vì cookie scope theo domain `localhost`, không theo port) hoặc `Authorization: Bearer <admin_token>`. Truy cập chưa login → `401`; user không phải Admin → `403`.

> Hướng dẫn cài đặt, cấu hình và sử dụng chi tiết: [Background Jobs — Bull Board Dashboard](../03-CHUC-NANG/background-jobs.md#bull-board-dashboard-ui-giám-sát-queue).

## 12. Audit

### GET /api/v1/admin/audit/events

Filter audit events (Admin only).

**Query params:**
- `eventType`
- `action`
- `userId`
- `resourceType`
- `resourceId`
- `limit`
- `offset`

**Response 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "eventType": "auth.sign_in",
      "action": "user_login",
      "userId": "uuid",
      "resourceType": "User",
      "resourceId": "uuid",
      "metadata": {},
      "created_at": "2026-10-10T10:00:00.000Z"
    }
  ]
}
```

**Auth:** Admin

### GET /api/v1/admin/audit/user/:userId

Get audit events for specific user.

**Response 200:**
```json
{
  "success": true,
  "data": [...]
}
```

**Auth:** Admin

### GET /api/v1/admin/audit/resource/:resourceType/:resourceId

Get audit events for specific resource.

**Response 200:**
```json
{
  "success": true,
  "data": [...]
}
```

**Auth:** Admin

## 13. Health & Metrics

### GET /api/v1

Welcome message.

**Response 200:**
```json
{
  "message": "Welcome to NestJS Base API",
  "version": "1.0.0"
}
```

**Auth:** Public

### GET /health

Liveness check (alias).

**Response 200:**
```json
{
  "status": "ok"
}
```

**Auth:** Public

### GET /health/live

Process liveness check.

**Response 200:**
```json
{
  "status": "ok"
}
```

**Auth:** Public

### GET /health/ready

Readiness check (PostgreSQL + Redis).

**Response 200:**
```json
{
  "status": "ok",
  "info": {
    "database": {
      "status": "up"
    },
    "redis": {
      "status": "up"
    }
  }
}
```

**Response 503:**
```json
{
  "status": "error",
  "error": {
    "database": {
      "status": "down"
    }
  }
}
```

**Auth:** Public

### GET /metrics

Prometheus metrics (text format). Các metric families:

| Metric | Type | Ý nghĩa |
|---|---|---|
| `http_server_requests_total` / `http_server_request_duration_seconds` | counter / histogram | HTTP requests theo method/path/status |
| `app_cache_operations_total` | counter | Cache lookups theo namespace + result (hit/miss/bypass/error) |
| `app_queue_jobs` | gauge | Job counts theo queue (`email-queue`, `image-queue`, `notification-queue`, `content-source-queue`) × state |
| `app_notifications_created_total` | counter | Notifications tạo theo `type` + `channel` (in_app/email) |
| `app_notifications_read_total` | counter | Notifications đã đọc |
| `app_socket_connections` | gauge | WebSocket clients đang kết nối |
| `db_pool_active/idle/max/waiting_connections` | gauge | TypeORM pool metrics |

Metrics phía Postgres server (`pg_stat_*`) và Redis (`redis_*`) đến từ exporters trong monitoring stack. Chi tiết: [Observability — Metrics](../06-OBSERVABILITY/metrics.md).

**Auth:** Private (network restricted — `METRICS_ALLOWED_IPS`)

**Feature Flag:** `ENABLE_METRICS=true`

## 14. Posts (Blog)

Quản lý bài viết blog: author tạo/sửa/submit, admin duyệt/publish/hẹn giờ. Xem luồng đầy đủ tại [workflows.md](../03-CHUC-NANG/workflows.md#2-vòng-đời-bài-viết-post-lifecycle).

### GET /api/v1/posts

Public feed — chỉ trả bài `PUBLISHED`. Cache Redis 30s.

**Auth:** Public

**Query params:** `status` (bị bỏ qua với public), `categoryId`, `tag` (slug), `level`, `authorId`, `search` (full-text), `isFeatured`, `isEditorsChoice`, `sort` (`newest|oldest|popular|trending|submittedAt_asc|submittedAt_desc`, default `newest`), `offset`, `limit` (max 100).

**Response 200:** (`FindAllResponse` — `{ count, items }`)
```json
{
  "count": 42,
  "items": [
    {
      "id": "post-uuid",
      "title": "Building Scalable Realtime APIs",
      "slug": "building-scalable-realtime-apis",
      "excerpt": "...",
      "coverImage": "https://...",
      "status": "PUBLISHED",
      "level": "BASIC",
      "viewCount": 128,
      "readingTime": 8,
      "commentCount": 12,
      "isFeatured": false,
      "isEditorsChoice": true,
      "publishedAt": "2026-01-01T00:00:00.000Z",
      "author": { "id": "...", "fullName": "...", "avatarUrl": "..." },
      "category": { "id": "...", "name": "Backend", "slug": "backend", "color": "#3B82F6" },
      "tags": [{ "id": "...", "name": "NestJS", "slug": "nestjs" }],
      "created_at": "...",
      "updated_at": "..."
    }
  ]
}
```

### GET /api/v1/posts/:slug

Chi tiết bài theo slug (hoặc UUID). Public chỉ thấy `PUBLISHED`; owner/admin xem được mọi status. **Tăng `viewCount`** — dedup Redis `post:view:{postId}:{user|ipHash}` TTL 30 phút. Response cache 15s.

**Auth:** Public

### POST /api/v1/posts

Tạo bài mới ở trạng thái `DRAFT`. `slug` tự sinh từ `title` nếu bỏ trống; `tagNames` tự tạo tag nếu chưa có.

**Auth:** Author/Admin · **Throttle:** 100 req/min

**Body (CreatePostDto):**
```json
{
  "title": "Building Scalable Realtime APIs with NestJS",
  "slug": "building-scalable-realtime-apis",
  "content": { "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "..." }] }] },
  "excerpt": "Short summary for feeds",
  "coverImage": "https://...",
  "categoryId": "category-uuid",
  "tagIds": ["tag-uuid"],
  "tagNames": ["NestJS", "Redis"],
  "level": "BASIC",
  "metaTitle": "SEO title",
  "metaDescription": "SEO description"
}
```

`content` bắt buộc là TipTap JSON document (`type === "doc"`). `level`: `BASIC | SERIES | LAB | ADVANCED`.

### PATCH /api/v1/posts/:id

Cập nhật bài (owner hoặc admin). Sửa bài `PUBLISHED` tạo revision; sửa bài `PENDING` tự rút về `DRAFT` (`withdrawnFromReview: true`).

**Auth:** Author/Admin (owner)

### DELETE /api/v1/posts/:id · POST /api/v1/posts/:id/restore

Soft-delete / khôi phục bài. **Auth:** Author/Admin

### POST /api/v1/posts/:id/submit · POST /api/v1/posts/:id/archive

Author gửi bài `DRAFT → PENDING` (admin nhận `POST_PENDING` notification) / lưu trữ. **Auth:** Author/Admin

### GET /api/v1/posts/my · GET /api/v1/posts/my/:id

Bài của chính mình (mọi status). **Auth:** Author/Admin

### GET /api/v1/posts/search

Full-text search public. **Auth:** Public

### GET /api/v1/posts/:slug/related

Bài liên quan (cùng category/tag, loại trừ bài hiện tại, cache theo slug). **Auth:** Public

### GET /api/v1/posts/:id/revisions · POST /api/v1/posts/:id/revisions/:version/restore

Lịch sử phiên bản (tối đa `POST_MAX_REVISIONS`, default 50) & khôi phục. **Auth:** owner/Admin

### GET /api/v1/posts/:id/moderation-logs

Lịch sử duyệt: `SUBMITTED`, `APPROVED`, `REJECTED`, `ARCHIVED`, `RESTORED`, `WITHDRAWN`, `PUBLISHED`. **Auth:** owner/Admin

### Preview (bài chưa publish)

- `GET /api/v1/posts/:id/preview` — owner/admin, không tăng viewCount
- `POST /api/v1/posts/:id/preview-token` → `GET /api/v1/posts/preview/:token` — signed HMAC token cho reviewer

### GET /api/v1/posts/sitemap.xml

SEO sitemap XML. **Auth:** Public

### POST /api/v1/posts/:id/reactions · GET /api/v1/posts/:id/reactions/me · GET /api/v1/posts/:id/reactions/count

Reaction (like) bài viết. **Auth:** Auth cho POST/me

## 15. Admin Posts

Moderation queue — tất cả dưới `/api/v1/admin/posts`, **Admin only**.

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| GET | `/api/v1/admin/posts` | List tất cả bài mọi status (phân trang, filter status/author/search) |
| GET | `/api/v1/admin/posts/pending-count` | Số bài `PENDING` chờ duyệt (badge dashboard) |
| POST | `/api/v1/admin/posts/:id/publish` | Publish trực tiếp → author nhận `POST_APPROVED` + fan-out |
| POST | `/api/v1/admin/posts/:id/approve` | Duyệt `PENDING → PUBLISHED` |
| POST | `/api/v1/admin/posts/:id/reject` | Từ chối — **body:** `{ "reason": "..." }` (5–1000 ký tự, gửi cho author) |
| POST | `/api/v1/admin/posts/:id/schedule` | Hẹn giờ — **body:** `{ "scheduledAt": "2026-12-31T10:00:00.000Z" }` |
| POST | `/api/v1/admin/posts/:id/cancel-schedule` | Hủy lịch hẹn |

`publish`/`approve` đều gọi `notifyAfterApprove()` (in-app + email `POST_APPROVED`) rồi enqueue `post-published-fanout` job.

## 16. Categories & Tags

### GET /api/v1/categories · GET /api/v1/categories/:slug

List/chi tiết category (public). **Auth:** Public

**Admin (Admin only):**

| Method | Endpoint | Body |
|--------|----------|------|
| POST | `/api/v1/admin/categories` | `{ "name", "slug"?, "description"?, "color"?, "icon"? }` |
| PATCH | `/api/v1/admin/categories/:id` | Partial update |
| DELETE | `/api/v1/admin/categories/:id` | Xóa |

### GET /api/v1/tags · GET /api/v1/tags/popular · GET /api/v1/tags/:slug · POST /api/v1/tags

Tags public + author tạo tag (`{ "name", "slug"? }`). **Auth:** GET public, POST Auth.

**Admin (Admin only):** `PATCH /api/v1/admin/tags/:id`, `DELETE /api/v1/admin/tags/:id`.

### Follows & Subscribes (notification targeting)

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| POST/DELETE | `/api/v1/users/:id/follow` | Follow/unfollow user |
| GET | `/api/v1/users/:id/is-following`, `/api/v1/users/:id/followers`, `/api/v1/users/me/following` | Trạng thái & lists |
| POST/DELETE | `/api/v1/categories/:id/follow` | Follow category (nhận `NEW_POST_IN_CATEGORY`) |
| POST/DELETE | `/api/v1/categories/:id/subscribe` | Alias của follow |
| GET | `/api/v1/categories/:id/is-following`, `/is-subscribed`, `/api/v1/users/me/followed-categories` | Trạng thái |

## 17. Notifications

Hộp thư thông báo in-app + preferences + unsubscribe. Chi tiết fan-out xem [workflows.md](../03-CHUC-NANG/workflows.md) mục 3 (Comment fan-out) & 4 (Realtime).

### GET /api/v1/notifications

Danh sách thông báo. **Auth:** Auth · **Query:** `isRead` (bool), `offset`, `limit` (max 100, default 20).

**Response item (NotificationResponseDto):**
```json
{
  "id": "notif-uuid",
  "type": "NEW_COMMENT",
  "title": "Bình luận mới",
  "message": "...",
  "data": { "postId": "...", "postSlug": "...", "commentId": "..." },
  "isRead": false,
  "actor": { "id": "...", "fullName": "...", "avatarUrl": "..." },
  "created_at": "..."
}
```

Realtime: mỗi notification mới emit `new_notification` tới room `user:{id}` (Socket.io).

### GET /api/v1/notifications/unread-count

Badge count — cache Redis ngắn TTL, invalidate khi đọc/xóa.

### PATCH /api/v1/notifications/{id}/read · PATCH /api/v1/notifications/read-all · DELETE /api/v1/notifications/{id}

Quản lý trạng thái/xóa. **Auth:** Auth

### GET/PATCH /api/v1/notifications/preferences

Preferences per `NotificationType`. **PATCH body:** `{ "type": "NEW_COMMENT", "inAppEnabled": true, "emailEnabled": false }`. Lưu ý: `POST_APPROVED`/`POST_REJECTED` không cho tắt in-app.

### GET/POST /api/v1/notifications/unsubscribe?token=...

Public unsubscribe email bằng HMAC token (từ footer email) — set `emailEnabled=false`.

**Các type:** `NEW_COMMENT`, `REPLY`, `MENTION`, `NEW_POST_FROM_FOLLOWING`, `NEW_POST_IN_CATEGORY`, `POST_PENDING`, `POST_APPROVED`, `POST_REJECTED`, `SYSTEM`, `NEW_MESSAGE`.

## 18. Settings & Misc

### GET /api/v1/settings · GET /api/v1/settings/:key

Đọc settings public (`isPublic=true`). **Auth:** Public

### PUT /api/v1/admin/settings/:key

Cập nhật setting — **body:** `{ "value": any, "description"?, "isPublic"? }`. **Auth:** Admin only

### GET /api/v1/admin/manifest

Manifest modules hỗ trợ bởi API (cho Admin UI render menu). **Auth:** Admin

## 19. Series

Nhóm bài viết thành series (ví dụ: "Kubernetes từ Zero đến Pro"). Tác giả sắp xếp bài theo `order`; reader xem prev/next khi đọc.

### GET /api/v1/series

**Auth:** Public

**Query:** `offset` (default 0), `limit` (default 10)

```json
{ "items": [ { "id": "...", "title": "...", "slug": "...", "postCount": 5, "author": { "id": "...", "fullName": "..." } } ], "count": 3, "total": 3 }
```

### GET /api/v1/series/my

**Auth:** Bearer — ADMIN, AUTHOR. Trả danh sách series của user hiện tại.

### GET /api/v1/series/:slug

**Auth:** Public. Series detail kèm danh sách posts đã sắp xếp theo `order`.

```json
{
  "id": "9f1c...", "title": "Chinh Phục Kubernetes", "slug": "chinh-phuc-kubernetes",
  "description": "...", "coverImage": "https://...", "postCount": 2,
  "author": { "id": "...", "fullName": "Minh", "avatarUrl": "https://..." },
  "posts": [
    { "id": "...", "title": "Phần 1: Kiến trúc", "slug": "phan-1-kien-truc", "excerpt": "...", "coverImage": "...", "readingTime": 8, "order": 1, "publishedAt": "2025-01-10T..." }
  ]
}
```

### GET /api/v1/series/:slug/posts/:postSlug

**Auth:** Public. Reading progress — prev/next post trong series (cho nút "Bài trước / Bài tiếp").

```json
{
  "series": { "id": "...", "title": "...", "slug": "..." },
  "currentOrder": 2, "totalPosts": 5,
  "currentPost": { "title": "...", "slug": "...", "order": 2 },
  "prevPost": { "title": "Phần 1", "slug": "phan-1" },
  "nextPost": { "title": "Phần 3", "slug": "phan-3" },
  "posts": [ "...toàn bộ danh sách..." ]
}
```

`404` nếu post không thuộc series.

### POST /api/v1/series

**Auth:** Bearer — ADMIN, AUTHOR. `slug` tự sinh từ title nếu bỏ trống.

```json
{ "title": "Chinh Phục Kubernetes Từ Zero Đến Pro", "description": "...", "coverImage": "https://..." }
```

`title`: 3–200 ký tự. `slug`/`description`/`coverImage` optional.

### PATCH /api/v1/series/:id & DELETE /api/v1/series/:id

**Auth:** Bearer — ADMIN, AUTHOR (owner hoặc admin). Body update = partial của create DTO.

### POST /api/v1/series/:id/posts

Thêm post vào series.

```json
{ "postId": "c3f68744-8d48-43bf-939e-4e6ad9d7e35b", "order": 1 }
```

`postId` UUID bắt buộc, `order` optional (mặc định thứ tự tiếp theo).

### DELETE /api/v1/series/:id/posts/:postId

Gỡ post khỏi series (không xóa post).

### PATCH /api/v1/series/:id/posts/reorder

Sắp xếp lại toàn bộ posts — body là **mảng UUID theo thứ tự mong muốn**:

```json
{ "orderedPostIds": ["uuid-1", "uuid-2", "uuid-3"] }
```

Alias tương đương: `PUT /api/v1/series/:id/reorder`, `PATCH /api/v1/series/:id/reorder` (cả hai nhận `orderedPostIds` hoặc `postIds`).

## 20. Chat (1-on-1)

Chat trực tiếp 1-1 giữa users — REST làm HTTP fallback, realtime chính qua Socket.io (`new_message` tới room `conversation:{id}` + notification `NEW_MESSAGE` cho người nhận).

**Auth:** tất cả endpoint yêu cầu Bearer token.

### GET /api/v1/chat/conversations

Danh sách hội thoại của user hiện tại:

```json
[
  {
    "id": "...", "lastMessageAt": "2025-01-15T10:00:00Z", "createdAt": "...",
    "otherParticipant": { "id": "...", "fullName": "Lan", "avatarUrl": "..." },
    "lastMessage": { "id": "...", "content": "Ok bạn", "senderId": "...", "createdAt": "...", "isRead": true },
    "unreadCount": 2
  }
]
```

### POST /api/v1/chat/conversations

Find-or-create hội thoại 1-1 với user khác (gọi lại không tạo trùng):

```json
{ "participantId": "c3f68744-8d48-43bf-939e-4e6ad9d7e35b" }
```

### GET /api/v1/chat/conversations/:id/messages

**Query:** `offset` (0), `limit` (1–100, default 50). Trả messages **mới nhất trước** từ DB nhưng response `items` đảo về chronological (cũ → mới).

```json
{ "items": [ { "id": "...", "conversationId": "...", "content": "...", "isRead": false, "createdAt": "...", "sender": { "id": "...", "fullName": "...", "avatarUrl": "..." } } ], "total": 120 }
```

### POST /api/v1/chat/conversations/:id/messages

**Throttle:** 30 req/phút. HTTP fallback — cách chính là emit qua Socket.io.

```json
{ "content": "Hello! I have a question about your post." }
```

`content` ≤ 5000 ký tự. Response: message entity; đồng thời emit `new_message` realtime + tạo notification `NEW_MESSAGE` cho participant còn lại (preview 60 ký tự).

### PATCH /api/v1/chat/conversations/:id/read

Đánh dấu tất cả messages trong conversation là đã đọc → `{ "success": true }`.

## 21. Dashboard & Authors

### GET /api/v1/dashboard/stats

**Auth:** Bearer — ADMIN, AUTHOR. Cache Redis 30s.

- **ADMIN** → global stats:

```json
{ "totalUsers": 120, "totalPosts": 340, "publishedPosts": 280, "pendingPosts": 12, "draftPosts": 48, "totalCategories": 8, "totalTags": 45, "totalViews": 152000, "totalComments": 3200, "totalReactions": 8900 }
```

- **AUTHOR** → stats của riêng mình (không có `totalUsers`/`totalCategories`/`totalTags`).

### GET /api/v1/dashboard/top-posts

**Auth:** Bearer — ADMIN, AUTHOR. **Query:** `limit` (default 5).

Trả top posts `PUBLISHED` theo `viewCount` desc, kèm `author` + `category`.

### GET /api/v1/authors/:identifier

**Auth:** Public. `identifier` = author UUID **hoặc** username.

**Query:** `offset` (0), `limit` (10) — phân trang danh sách bài `PUBLISHED` của tác giả.

```json
{
  "author": {
    "id": "...", "username": "minh-dev", "first_name": "Minh", "last_name": "Nguyen",
    "fullName": "Minh Nguyen", "avatar": "https://...", "bio": "...", "headline": "...",
    "socialLinks": {}, "postCount": 24
  },
  "posts": { "items": [ "..." ], "count": 10 }
}
```

`limit` bị clamp về 1–50; chỉ trả posts `PUBLISHED` của tác giả active.

## Rate Limiting

| Endpoint | Limit | Per |
|----------|-------|-----|
| `/api/v1/auth/sign-up` | 5/hour | IP |
| `/api/v1/auth/sign-in` | 10/minute | IP |
| `/api/v1/auth/refresh` | 20/minute | Token |
| Public endpoints | 100/minute | IP |
| Authenticated endpoints | 1000/minute | User |

## Tài liệu liên quan

- [API Overview](README.md)
- [Endpoint Index](endpoint-index.md) — index đầy đủ mọi endpoint generate từ OpenAPI
- [Workflows](../03-CHUC-NANG/workflows.md) — luồng nghiệp vụ đầu-cuối
- [Response Contract](response-contract.md)
- [Swagger & Postman](swagger-postman.md)

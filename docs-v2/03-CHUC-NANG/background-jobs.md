# Background Jobs

Xử lý tác vụ nền với BullMQ và Redis.

## Tổng quan

Queue module xử lý các tác vụ bất đồng bộ:

- Email queue
- Image processing queue
- Notification queue
- Scheduled content source refresh
- Job monitoring
- Retry with backoff
- Failed job handling

## Architecture

```mermaid
sequenceDiagram
    participant Service
    participant QueueService
    participant Redis
    participant Worker
    participant External
    participant Database

    Service->>QueueService: Add job
    QueueService->>Redis: RPUSH queue
    Redis-->>QueueService: Job ID
    QueueService-->>Service: Job added

    Note over Worker,Redis: Worker polls queue

    Worker->>Redis: LPOP job
    Redis-->>Worker: Job data
    Worker->>Worker: Process job
    Worker->>External: Execute task
    External-->>Worker: Result
    Worker->>Database: Update status
    Worker->>Redis: Mark complete
```

## BullMQ Setup

### Queue Configuration

```typescript
@Injectable()
export class QueueService {
  private emailQueue: Queue;
  private imageQueue: Queue;
  private notificationQueue: Queue;

  constructor(private configService: ConfigService) {
    const connection = {
      host: this.configService.get('REDIS_HOST'),
      port: this.configService.get('REDIS_PORT'),
      password: this.configService.get('REDIS_PASSWORD'),
    };

    this.emailQueue = new Queue('email', { connection });
    this.imageQueue = new Queue('image', { connection });
    this.notificationQueue = new Queue('notification', { connection });
  }

  async addEmailJob(data: EmailJobData) {
    return this.emailQueue.add('send-email', data, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 100,
      removeOnFail: 50,
    });
  }
}
```

### Worker Configuration

```typescript
@Processor('email')
export class EmailProcessor {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(private mailService: MailService) {}

  @Process('send-email')
  async handle(job: Job<EmailJobData>) {
    this.logger.log(`Processing email job ${job.id}`);

    try {
      await this.mailService.send(job.data);
      this.logger.log(`Email sent successfully to ${job.data.to}`);
    } catch (error) {
      this.logger.error(`Failed to send email: ${error.message}`);
      throw error;  // BullMQ will retry
    }
  }

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.log(`Processing job ${job.id} of type ${job.name}`);
  }

  @OnQueueCompleted()
  onCompleted(job: Job, result: any) {
    this.logger.log(`Completed job ${job.id}`);
  }

  @OnQueueFailed()
  onFailed(job: Job, error: Error) {
    this.logger.error(`Failed job ${job.id}: ${error.message}`);
  }
}
```

## Scheduled content source refresh

The admin API can manage content sources and five-field cron schedules through
`/api/v1/admin/content-sources`. Scheduled jobs refresh article metadata and place matching
items in the review list; they never fetch full article bodies automatically.

For Viblo, search and filters operate on the latest entries from its public RSS
feed (up to 40 entries); supported filters include keyword, author, and
publication date. Full content is fetched only by the explicit
`POST /api/v1/admin/content-sources/viblo/import` confirmation endpoint. Imported items can
then be converted to local `DRAFT` posts by an admin. Viblo's `/search` path is
disallowed by its `robots.txt`, so the integration does not scrape that route.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/admin/content-sources/viblo/search` | Preview RSS articles using `q`, `author`, `publishedAfter`, `publishedBefore`, `offset`, and `limit`. |
| `POST /api/v1/admin/content-sources/viblo/import` | Confirm a selected article and fetch its full content into the review area. |
| `GET /api/v1/admin/content-sources/articles` | List discovered/imported articles; filter by status and pagination. |
| `POST /api/v1/admin/content-sources/articles/:articleId/create-draft` | Convert an imported article into a local `DRAFT`, retaining its source link. |
| `POST /api/v1/admin/content-sources/:id/refresh` | Queue an on-demand metadata refresh for a configured source. |
| `GET/POST/PATCH/DELETE /api/v1/admin/content-sources` | Manage sources and their optional cron schedules. |

## Queue Types

### 1. Email Queue

**Purpose:** Gửi email (transactional, marketing)

**Job Data:**
```typescript
interface EmailJobData {
  to: string;
  subject: string;
  template: string;
  context: Record<string, any>;
  attachments?: Attachment[];
}
```

**Example:**
```typescript
await queueService.addEmailJob({
  to: 'user@example.com',
  subject: 'Welcome to Our App',
  template: 'welcome',
  context: { name: 'John' },
});
```

### 2. Image Processing Queue

**Purpose:** Xử lý ảnh (resize, compress, watermark)

**Job Data:**
```typescript
interface ImageJobData {
  mediaFileId: string;
  operations: {
    resize?: { width: number; height: number };
    compress?: { quality: number };
    watermark?: { text: string };
  };
}
```

**Example:**
```typescript
await queueService.addImageJob({
  mediaFileId: 'media-uuid',
  operations: {
    resize: { width: 800, height: 600 },
    compress: { quality: 80 },
  },
});
```

### 3. Notification Queue

**Purpose:** Gửi thông báo (push, in-app, SMS)

**Job Data:**
```typescript
interface NotificationJobData {
  userId: string;
  type: 'push' | 'in-app' | 'sms';
  title: string;
  body: string;
  data?: Record<string, any>;
}
```

**Example:**
```typescript
await queueService.addNotificationJob({
  userId: 'user-uuid',
  type: 'push',
  title: 'New Message',
  body: 'You have a new message',
  data: { messageId: 'msg-123' },
});
```

**Blog Fan-out & Cleanup Jobs (`notification-queue`):**
- `post-published-fanout`: Enqueued **after** the publish/approve DB transaction commits (only on the first publish of a post when `publishedAt` was previously null). Queries author followers (`NEW_POST_FROM_FOLLOWING`, in-app + email) and category subscribers (`NEW_POST_IN_CATEGORY`, in-app only, excluding author and already-notified followers) in batches of 500 via `NotificationsService.createMany`.
- `cleanup-old-notifications`: Scheduled daily (`0 3 * * *`) to delete read notifications (`isRead = true`) older than `NOTIFICATION_RETENTION_DAYS` days (default `30`, `0` disables).

## Endpoints

### GET /api/v1/admin/queues/:name/status

Lấy thống kê queue.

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

Lấy chi tiết job.

**Params:**
- `name`: Queue name
- `jobId`: Job ID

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
    "opts": {
      "attempts": 3,
      "delay": 0
    },
    "progress": 100,
    "attemptsMade": 1,
    "failedReason": null,
    "processedOn": 1696944000000,
    "finishedOn": 1696944050000
  }
}
```

**Auth:** Admin or Internal

## Configuration

### Environment Variables

```env
# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# Queue Configuration
QUEUE_DEFAULT_ATTEMPTS=3
QUEUE_DEFAULT_BACKOFF_DELAY=2000
QUEUE_REMOVE_ON_COMPLETE=100
QUEUE_REMOVE_ON_FAIL=50
```

### Redis Setup

Dùng Redis cho queue storage:

```yaml
# docker-compose.dev.yml
redis:
  image: redis:7-alpine
  ports:
    - "6379:6379"
  volumes:
    - redis_data:/data
  healthcheck:
    test: ["CMD", "redis-cli", "ping"]
    interval: 10s
    timeout: 5s
    retries: 5
```

## Job Options

### Retry Strategy

```typescript
{
  attempts: 3,  // Số lần retry
  backoff: {
    type: 'exponential',  // hoặc 'fixed'
    delay: 2000,  // Delay ban đầu (ms)
  },
}
```

### Backoff Types

| Type | Description | Delay Pattern |
|------|-------------|--------------|
| `fixed` | Fixed delay | 2000ms, 2000ms, 2000ms |
| `exponential` | Exponential | 2000ms, 4000ms, 8000ms |

### Retention Policy

```typescript
{
  removeOnComplete: 100,  // Giữ 100 job completed
  removeOnFail: 50,       // Giữ 50 job failed
}
```

## Monitoring

### Bull Board Dashboard (UI giám sát queue)

Hệ thống tích hợp **Bull Board** (`@bull-board/nestjs` + `@bull-board/express`) — dashboard web trực quan cho BullMQ, thay thế hoàn toàn việc query thủ công qua API.

#### Truy cập

| Môi trường | URL |
|---|---|
| Development | `http://localhost:3000/queues-ui` |
| Production | `https://<api-domain>/queues-ui` |

> Route **không** nằm dưới `/api/v1` — được exclude khỏi global prefix trong `main.ts`.

#### Xác thực

Bull Board **bắt buộc admin** qua `BullBoardAuthMiddleware` (`src/modules/queue/middleware/bull-board-auth.middleware.ts`):

- Chấp nhận `access_token` cookie (dùng chung phiên đăng nhập admin UI — cookie scope theo domain, không theo port) **hoặc** `Authorization: Bearer <admin_access_token>`
- Verify JWT HS256 bằng `jwt.accessTokenSecret` → tra `users.role_id → user_roles.name` → yêu cầu `Admin` + `isActive`
- Chưa login → `401`; user không phải admin → `403`

#### Tính năng UI

- **Tổng quan từng queue**: `email-queue`, `image-queue`, `notification-queue`, `content-source-queue` — số job theo trạng thái: `waiting`, `active`, `completed`, `failed`, `delayed`, `prioritized`
- **Job list**: lọc theo trạng thái, tìm theo job name/id, xem payload (`data`), `attemptsMade`, `failedReason`, timestamps (`processedOn`, `finishedOn`)
- **Hành động**: Retry job failed, xóa job, clean jobs theo trạng thái + grace time, pause/resume queue, promote delayed jobs, xem job logs
- **Job schedulers**: xem repeatable jobs (vd `cleanup-old-notifications`, `overdue-scheduled-posts-scan`) và chạy thủ công
- **Metrics**: charts cho queue depth theo thời gian (nếu bật metrics module)

#### Cấu hình trong code

```typescript
// src/modules/queue/queue.module.ts
BullBoardModule.forRoot({
  route: 'queues-ui',
  adapter: ExpressAdapter,
  middleware: [BullBoardAuthMiddleware],
}),
BullBoardModule.forFeature(
  { name: 'email-queue', adapter: BullMQAdapter },
  { name: 'image-queue', adapter: BullMQAdapter },
  { name: 'notification-queue', adapter: BullMQAdapter },
),
```

Queue `content-source-queue` được đăng ký riêng trong `content-sources.module.ts` qua `BullBoardModule.forFeature`.

#### Build / cài đặt

Packages đã khai báo trong `package.json`:

```bash
npm install   # cài @bull-board/nestjs@9.14.0 + @bull-board/express@9.14.0
```

> **Lưu ý Docker dev**: container mount source nhưng `node_modules` là anonymous volume → sau khi `npm install` trên host cần cài lại trong container:
> ```bash
> docker exec -u root nestjs_blog_technical-api-1 sh -c "cd /usr/src/app && npm install"
> ```
> Nếu `docker compose down -v` (xóa volume) thì chạy lại lệnh trên hoặc rebuild image.

#### API endpoints đi kèm (không qua UI)

- `GET /api/v1/admin/queues/:name/status` — đếm job theo trạng thái (cho admin UI custom)
- `GET /api/v1/admin/queues/:name/jobs/:jobId` — chi tiết 1 job

Bull Board UI gọi nội bộ `GET /queues-ui/api/queues`, `/queues-ui/api/queues/:name/jobs`... — cùng dữ liệu, nhiều tính năng hơn (list/retry/clean).

### Metrics

Queue metrics cho Prometheus:

```typescript
@OnQueueCompleted()
onCompleted(job: Job) {
  this.metricsService.increment('queue_job_completed', {
    queue: job.queueName,
    job: job.name,
  });
}

@OnQueueFailed()
onFailed(job: Job, error: Error) {
  this.metricsService.increment('queue_job_failed', {
    queue: job.queueName,
    job: job.name,
    error: error.name,
  });
}
```

## Best Practices

### 1. Idempotency

Jobs nên idempotent - chạy nhiều lần không gây side effect:

```typescript
@Process('send-email')
async handle(job: Job<EmailJobData>) {
  const { idempotencyKey } = job.data;

  // Check if already processed
  const processed = await this.redis.get(`email:${idempotencyKey}`);
  if (processed) {
    this.logger.log(`Email already sent: ${idempotencyKey}`);
    return;
  }

  // Process job
  await this.mailService.send(job.data);

  // Mark as processed
  await this.redis.setex(`email:${idempotencyKey}`, 86400, '1');
}
```

### 2. Error Handling

Handle errors gracefully:

```typescript
@Process('process-image')
async handle(job: Job<ImageJobData>) {
  try {
    const result = await this.imageService.process(job.data);
    return result;
  } catch (error) {
    if (error instanceof TemporaryError) {
      // Retry job
      throw error;
    } else if (error instanceof PermanentError) {
      // Don't retry, mark as failed
      this.logger.error(`Permanent error: ${error.message}`);
      return { error: error.message };
    }
    throw error;
  }
}
```

### 3. Progress Updates

Report progress for long-running jobs:

```typescript
@Process('process-video')
async handle(job: Job<VideoJobData>) {
  const totalFrames = 1000;

  for (let i = 0; i < totalFrames; i++) {
    await this.processFrame(i);
    job.updateProgress((i / totalFrames) * 100);
  }
}
```

### 4. Job Priorities

Assign priorities for important jobs:

```typescript
await queue.add('send-email', data, {
  priority: 1,  // 1 = highest, 10 = lowest
});
```

## Troubleshooting

### Jobs not processing

**Check:**
- Redis connection
- Worker is running
- Queue is not paused
- Job has valid data

### Jobs failing repeatedly

**Check:**
- Job data validity
- External service availability
- Retry configuration
- Error logs

### Redis memory full

**Solution:**
- Set `maxmemory-policy` in Redis
- Reduce `removeOnComplete`/`removeOnFail`
- Use Redis clustering

### High latency

**Optimize:**
- Increase worker concurrency
- Use job priorities
- Optimize job processing
- Use Redis persistence wisely

## Testing

### Unit Tests

```typescript
describe('EmailProcessor', () => {
  let processor: EmailProcessor;
  let mailService: MailService;

  beforeEach(() => {
    mailService = createMockMailService();
    processor = new EmailProcessor(mailService);
  });

  it('should send email successfully', async () => {
    const job = createMockJob({
      to: 'test@example.com',
      subject: 'Test',
      template: 'test',
    });

    await processor.handle(job);

    expect(mailService.send).toHaveBeenCalledWith(job.data);
  });

  it('should retry on failure', async () => {
    mailService.send.mockRejectedValue(new Error('SMTP error'));

    const job = createMockJob({ ...data });

    await expect(processor.handle(job)).rejects.toThrow();
    expect(job.opts.attempts).toBeGreaterThan(1);
  });
});
```

## Audit Events

Queue events được ghi log:

- `queue.job_added` - Job added to queue
- `queue.job_completed` - Job completed successfully
- `queue.job_failed` - Job failed after retries
- `queue.job_retried` - Job retried

## Tài liệu liên quan

- [Configuration](../05-CAU-HINH/environment-variables.md)
- [Observability - Monitoring](../06-OBSERVABILITY/monitoring.md)
- [BullMQ Documentation](https://docs.bullmq.io/)

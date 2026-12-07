# Tóm tắt Tài liệu Kỹ thuật (Tiếng Việt)

Tài liệu `docs-v2/` được tổ chức theo 5 cấp:

| Cấp | Thư mục | Mô tả |
|---|---|---|
| **01-BUILD-DEPLOY** | Build, local dev, Docker, CI/CD, production |
| **02-CODE-CHUC-NANG** | Kiến trúc hệ thống, module management |
| **03-CHUC-NANG** | Chức năng nghiệp vụ (auth, background jobs, realtime, workflows, gap-analysis) |
| **04-API** | Tổng quan + Swagger + Postman (README), API reference chi tiết 21 sections |
| **05-CAU-HINH** | Env vars, feature flags, third-party |
| **06-OBSERVABILITY** | Metrics, monitoring, logging, auditing (gom) |

## File chính trong mỗi cấp

- **01-BUILD-DEPLOY**: README, local-development, docker-setup, production-deploy, ci-cd-pipeline, troubleshooting-docker-rebuild
- **02-CODE-CHUC-NANG**: README, architecture, module-management
- **03-CHUC-NANG**: README, authentication, user-management, file-upload, background-jobs, realtime, domain-modules, workflows, gap-analysis
- **04-API**: README (Swagger + Postman gom), api-reference
- **05-CAU-HINH**: README, environment-variables, feature-flags, third-party-integration
- **06-OBSERVABILITY**: README (dashboards + links), metrics, monitoring

## Điểm nhấn

- **API**: 21 sections trong `api-reference.md` (posts, admin posts, categories/tags, notifications, series, chat, dashboard, authors, settings)
- **Realtime**: `realtime.md` — rooms, events, sequence, test Postman/UI
- **Monitoring**: `monitoring.md` — hướng dẫn đọc thông số (queue, DB, noti, realtime)
- **Background Jobs**: `background-jobs.md` — 4 queues, Bull Board UI `/queues-ui`
- **Postman**: Collection được nhóm theo audience (Public / Client / Author / Admin) — tham khảo `POSTMAN_GUIDE.md`

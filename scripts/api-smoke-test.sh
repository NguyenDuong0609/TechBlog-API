#!/usr/bin/env bash
# Smoke test API sau khi reset/rebuild Docker.
# Yêu cầu: bash (Git Bash / WSL), curl. Chạy: bash scripts/api-smoke-test.sh
#
# Credentials seed (user.seed.ts):
#   admin@example.com  / ExamplePass123!   (Admin)
#   author_test@example.com / Password123! (Author)
#   client: sign-up mới hoặc dùng user đã có
set -u

BASE="${API_BASE_URL:-http://localhost:3000}"
API="$BASE/api/v1"
PASS=0; FAIL=0; FAILED_NAMES=()

ok()  { PASS=$((PASS+1)); printf '  PASS %s\n' "$1"; }
bad() { FAIL=$((FAIL+1)); FAILED_NAMES+=("$1"); printf '  FAIL %s :: %s\n' "$1" "$2"; }

# req <name> <expected_substring_or_HTTP_code> <curl args...>
req() {
  local name="$1"; shift
  local out code body
  out=$(curl -s -m 15 -w $'\n%{http_code}' "$@")
  code=$(printf '%s' "$out" | tail -n1)
  body=$(printf '%s' "$out" | sed '$d')
  case "$code" in 200|201|204) ok "$name ($code)";; *) bad "$name ($code)" "$(printf '%s' "$body" | head -c 120)";; esac
}

echo "== 1. Cho API san sang (toi da 180s) =="
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$BASE/health/ready" || true)
  [ "$code" = "200" ] && { echo "  API ready sau ${i}x3s"; break; }
  sleep 3
done
[ "${code:-}" != "200" ] && { echo "  API khong ready - kiem tra: docker compose logs api migrate"; exit 1; }

echo "== 2. Auth: lay token 3 roles =="
sign_in() { curl -s -m 15 "$API/auth/sign-in" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}"; }

ATOKEN=$(sign_in admin@example.com 'ExamplePass123!' | grep -o '"access_token":"[^"]*"' | head -1 | cut -d'"' -f4)
UTOKEN=$(sign_in author_test@example.com 'Password123!' | grep -o '"access_token":"[^"]*"' | head -1 | cut -d'"' -f4)
sleep 2 # tranh rate-limit 10 req/min cho auth endpoints
CTOKEN=$(curl -s -m 15 "$API/auth/sign-up" -H 'Content-Type: application/json' \
  -d "{\"first_name\":\"Smoke\",\"last_name\":\"Test\",\"email\":\"smoke$RANDOM@test.dev\",\"password\":\"Password123!\"}" \
  | grep -o '"access_token":"[^"]*"' | head -1 | cut -d'"' -f4)
# fallback: client1 da ton tai tu cac lan test truoc
[ -z "$CTOKEN" ] && CTOKEN=$(sign_in client1@test.dev 'Password123!' | grep -o '"access_token":"[^"]*"' | head -1 | cut -d'"' -f4)

AA="Authorization: Bearer $ATOKEN"; UA="Authorization: Bearer $UTOKEN"; CA="Authorization: Bearer $CTOKEN"
[ -z "$ATOKEN" ] && { echo "  Khong lay duoc admin token - kiem tra seed da chay (docker logs migrate)"; exit 1; }
echo "  admin=${#ATOKEN} author=${#UTOKEN} client=${#CTOKEN} (do dai token)"

echo "== 3. PUBLIC endpoints =="
req "GET /posts"            "$API/posts?limit=2"
req "GET /posts/search?q="  "$API/posts/search?q=test&limit=2"
req "GET /categories"       "$API/categories"
req "GET /tags"             "$API/tags"
req "GET /tags/popular"     "$API/tags/popular"
req "GET /series"           "$API/series"
req "GET /settings"         "$API/settings"
req "GET /posts/sitemap.xml" "$API/posts/sitemap.xml"
req "GET /health/ready"     "$BASE/health/ready"
req "GET /metrics"          "$BASE/metrics"
SLUG=$(curl -s -m 15 "$API/posts?limit=1" | grep -o '"slug":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$SLUG" ] && req "GET /posts/:slug" "$API/posts/$SLUG"

echo "== 4. CLIENT endpoints =="
req "GET /users/me"              "$API/users/me" -H "$CA"
req "GET /notifications"         "$API/notifications?limit=2" -H "$CA"
req "GET /notifications/prefs"   "$API/notifications/preferences" -H "$CA"
req "GET /chat/conversations"    "$API/chat/conversations" -H "$CA"
req "GET /users/me/following"    "$API/users/me/following" -H "$CA"
req "GET /csrf-token"            "$API/auth/csrf-token"

echo "== 5. AUTHOR endpoints =="
req "GET /posts/my"          "$API/posts/my?limit=2" -H "$UA"
req "GET /series/my"         "$API/series/my" -H "$UA"
req "GET /dashboard/stats"   "$API/dashboard/stats" -H "$UA"
req "GET /dashboard/top"     "$API/dashboard/top-posts" -H "$UA"

CAT=$(curl -s -m 15 "$API/categories?limit=1" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
if [ -n "$CAT" ] && [ -n "$UTOKEN" ]; then
  curl -s -m 15 "$API/posts" -H "$UA" -H 'Content-Type: application/json' \
    -d "{\"title\":\"Smoke Post\",\"content\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"smoke\"}]}]},\"categoryId\":\"$CAT\",\"excerpt\":\"smoke\"}" > /tmp/smoke-post.json
  PID=$(grep -o '"id":"[^"]*"' /tmp/smoke-post.json | head -1 | cut -d'"' -f4)
  [ -n "$PID" ] && {
    req "GET /posts/my/:id"     "$API/posts/my/$PID" -H "$UA"
    req "POST /posts/:id/submit" -X POST "$API/posts/$PID/submit" -H "$UA"
    req "GET /posts/:id/revisions" "$API/posts/$PID/revisions" -H "$UA"
    req "GET /posts/:id/mod-logs"  "$API/posts/$PID/moderation-logs" -H "$UA"
    # approve bang admin -> published
    req "POST /admin/posts/:id/approve" -X POST "$API/admin/posts/$PID/approve" -H "$AA" -H 'Content-Type: application/json' -d '{}'
    req "GET /posts/:slug public"  "$API/posts/smoke-post" 
  }
fi

echo "== 6. ADMIN endpoints =="
req "GET /admin/users"          "$API/admin/users?limit=2" -H "$AA"
req "GET /admin/posts"          "$API/admin/posts?limit=2" -H "$AA"
req "GET /admin/posts/pending"  "$API/admin/posts/pending-count" -H "$AA"
req "GET /admin/audit/events"   "$API/admin/audit/events?limit=2" -H "$AA"
req "GET /admin/queues/status"  "$API/admin/queues/email-queue/status" -H "$AA"
req "GET /admin/content-sources" "$API/admin/content-sources" -H "$AA"
req "GET /admin/permissions"    "$API/admin/permissions" -H "$AA"
req "GET /admin/user-roles"     "$API/admin/user-roles" -H "$AA"
req "POST /admin/categories"    -X POST "$API/admin/categories" -H "$AA" -H 'Content-Type: application/json' -d "{\"name\":\"SmokeCat$RANDOM\",\"slug\":\"smokecat$RANDOM\"}"
req "POST /admin/topics"        -X POST "$API/admin/topics" -H "$AA" -H 'Content-Type: application/json' -d "{\"name\":\"SmokeTopic$RANDOM\"}"
req "PUT /admin/settings/:key"  -X PUT "$API/admin/settings/smoke.test" -H "$AA" -H 'Content-Type: application/json' -d '{"value":"ok"}'
req "GET /queues-ui (BullMQ)"   "$BASE/queues-ui" -H "$AA"
req "GET /queues-ui/api/queues" "$BASE/queues-ui/api/queues" -H "$AA"

echo "== 7. CLIENT social (tren post public) =="
if [ -n "${PID:-}" ]; then
  req "POST comment"   -X POST "$API/comments/posts/$PID" -H "$CA" -H 'Content-Type: application/json' -d '{"content":"smoke comment"}'
  req "GET comment tree (public)" "$API/comments/posts/$PID/tree"
  req "POST reaction"  -X POST "$API/posts/$PID/reactions" -H "$CA" -H 'Content-Type: application/json' -d '{"type":"like"}'
  req "GET reaction count" "$API/posts/$PID/reactions/count"
fi
# chat conversation client -> author
AID=$(curl -s -m 15 "$API/users/me" -H "$UA" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
if [ -n "$AID" ] && [ -n "$CA" ]; then
  curl -s -m 15 "$API/chat/conversations" -H "$CA" -H 'Content-Type: application/json' -d "{\"participantId\":\"$AID\"}" > /dev/null
  # lay conversation id tu GET list (shape on dinh: data[0].id)
  CID=$(curl -s -m 15 "$API/chat/conversations" -H "$CA" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
  [ -n "$CID" ] && {
    req "POST chat message" -X POST "$API/chat/conversations/$CID/messages" -H "$CA" -H 'Content-Type: application/json' -d '{"content":"smoke"}'
    req "GET chat messages"  "$API/chat/conversations/$CID/messages" -H "$CA"
    req "PATCH chat read"    -X PATCH "$API/chat/conversations/$CID/read" -H "$CA"
  }
fi

echo
echo "================ KET QUA: PASS=$PASS FAIL=$FAIL ================"
if [ "$FAIL" -gt 0 ]; then
  printf 'Failed: %s\n' "${FAILED_NAMES[@]}"
  exit 1
fi
echo "Tat ca API hoat dong dung."

#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="/home/aryan/personal-work/ppp-killer"
cd "$REPO_DIR"

# Load Neon DATABASE_URL & REVALIDATE_SECRET
if [ -f "$REPO_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_DIR/.env"
  set +a
fi

export TZ="Asia/Kolkata"
export APP_URL="${APP_URL:-https://ppp-killer-ecsj.vercel.app}"

LOCAL_STORES=(
  primeabgb
  mdcomputers
  pcstudio
  sclgaming
  theitdepot
  gamesncomps
  varietyinfotech
)

echo "[$(date -Is)] Starting parallel India-IP scrape for ${#LOCAL_STORES[@]} stores..."

PIDS=()
for store in "${LOCAL_STORES[@]}"; do
  pnpm scrape --store "$store" --no-revalidate &
  PIDS+=($!)
done

FAILURES=0
for pid in "${PIDS[@]}"; do
  if ! wait "$pid"; then
    FAILURES=$((FAILURES + 1))
  fi
done

if [ -n "${APP_URL:-}" ] && [ -n "${REVALIDATE_SECRET:-}" ]; then
  echo "[$(date -Is)] Revalidating Vercel catalog & prices cache..."
  curl -fsS -X POST "${APP_URL%/}/api/revalidate" \
    -H "Authorization: Bearer ${REVALIDATE_SECRET}" \
    -H "Content-Type: application/json" \
    -d '{"tags":["catalog","prices"]}' || true
  echo ""
fi

echo "[$(date -Is)] India-IP scrape completed (store failures: $FAILURES)."
exit 0

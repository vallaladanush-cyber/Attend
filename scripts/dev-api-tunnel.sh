#!/usr/bin/env bash
# Wait for local uvicorn, then expose it on a public HTTPS URL (Cloudflare quick tunnel).
# Writes apps/mobile/.env so Expo Go on any Wi-Fi / cellular can log in.
# --hold: keep running (used by npm run dev). Ctrl+C tears the tunnel down.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/apps/mobile/.env"
LOG="$ROOT/.attend-api-tunnel.log"
READY="$ROOT/.attend-api-tunnel.ready"
HOLD=0
[[ "${1:-}" == "--hold" ]] && HOLD=1

if [[ "${SKIP_API_TUNNEL:-}" == "1" ]]; then
  echo "SKIP_API_TUNNEL=1 — not opening a public API tunnel"
  if [[ "$HOLD" -eq 1 ]]; then
    while true; do sleep 3600; done
  fi
  exit 0
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Install cloudflared: brew install cloudflared" >&2
  exit 1
fi

echo "Waiting for backend on :8000..."
BACKEND_UP=0
for _ in $(seq 1 60); do
  if curl -sf --max-time 2 http://127.0.0.1:8000/health >/dev/null; then
    BACKEND_UP=1
    break
  fi
  sleep 1
done
if [[ "$BACKEND_UP" -ne 1 ]]; then
  echo "Backend did not become ready on :8000" >&2
  exit 1
fi

pkill -f "cloudflared tunnel --url http://127.0.0.1:8000" 2>/dev/null || true
rm -f "$LOG" "$READY"
cloudflared tunnel --url http://127.0.0.1:8000 --no-autoupdate >"$LOG" 2>&1 &
CF_PID=$!

cleanup() {
  kill "$CF_PID" 2>/dev/null || true
  pkill -f "cloudflared tunnel --url http://127.0.0.1:8000" 2>/dev/null || true
  rm -f "$READY"
}
trap cleanup EXIT INT TERM

URL=""
for _ in $(seq 1 40); do
  if ! kill -0 "$CF_PID" 2>/dev/null; then
    echo "cloudflared exited. See $LOG" >&2
    exit 1
  fi
  URL="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | head -1 || true)"
  if [[ -n "$URL" ]]; then
    break
  fi
  sleep 1
done

if [[ -z "$URL" ]]; then
  echo "Could not read Cloudflare tunnel URL. See $LOG" >&2
  exit 1
fi

# Cloudflare WARP on this Mac often cannot resolve *.trycloudflare.com (HTTP 000).
# The connector is still live; phones on cellular/Wi-Fi can use the URL.
echo "Waiting for cloudflared to register $URL ..."
REGISTERED=0
for _ in $(seq 1 30); do
  if ! kill -0 "$CF_PID" 2>/dev/null; then
    echo "cloudflared exited. See $LOG" >&2
    exit 1
  fi
  if grep -q "Registered tunnel connection" "$LOG" 2>/dev/null; then
    REGISTERED=1
    break
  fi
  sleep 1
done
if [[ "$REGISTERED" -ne 1 ]]; then
  echo "cloudflared did not register a tunnel connection. See $LOG" >&2
  exit 1
fi
if ! curl -sf --max-time 2 http://127.0.0.1:8000/health >/dev/null; then
  echo "Backend on :8000 dropped while the tunnel was starting" >&2
  exit 1
fi

printf '# Public tunnel to this Mac'\''s backend (any Wi-Fi / cellular).\nEXPO_PUBLIC_API_URL=%s\n' "$URL" >"$ENV_FILE"
printf '%s\n' "$URL" >"$READY"
echo "API tunnel: $URL"

if [[ "$HOLD" -eq 1 ]]; then
  wait "$CF_PID"
else
  trap - EXIT INT TERM
  echo "Tunnel left running (pid $CF_PID). Wrote $ENV_FILE"
fi

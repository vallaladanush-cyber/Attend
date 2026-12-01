#!/usr/bin/env bash
# Block until npm run dev has published a live API tunnel URL into apps/mobile/.env.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
READY="$ROOT/.attend-api-tunnel.ready"

if [[ "${SKIP_API_TUNNEL:-}" == "1" ]]; then
  echo "SKIP_API_TUNNEL=1 — starting Expo without a public API tunnel"
  exit 0
fi

echo "Waiting for API tunnel..."
for _ in $(seq 1 90); do
  if [[ -f "$READY" ]]; then
    URL="$(tr -d '[:space:]' <"$READY")"
    if [[ -n "$URL" ]]; then
      echo "API tunnel ready: $URL"
      exit 0
    fi
  fi
  sleep 1
done

echo "API tunnel did not become ready. Is cloudflared installed? Check the tunnel pane in npm run dev." >&2
exit 1

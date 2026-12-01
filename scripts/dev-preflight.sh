#!/usr/bin/env bash
# Lightweight checks before `npm run dev`. Warnings for setup gaps; hard fail only when dev cannot run.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== Attend dev preflight ==="

if [[ ! -d node_modules ]]; then
  echo "Error: node_modules missing. Run: npm install" >&2
  exit 1
fi

if [[ ! -f apps/backend/.env ]]; then
  echo "Warning: apps/backend/.env not found."
  echo "  Copy apps/backend/.env.example to apps/backend/.env and configure Supabase credentials."
fi

if [[ -x apps/backend/.venv/bin/uvicorn ]] && apps/backend/.venv/bin/uvicorn --version >/dev/null 2>&1; then
  echo "OK: backend uvicorn (.venv)"
elif [[ -x apps/backend/.venv/bin/python3 ]] && apps/backend/.venv/bin/python3 -m uvicorn --version >/dev/null 2>&1; then
  echo "OK: backend uvicorn (.venv python -m uvicorn)"
elif command -v uvicorn >/dev/null 2>&1; then
  echo "OK: backend uvicorn (PATH)"
else
  echo "Error: uvicorn not available for backend." >&2
  echo "  cd apps/backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt" >&2
  exit 1
fi

rm -f .attend-api-tunnel.ready

if command -v cloudflared >/dev/null 2>&1; then
  echo "OK: cloudflared (API tunnel for Expo Go on any network)"
else
  echo "Warning: cloudflared not found. Phone login off this Wi-Fi will fail."
  echo "  brew install cloudflared"
fi

echo "Ready: npm run dev (backend, API tunnel, mobile, admin-desktop, student-web)"
echo ""

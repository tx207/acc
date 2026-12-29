#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${GF_PORT:-${PORT:-8080}}"
HOST="${GF_HOST:-0.0.0.0}"
if [ ! -d out ]; then
  echo "Chưa có thư mục out/. Hãy chạy npm run build trước." >&2
  exit 1
fi
exec python3 -m http.server "$PORT" --bind "$HOST" --directory out

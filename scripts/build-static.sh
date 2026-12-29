#!/usr/bin/env bash
# Build the app as static files. Optionally create a portable archive with --archive.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
printf '\nWebsite tĩnh đã được tạo tại: %s/out\n' "$PWD"
printf 'Chạy thử: npm start (hoặc GF_PORT=8080 npm start)\n'
if [ "${1:-}" = "--archive" ]; then
  archive="$PWD/genshin-farm-static.tar.gz"
  tar -czf "$archive" -C out .
  printf 'Đã tạo: %s\n' "$archive"
fi
#!/usr/bin/env bash
# Install the static Genshin Farm site in the Kali/GNOME application menu.
# Usage: ./genshin-farm-linux.sh /path/to/project-or-static-out
# Existing browser localStorage is preserved. No database is installed or used.
set -euo pipefail

APP_NAME="Genshin Farm Manager"
PORT="${GF_PORT:-3100}"
BIN_DIR="$HOME/.local/bin"
BIN="$BIN_DIR/genshin-farm"
DATA_DIR="$HOME/.local/share/genshin-farm"
DEST="$DATA_DIR/site"
DESKTOP_DIR="$HOME/.local/share/applications"
DESKTOP="$DESKTOP_DIR/genshin-farm.desktop"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
ICON="$ICON_DIR/genshin-farm.svg"

info() { printf '[*] %s\n' "$*"; }
ok() { printf '[ok] %s\n' "$*"; }
die() { printf '[x] %s\n' "$*" >&2; exit 1; }

if [ "${1:-}" = "--uninstall" ]; then
  if [ -x "$BIN" ]; then "$BIN" stop || true; fi
  rm -f "$BIN" "$DESKTOP" "$ICON"
  command -v update-desktop-database >/dev/null && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
  ok "Đã gỡ mục menu. Dữ liệu trình duyệt và $DATA_DIR không bị xóa."
  exit 0
fi

[[ "$PORT" =~ ^[0-9]+$ ]] && [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || die "GF_PORT phải từ 1024 đến 65535."
command -v python3 >/dev/null 2>&1 || die "Cần Python 3 để mở các tệp web tĩnh trên localhost."
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARG="${1:-}"
if [ -n "$ARG" ]; then
  SOURCE="$(cd "$ARG" && pwd)" || die "Không mở được thư mục: $ARG"
elif [ -f "$SCRIPT_DIR/index.html" ] || [ -f "$SCRIPT_DIR/package.json" ]; then
  SOURCE="$SCRIPT_DIR"
elif [ -f "$HOME/genshin-farm/package.json" ]; then
  SOURCE="$HOME/genshin-farm"
else
  die "Chỉ định thư mục project hoặc thư mục out: ./genshin-farm-linux.sh /duong/dan"
fi

if [ -f "$SOURCE/index.html" ] && [ -d "$SOURCE/map" ]; then
  SITE="$SOURCE"
elif [ -f "$SOURCE/out/index.html" ] && [ -d "$SOURCE/out/map" ]; then
  SITE="$SOURCE/out"
elif [ -f "$SOURCE/package.json" ]; then
  command -v node >/dev/null 2>&1 || die "Cần Node.js và npm một lần để build website tĩnh từ project."
  command -v npm >/dev/null 2>&1 || die "Chưa có npm."
  cd "$SOURCE"
  if [ ! -d node_modules ]; then
    info "Đang cài dependency…"
    npm install --no-audit --no-fund
  fi
  info "Đang build website tĩnh (không cần PostgreSQL)…"
  STATIC_EXPORT=1 npm run build
  SITE="$SOURCE/out"
else
  die "Không tìm thấy website tĩnh hoặc project tại $SOURCE."
fi
[ -f "$SITE/index.html" ] && [ -d "$SITE/map" ] || die "Bản build thiếu index.html hoặc thư mục map."

mkdir -p "$BIN_DIR" "$DESKTOP_DIR" "$ICON_DIR" "$DEST"
if [ "$(cd "$SITE" && pwd)" != "$(cd "$DEST" && pwd)" ]; then
  info "Đang cài tệp tĩnh vào $DEST…"
  cp -a "$SITE/." "$DEST/"
fi

# Bake the static directory and stable port into a small launcher.
{
  printf '#!/usr/bin/env bash\n'
  printf 'SITE_DIR=%q\n' "$DEST"
  printf 'PORT=%q\n' "$PORT"
  cat <<'LAUNCHER'
set -u
URL="http://localhost:$PORT"
LOG_DIR="$HOME/.cache/genshin-farm"
PIDFILE="$LOG_DIR/static-server.pid"
mkdir -p "$LOG_DIR"
notify() { command -v notify-send >/dev/null 2>&1 && notify-send "Genshin Farm Manager" "$1" || true; }
if [ "${1:-}" = "stop" ]; then
  if [ -f "$PIDFILE" ]; then
    pid="$(cat "$PIDFILE")"
    case "$pid" in *[!0-9]*|'') ;; *) kill "$pid" 2>/dev/null || true ;; esac
    rm -f "$PIDFILE"
  fi
  notify "Đã dừng máy chủ tệp tĩnh."
  exit 0
fi
healthy() {
  python3 - "$URL" <<'PY'
import json, sys, urllib.request
try:
    with urllib.request.urlopen(sys.argv[1] + '/map/meta.json', timeout=1) as r:
        sys.exit(0 if json.load(r).get('mapId') == 2 else 1)
except Exception:
    sys.exit(1)
PY
}
if ! healthy; then
  nohup python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$SITE_DIR" > "$LOG_DIR/static-server.log" 2>&1 </dev/null &
  echo $! > "$PIDFILE"
  for _ in $(seq 1 20); do healthy && break; sleep 0.5; done
  if ! healthy; then
    notify "Không mở được localhost:$PORT. Xem $LOG_DIR/static-server.log"
    exit 1
  fi
fi
for browser in chromium chromium-browser google-chrome brave-browser microsoft-edge; do
  if command -v "$browser" >/dev/null 2>&1; then
    "$browser" --app="$URL" --class=genshin-farm >/dev/null 2>&1 &
    exit 0
  fi
done
if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 &
else notify "Mở $URL bằng trình duyệt."; fi
LAUNCHER
} > "$BIN"
chmod +x "$BIN"

cat > "$ICON" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect x="8" y="8" width="112" height="112" rx="28" fill="#1d4ed8"/>
  <path d="M64 28 L84 64 L64 100 L44 64 Z" fill="#fff"/>
  <circle cx="64" cy="64" r="10" fill="#0f172a"/>
</svg>
SVG
cat > "$DESKTOP" <<DESK
[Desktop Entry]
Type=Application
Version=1.0
Name=$APP_NAME
GenericName=Quản lý farm Genshin
Comment=Ghi chép và bản đồ farm, lưu trong trình duyệt
Exec="$BIN"
Icon=genshin-farm
Terminal=false
Categories=Game;Utility;
Keywords=genshin;farm;mora;resin;
StartupNotify=true
StartupWMClass=genshin-farm
Actions=Stop;

[Desktop Action Stop]
Name=Dừng máy chủ tệp tĩnh
Exec="$BIN" stop
DESK
chmod +x "$DESKTOP"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" >/dev/null 2>&1 || true
ok "Đã cài. Tìm '$APP_NAME' trong menu ứng dụng."
echo "    Địa chỉ cố định: http://localhost:$PORT"
echo "    Ghi chú: dùng cùng trình duyệt và cổng để giữ dữ liệu localStorage."
echo "    Dừng: $BIN stop"
#!/usr/bin/env bash
set -euo pipefail

REPO="tareknahas85-star/Nerve"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"

echo "🔍 جاري البحث عن أحدث إصدار من Nerve على GitHub..."
JSON="$(curl -fsSL -H 'Accept: application/vnd.github+json' "$API_URL")"
TAG="$(printf '%s\n' "$JSON" | grep -m1 '"tag_name"' | sed -E 's/.*"tag_name":[[:space:]]*"([^"]+)".*/\1/')"
DEB_URL="$(printf '%s\n' "$JSON" | grep -oE 'https://[^"]+/Nerve-[^"]*-linux\.deb' | head -n1 || true)"
APPIMAGE_URL="$(printf '%s\n' "$JSON" | grep -oE 'https://[^"]+/Nerve-[^"]*-linux\.AppImage' | head -n1 || true)"

echo "📦 الإصدار المتاح: ${TAG:-latest}"

if command -v apt-get >/dev/null 2>&1 && command -v dpkg >/dev/null 2>&1 && [ -n "$DEB_URL" ]; then
  TMPDIR="$(mktemp -d)"
  trap 'rm -rf "$TMPDIR"' EXIT
  echo "⬇️ تحميل حزمة .deb: $DEB_URL"
  curl -fL --progress-bar "$DEB_URL" -o "$TMPDIR/nerve.deb"
  echo "⚙️ تثبيت Nerve عبر apt..."
  sudo apt-get update -qq
  sudo apt-get install -y "$TMPDIR/nerve.deb"
  echo "✅ تم تثبيت Nerve (${TAG:-latest}) بنجاح! شغّله بأمر: nerve أو من قائمة التطبيقات."
elif [ -n "$APPIMAGE_URL" ]; then
  BIN_DIR="${HOME}/.local/bin"
  APP_DIR="${HOME}/.local/share/applications"
  mkdir -p "$BIN_DIR" "$APP_DIR"
  echo "⬇️ تحميل AppImage: $APPIMAGE_URL"
  curl -fL --progress-bar "$APPIMAGE_URL" -o "${BIN_DIR}/nerve"
  chmod +x "${BIN_DIR}/nerve"
  cat > "${APP_DIR}/nerve.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Nerve
Exec=${BIN_DIR}/nerve
Categories=Development;Utility;
Terminal=false
EOF
  echo "✅ تم تثبيت Nerve (${TAG:-latest}) في ${BIN_DIR}/nerve"
  echo "💡 لتشغيله مباشرة شغّل: ${BIN_DIR}/nerve"
else
  echo "❌ تعذّر العثور على حزمة Linux في أحدث إصدار على GitHub." >&2
  exit 1
fi

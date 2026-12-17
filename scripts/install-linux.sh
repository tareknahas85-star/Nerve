#!/usr/bin/env bash
set -euo pipefail

REPO="tareknahas85-star/Nerve"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"

if ! command -v sha256sum >/dev/null 2>&1; then
  echo "❌ sha256sum مطلوب للتحقق من سلامة الحزمة قبل التثبيت." >&2
  exit 1
fi

echo "🔍 جاري البحث عن أحدث إصدار من Nerve على GitHub..."
JSON="$(curl -fsSL -H 'Accept: application/vnd.github+json' "$API_URL")"
TAG="$(printf '%s\n' "$JSON" | grep -m1 '"tag_name"' | sed -E 's/.*"tag_name":[[:space:]]*"([^"]+)".*/\1/')"
DEB_URL="$(printf '%s\n' "$JSON" | grep -oE 'https://[^"]+/Nerve-[^"]*-linux\.deb' | head -n1 || true)"
APPIMAGE_URL="$(printf '%s\n' "$JSON" | grep -oE 'https://[^"]+/Nerve-[^"]*-linux\.AppImage' | head -n1 || true)"
SUMS_URL="$(printf '%s\n' "$JSON" | grep -oE 'https://[^"]+/SHA256SUMS\.txt' | head -n1 || true)"

if [ -z "$SUMS_URL" ]; then
  echo "❌ ملف SHA256SUMS.txt غير متوفر في هذا الإصدار؛ تم إيقاف التثبيت احترازياً." >&2
  exit 1
fi

echo "📦 الإصدار المتاح: ${TAG:-latest}"
TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

echo "🔐 تحميل والتحقق من بصمات SHA256..."
curl -fsSL "$SUMS_URL" -o "$TMPDIR/SHA256SUMS.txt"

verify_asset() {
  local asset_name="$1"
  local line
  line="$(grep -F "  ${asset_name}" "$TMPDIR/SHA256SUMS.txt" | head -n1 || true)"
  if [ -z "$line" ]; then
    echo "❌ البصمة غير موجودة للملف ${asset_name} داخل SHA256SUMS.txt." >&2
    exit 1
  fi
  (cd "$TMPDIR" && printf '%s\n' "$line" | sha256sum -c -)
}

if command -v apt-get >/dev/null 2>&1 && command -v dpkg >/dev/null 2>&1 && [ -n "$DEB_URL" ]; then
  DEB_NAME="$(basename "$DEB_URL")"
  echo "⬇️ تحميل حزمة .deb: $DEB_URL"
  curl -fL --progress-bar "$DEB_URL" -o "$TMPDIR/$DEB_NAME"
  verify_asset "$DEB_NAME"
  echo "⚙️ تثبيت Nerve عبر apt..."
  sudo apt-get update -qq
  sudo apt-get install -y "$TMPDIR/$DEB_NAME"
  echo "✅ تم تثبيت Nerve (${TAG:-latest}) بنجاح بعد التحقق من SHA256! شغّله بأمر: nerve أو من قائمة التطبيقات."
elif [ -n "$APPIMAGE_URL" ]; then
  APPIMAGE_NAME="$(basename "$APPIMAGE_URL")"
  BIN_DIR="${HOME}/.local/bin"
  APP_DIR="${HOME}/.local/share/applications"
  mkdir -p "$BIN_DIR" "$APP_DIR"
  echo "⬇️ تحميل AppImage: $APPIMAGE_URL"
  curl -fL --progress-bar "$APPIMAGE_URL" -o "$TMPDIR/$APPIMAGE_NAME"
  verify_asset "$APPIMAGE_NAME"
  install -m 755 "$TMPDIR/$APPIMAGE_NAME" "${BIN_DIR}/nerve"
  cat > "${APP_DIR}/nerve.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Nerve
Exec=${BIN_DIR}/nerve
Categories=Development;Utility;
Terminal=false
EOF
  echo "✅ تم تثبيت Nerve (${TAG:-latest}) في ${BIN_DIR}/nerve بعد التحقق من SHA256"
  echo "💡 لتشغيله مباشرة شغّل: ${BIN_DIR}/nerve"
else
  echo "❌ تعذّر العثور على حزمة Linux في أحدث إصدار على GitHub." >&2
  exit 1
fi
#!/bin/bash
# Build an unsigned arm64 DMG from the packaged .app in dist/.
set -euo pipefail
cd "$(dirname "$0")/.."

APP_DIR="dist/Alborz IPTV-darwin-arm64"
APP="Alborz IPTV.app"
VERSION="$(node -p "require('./package.json').version")"
OUT="dist/Alborz-IPTV-${VERSION}-arm64.dmg"
STAGING="dist/dmg-staging"

[ -d "$APP_DIR/$APP" ] || { echo "ERROR: $APP_DIR/$APP not found. Run npm run pack:mac-arm64 first." >&2; exit 1; }

rm -rf "$STAGING"
mkdir -p "$STAGING"
cp -R "$APP_DIR/$APP" "$STAGING/"
ln -s /Applications "$STAGING/Applications"

rm -f "$OUT"
hdiutil create -volname "Alborz IPTV" -srcfolder "$STAGING" -format UDZO -ov "$OUT"
rm -rf "$STAGING"
echo "DMG ready: $OUT"

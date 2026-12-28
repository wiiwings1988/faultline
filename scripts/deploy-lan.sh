#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BUILD_DIR=".work/lan-build"
SITE_DIR=".work/lan-site"
TARGET="${FAULTLINE_LAN_TARGET:-faultline-lan:/var/www/faultline/}"

echo "[1/5] Building binary web runtime into ${BUILD_DIR} ..."
FAULTLINE_WEB_BINARY=1 FAULTLINE_OUT_DIR="$BUILD_DIR" node build.mjs

echo "[2/5] Building campaign DLC packs into ${BUILD_DIR}/campaign-dlc ..."
FAULTLINE_OUT_DIR="$BUILD_DIR" node scripts/build-campaign-packs.mjs

echo "[3/5] Staging static site into ${SITE_DIR} ..."
mkdir -p "$SITE_DIR"
cp "$BUILD_DIR/Faultline-Training-01.html" "$SITE_DIR/index.html"
cp "$BUILD_DIR/Faultline-Training-01.html" "$SITE_DIR/Faultline-Training-01.html"
printf '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./"><script>location.replace("./"+location.search+location.hash)</script>\n' > "$SITE_DIR/StarCraft3.html"
rsync -a --delete --filter='P *.gz' "$BUILD_DIR/runtime/" "$SITE_DIR/runtime/"
rsync -a --delete --filter='P *.gz' "$BUILD_DIR/campaign-dlc/" "$SITE_DIR/campaign-dlc/"

echo "[4/5] Pre-compressing static .bin / .js / .css / .json assets for Nginx gzip_static ..."
node scripts/precompress-static.mjs "$SITE_DIR" ".work/lan-gz-index.json"

echo "[5/5] Syncing incremental changes to ${TARGET} ..."
rsync -a --delete \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  --stats \
  "$SITE_DIR/" "$TARGET"

echo "Done! Intranet site updated:"
echo "  - https://starcraft.woa.com/"
echo "  - http://starcraft.woa.com/"
echo "  - http://arthuryu-any3.devcloud.woa.com/"
echo "  - http://9.135.100.115/"

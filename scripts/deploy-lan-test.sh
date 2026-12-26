#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BUILD_DIR=".work/lan-test-build"
SITE_DIR=".work/lan-test-site"
MP_STAGE_DIR=".work/lan-test-mp"
HOST_ALIAS="${FAULTLINE_LAN_HOST:-faultline-lan}"
STATIC_TARGET="${FAULTLINE_LAN_TEST_TARGET:-${HOST_ALIAS}:/var/www/faultline-test/}"
MP_TARGET="${FAULTLINE_LAN_TEST_MP_TARGET:-${HOST_ALIAS}:/opt/faultline-mp-test/}"

echo "[1/6] Building binary web runtime into ${BUILD_DIR} ..."
FAULTLINE_WEB_BINARY=1 FAULTLINE_OUT_DIR="$BUILD_DIR" node build.mjs

echo "[2/6] Building campaign DLC packs into ${BUILD_DIR}/campaign-dlc ..."
FAULTLINE_OUT_DIR="$BUILD_DIR" node scripts/build-campaign-packs.mjs

echo "[3/6] Staging static test site into ${SITE_DIR} ..."
mkdir -p "$SITE_DIR"
cp "$BUILD_DIR/Faultline-Training-01.html" "$SITE_DIR/index.html"
cp "$BUILD_DIR/Faultline-Training-01.html" "$SITE_DIR/Faultline-Training-01.html"
printf '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./"><script>location.replace("./"+location.search+location.hash)</script>\n' > "$SITE_DIR/StarCraft3.html"
rsync -a --delete --filter='P *.gz' "$BUILD_DIR/runtime/" "$SITE_DIR/runtime/"
rsync -a --delete --filter='P *.gz' "$BUILD_DIR/campaign-dlc/" "$SITE_DIR/campaign-dlc/"

echo "[4/6] Pre-compressing static .bin / .js / .css / .json assets for Nginx gzip_static ..."
node scripts/precompress-static.mjs "$SITE_DIR" ".work/lan-test-gz-index.json"

echo "[5/6] Syncing static test site to ${STATIC_TARGET} ..."
rsync -a --delete \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  --stats \
  "$SITE_DIR/" "$STATIC_TARGET"

echo "[6/6] Syncing authoritative multiplayer server to ${MP_TARGET} and restarting faultline-mp-test ..."
mkdir -p "$MP_STAGE_DIR/src"
cp package.json "$MP_STAGE_DIR/package.json"
[ -f tsconfig.json ] && cp tsconfig.json "$MP_STAGE_DIR/tsconfig.json"
rsync -a --delete server/ "$MP_STAGE_DIR/server/"
for sub in application domain platform units; do
  mkdir -p "$MP_STAGE_DIR/src/$sub"
  rsync -a --delete "src/$sub/" "$MP_STAGE_DIR/src/$sub/"
done

rsync -a --delete \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  "$MP_STAGE_DIR/" "$MP_TARGET"

ssh -o BatchMode=yes "$HOST_ALIAS" 'systemctl restart faultline-mp-test.service && sleep 0.6 && systemctl is-active faultline-mp-test.service'

echo "Done! Independent intranet test service updated:"
echo "  - https://starcraft.woa.com/test/"
echo "  - http://starcraft.woa.com/test/"
echo "  - wss://starcraft.woa.com/test/ws"
echo "  - https://starcraft.woa.com/test/api/mp/health"

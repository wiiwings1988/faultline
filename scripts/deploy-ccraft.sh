#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BUILD_DIR=".work/lan-ccraft-build"
SITE_DIR=".work/lan-ccraft-site"
MP_STAGE_DIR=".work/lan-ccraft-mp"
HOST_ALIAS="${FAULTLINE_LAN_HOST:-faultline-lan}"
STATIC_TARGET="${CCRAFT_LAN_TARGET:-${HOST_ALIAS}:/var/www/ccraft/}"
MP_TARGET="${CCRAFT_LAN_MP_TARGET:-${HOST_ALIAS}:/opt/ccraft-mp/}"

echo "[1/6] Building CrossCraft (WC3 + SC) binary web runtime into ${BUILD_DIR} ..."
FAULTLINE_LOCAL_MEDIA=1 FAULTLINE_WEB_BINARY=1 FAULTLINE_OUT_DIR="$BUILD_DIR" node build.mjs

echo "[2/6] Building campaign DLC packs into ${BUILD_DIR}/campaign-dlc ..."
FAULTLINE_OUT_DIR="$BUILD_DIR" node scripts/build-campaign-packs.mjs

echo "[3/6] Staging static site into ${SITE_DIR} ..."
mkdir -p "$SITE_DIR"
cp "$BUILD_DIR/Faultline-Training-01.html" "$SITE_DIR/index.html"
cp "$BUILD_DIR/Faultline-Training-01.html" "$SITE_DIR/Faultline-Training-01.html"
printf '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./"><script>location.replace("./"+location.search+location.hash)</script>\n' > "$SITE_DIR/StarCraft3.html"
rsync -a --delete --filter='P *.gz' "$BUILD_DIR/runtime/" "$SITE_DIR/runtime/"
rsync -a --delete --filter='P *.gz' "$BUILD_DIR/campaign-dlc/" "$SITE_DIR/campaign-dlc/"

echo "[4/6] Pre-compressing static .bin / .js / .css / .json assets for Nginx gzip_static ..."
node scripts/precompress-static.mjs "$SITE_DIR" ".work/lan-ccraft-gz-index.json"

echo "[5/6] Syncing static site to ${STATIC_TARGET} ..."
rsync -a --delete \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  --stats \
  "$SITE_DIR/" "$STATIC_TARGET"

echo "[6/6] Syncing CrossCraft multiplayer server to ${MP_TARGET} and restarting ccraft-mp ..."
mkdir -p "$MP_STAGE_DIR/src" "$MP_STAGE_DIR/assets/environment/map-logic/01" "$MP_STAGE_DIR/src/presentation/maps/packs"
cp package.json "$MP_STAGE_DIR/package.json"
[ -f tsconfig.json ] && cp tsconfig.json "$MP_STAGE_DIR/tsconfig.json"
[ -f assets/environment/map-logic/01/terrain.bin ] && cp assets/environment/map-logic/01/terrain.bin "$MP_STAGE_DIR/assets/environment/map-logic/01/terrain.bin"
[ -f src/presentation/maps/packs/pack-featured.ts ] && cp src/presentation/maps/packs/pack-featured.ts "$MP_STAGE_DIR/src/presentation/maps/packs/pack-featured.ts"
rsync -a --delete server/ "$MP_STAGE_DIR/server/"
for sub in application domain platform units; do
  mkdir -p "$MP_STAGE_DIR/src/$sub"
  rsync -a --delete "src/$sub/" "$MP_STAGE_DIR/src/$sub/"
done

rsync -a --delete \
  --filter='P .work/***' \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  "$MP_STAGE_DIR/" "$MP_TARGET"

ssh -o BatchMode=yes "$HOST_ALIAS" 'systemctl restart ccraft-mp.service && sleep 0.6 && systemctl is-active ccraft-mp.service'

echo "Done! CrossCraft (wc3 branch) intranet site updated:"
echo "  - https://ccraft.woa.com/"
echo "  - http://ccraft.woa.com/"
echo "  - wss://ccraft.woa.com/ws"
echo "  - https://ccraft.woa.com/api/mp/health"

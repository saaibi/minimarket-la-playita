#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${VITE_API_URL:=https://playita-api.onrender.com}"
export VITE_API_URL
npm run build -w @playita/shared
npm run build -w @playita/mobile
npm run build -w @playita/web
if [ ! -d apps/web/ios/App ]; then
  npm run cap:ios -w @playita/web
fi
npm run cap:sync -w @playita/web -- ios
python3 scripts/native-ios.py
if [ -x .runtime/brand-venv/bin/python ]; then
  .runtime/brand-venv/bin/python scripts/native-brand.py
fi
printf '%s\n' 'Proyecto preparado: apps/web/ios/App/App.xcodeproj'

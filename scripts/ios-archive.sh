#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${PLAYITA_APPLE_TEAM_ID:?Indica el Team ID de Apple en PLAYITA_APPLE_TEAM_ID}"
# Prepare first with the iOS OAuth client ID, then archive using the existing Xcode account.
python3 - <<'PY'
import plistlib
from pathlib import Path
p=Path('apps/web/ios/App/App/Info.plist')
if not p.exists() or not plistlib.loads(p.read_bytes()).get('GIDClientID'):
    raise SystemExit('Falta el cliente OAuth de Google para iOS. Ejecuta ios-prepare.sh con PLAYITA_GOOGLE_IOS_CLIENT_ID.')
PY
mkdir -p .runtime/ios-derived ../outputs/ios
xcodebuild -project apps/web/ios/App/App.xcodeproj -scheme App \
  -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath .runtime/ios-derived \
  -archivePath ../outputs/ios/Minimarket-La-Playita.xcarchive \
  DEVELOPMENT_TEAM="$PLAYITA_APPLE_TEAM_ID" \
  -allowProvisioningUpdates archive
# Upload/export is a separate step in Organizer after reviewing the signed archive.

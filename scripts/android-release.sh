#!/bin/sh
# Build a Google Play bundle. Private upload credentials never enter Git or argv.
set -eu
cd "$(dirname "$0")/.."
export ANDROID_HOME="${ANDROID_HOME:-$PWD/.runtime/android-sdk}"
export ANDROID_USER_HOME="$PWD/.runtime/android-user"
export GRADLE_USER_HOME="$PWD/.runtime/gradle"
export VITE_API_URL="${VITE_API_URL:-https://playita-api.onrender.com}"
export PLAYITA_ANDROID_VERSION_NAME="${PLAYITA_ANDROID_VERSION_NAME:-1.0.4}"
export PLAYITA_ANDROID_VERSION_CODE="${PLAYITA_ANDROID_VERSION_CODE:-37}"
export PLAYITA_UPLOAD_SIGNING_PROPERTIES="${PLAYITA_UPLOAD_SIGNING_PROPERTIES:-$PWD/.runtime/private/android-upload/signing.properties}"
if [ ! -f "$PLAYITA_UPLOAD_SIGNING_PROPERTIES" ] && [ "${PLAYITA_ALLOW_UNSIGNED:-0}" != 1 ]; then
  echo 'Missing private upload signing configuration. No distributable bundle generated.' >&2
  exit 1
fi
npm run build -w @playita/shared
npm run build -w @playita/mobile
npm run build -w @playita/web
if [ ! -d apps/web/android ]; then
  npm run cap:android -w @playita/web
fi
npm run cap:sync -w @playita/web -- android
.runtime/brand-venv/bin/python scripts/native-brand.py
python3 scripts/native-google.py
if [ -f .runtime/firebase/google-services.json ]; then
  cp .runtime/firebase/google-services.json apps/web/android/app/google-services.json
fi
python3 scripts/native-push.py
python3 - <<'PY'
from pathlib import Path
import os,re
v=os.environ['PLAYITA_ANDROID_VERSION_NAME']; c=os.environ['PLAYITA_ANDROID_VERSION_CODE']
if not re.fullmatch(r'\d+\.\d+\.\d+',v) or not re.fullmatch(r'[1-9]\d*',c):
    raise SystemExit('Invalid release version')
p=Path('apps/web/android/app/build.gradle')
s=re.sub(r'versionName "[^"\n]+"',f'versionName "{v}"',p.read_text())
p.write_text(re.sub(r'versionCode \d+',f'versionCode {c}',s))
PY
mkdir -p .runtime
cat > .runtime/android-upload.init.gradle <<'GRADLE'
gradle.beforeProject { app ->
    app.plugins.withId('com.android.application') {
        app.extensions.getByName('androidComponents').finalizeDsl { android ->
            def credentialsFile = new File(System.getenv('PLAYITA_UPLOAD_SIGNING_PROPERTIES'))
            if (credentialsFile.exists()) {
                def secrets = new Properties()
                credentialsFile.withInputStream { secrets.load(it) }
                def signing = android.signingConfigs.findByName('playUpload') ?: android.signingConfigs.create('playUpload')
                signing.storeFile = new File(secrets.getProperty('storeFile'))
                signing.storePassword = secrets.getProperty('storePassword')
                signing.keyAlias = secrets.getProperty('keyAlias')
                signing.keyPassword = secrets.getProperty('keyPassword')
                android.buildTypes.getByName('release').signingConfig = signing
            }
        }
    }
}
GRADLE
apps/web/android/gradlew -p apps/web/android -I "$PWD/.runtime/android-upload.init.gradle" bundleRelease assembleRelease --no-daemon --no-watch-fs --console=plain

#!/bin/bash
set -euo pipefail
umask 077
: "${RUNNER_TEMP:?}" "${APPLE_CERTIFICATE:?}" "${APPLE_CERTIFICATE_PASSWORD:?}" "${APPLE_PROFILE:?}" "${PLAYITA_APPLE_TEAM_ID:?}"
keychain="$RUNNER_TEMP/playita.keychain-db"
password=$(openssl rand -hex 24)
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -f "$RUNNER_TEMP/playita-signing.p12" "$RUNNER_TEMP/playita.mobileprovision"
  if [ -n "${profile_path:-}" ]; then rm -f "$profile_path"; fi
}
trap cleanup EXIT
printf '%s' "$APPLE_CERTIFICATE" | base64 -D > "$RUNNER_TEMP/playita-signing.p12"
printf '%s' "$APPLE_PROFILE" | base64 -D > "$RUNNER_TEMP/playita.mobileprovision"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$RUNNER_TEMP/playita-signing.p12" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign -k "$keychain" >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
security cms -D -i "$RUNNER_TEMP/playita.mobileprovision" > "$RUNNER_TEMP/playita-profile.plist"
python3 - <<'PYTHON'
from pathlib import Path
import plistlib, os, datetime
base=Path(os.environ['RUNNER_TEMP'])
p=plistlib.loads((base/'playita-profile.plist').read_bytes())
team=os.environ['PLAYITA_APPLE_TEAM_ID']
assert p['TeamIdentifier']==[team], 'Unexpected provisioning team'
assert p['Entitlements']['application-identifier']==team+'.co.laplayita.minimarket', 'Unexpected bundle ID'
assert p['ExpirationDate']>datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None), 'Expired provisioning profile'
assert p['Entitlements'].get('com.apple.developer.applesignin')==['Default'], 'Missing Sign in with Apple entitlement'
assert not p['Entitlements'].get('get-task-allow',False), 'Development profile is not allowed'
assert 'ProvisionedDevices' not in p and not p.get('ProvisionsAllDevices'), 'An App Store distribution profile is required'
name=p['Name']; uuid=p['UUID']
profiles=Path.home()/'Library/MobileDevice/Provisioning Profiles'
profiles.mkdir(parents=True,exist_ok=True)
(profiles/(uuid+'.mobileprovision')).write_bytes((base/'playita.mobileprovision').read_bytes())
(base/'profile-path').write_text(str(profiles/(uuid+'.mobileprovision')))
project=Path('apps/web/ios/App/App.xcodeproj/project.pbxproj')
s=project.read_text().replace('CODE_SIGN_STYLE = Automatic;',f'CODE_SIGN_STYLE = Manual; CODE_SIGN_IDENTITY = "Apple Distribution"; PROVISIONING_PROFILE_SPECIFIER = "{uuid}";')
project.write_text(s)
options=dict(method='app-store-connect',destination='export',signingStyle='manual',teamID=team,signingCertificate='Apple Distribution',provisioningProfiles={'co.laplayita.minimarket':uuid},manageAppVersionAndBuildNumber=False,uploadSymbols=True)
(base/'Export.plist').write_bytes(plistlib.dumps(options))
PYTHON
profile_path=$(cat "$RUNNER_TEMP/profile-path")
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_PROFILE
xcodebuild -project apps/web/ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$RUNNER_TEMP/LaPlayita.xcarchive" \
  DEVELOPMENT_TEAM="$PLAYITA_APPLE_TEAM_ID" archive
xcodebuild -exportArchive -archivePath "$RUNNER_TEMP/LaPlayita.xcarchive" \
  -exportOptionsPlist "$RUNNER_TEMP/Export.plist" -exportPath "$RUNNER_TEMP/export"

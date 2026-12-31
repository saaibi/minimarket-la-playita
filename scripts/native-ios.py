"""Apply reproducible iOS settings after cap sync; credentials stay local."""
from pathlib import Path
import os, plistlib, re
root = Path(__file__).resolve().parents[1]
ios = root / 'apps/web/ios/App'
app = ios / 'App'
if not app.exists():
    raise SystemExit('Run cap add ios first')
source = root / 'apps/web/native/ios'
# Keep native implementation tracked while Capacitor's generated project stays ignored.
(app / 'AppDelegate.swift').write_text((source / 'AppDelegate.swift').read_text() + '\n' + (source / 'PlayitaGoogle.swift').read_text() + '\n' + (source / 'PlayitaApple.swift').read_text())
(app / 'SceneDelegate.swift').write_text((source / 'SceneDelegate.swift').read_text())
package = ios / 'CapApp-SPM/Package.swift'
s = package.read_text()
if 'GoogleSignIn-iOS' not in s:
    s = s.replace('dependencies: [', 'dependencies: [\n        .package(url: "https://github.com/google/GoogleSignIn-iOS.git", exact: "10.1.0"),', 1)
    s = s.replace('.product(name: "Capacitor",', '.product(name: "GoogleSignIn", package: "GoogleSignIn-iOS"),\n                .product(name: "Capacitor",', 1)
package.write_text(s)
p = app / 'Info.plist'
info = plistlib.loads(p.read_bytes())
info.update({
    'CFBundleDevelopmentRegion': 'es',
    'CFBundleDisplayName': 'La Playita',
    'NSCameraUsageDescription': 'Tomar fotos de los productos de La Playita.',
    'NSPhotoLibraryUsageDescription': 'Elegir fotos para los productos de La Playita.',
    'NSPhotoLibraryAddUsageDescription': 'Guardar una foto de producto cuando lo solicites.',
})
# Optional owner-supplied public OAuth configuration, never a client secret.
client = os.environ.get('PLAYITA_GOOGLE_IOS_CLIENT_ID', '') or info.get('GIDClientID', '')
if client:
    if not re.fullmatch(r'[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com', client):
        raise SystemExit('Invalid iOS Google client ID')
    info['GIDClientID'] = client
    scheme = '.'.join(reversed(client.split('.')))
    info['CFBundleURLTypes'] = [{'CFBundleURLSchemes': [scheme]}]
# Preserve the classification already declared for published build 1.0.1 (6).
# CI checks native dependencies/configuration against the reviewed revision first.
encryption = os.environ.get('PLAYITA_IOS_USES_NONEXEMPT_ENCRYPTION', '')
if encryption:
    if encryption not in ('true', 'false'):
        raise SystemExit('Invalid reviewed encryption declaration')
    info['ITSAppUsesNonExemptEncryption'] = encryption == 'true'
p.write_bytes(plistlib.dumps(info, sort_keys=False))
project = ios / 'App.xcodeproj/project.pbxproj'
s = project.read_text()
version = os.environ.get('PLAYITA_IOS_VERSION', '1.0.1')
build = os.environ.get('PLAYITA_IOS_BUILD', '6')
if not re.fullmatch(r'\d+\.\d+\.\d+', version) or not re.fullmatch(r'[1-9]\d*', build):
    raise SystemExit('Invalid iOS version/build')
s = re.sub(r'MARKETING_VERSION = [^;]+;', f'MARKETING_VERSION = {version};', s)
s = re.sub(r'CURRENT_PROJECT_VERSION = [^;]+;', f'CURRENT_PROJECT_VERSION = {build};', s)
s = s.replace('CODE_SIGN_STYLE = Automatic;', 'CODE_SIGN_STYLE = Automatic;\n                CODE_SIGN_ENTITLEMENTS = App/App.entitlements;' ) if 'CODE_SIGN_ENTITLEMENTS' not in s else s
(app / 'App.entitlements').write_bytes(plistlib.dumps({'com.apple.developer.applesignin': ['Default']}))
project.write_text(s)
print('iOS camera permissions, Google bridge and version prepared. Google configured:', bool(client))

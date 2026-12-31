"""Capture the real Android display via ADB, using only a fresh guest session.
Run on an emulator; never supply a personal Google account or staff credentials.
"""
from pathlib import Path
import json
import re
import subprocess
import time
import xml.etree.ElementTree as ET

ROOT = Path(".runtime/store-screenshots")
ROOT.mkdir(parents=True, exist_ok=True)
PACKAGE = "co.laplayita.minimarket"

def adb(*args, binary=False):
    return subprocess.check_output(["adb", *args], timeout=40, text=not binary)

def hierarchy():
    adb("shell", "uiautomator", "dump", "/sdcard/playita-window.xml")
    xml = adb("shell", "cat", "/sdcard/playita-window.xml")
    (ROOT / "last-window.xml").write_text(xml)
    return ET.fromstring(xml)

def wait_node(predicate, seconds=150):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            tree = hierarchy()
            for node in tree.iter("node"):
                if predicate(node):
                    return node
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(2)
    raise RuntimeError("Expected app screen did not appear; inspect last-window.xml")

def label(node):
    return " ".join([node.get("text", ""), node.get("content-desc", "")])

def capture(name):
    # Wait only for stable layout / any short lived loading banner to disappear.
    time.sleep(4)
    image = adb("exec-out", "screencap", "-p", binary=True)
    assert image.startswith(b"\x89PNG\r\n\x1a\n"), "Not a PNG screenshot"
    path = ROOT / name
    path.write_bytes(image)
    print("Captured", path, flush=True)

# A new installation's emulator has no real account or local business records.
adb("shell", "wm", "size", "1080x1920")
adb("shell", "wm", "density", "400")
adb("shell", "settings", "put", "system", "font_scale", "1.0")
adb("shell", "am", "start", "-n", PACKAGE + "/.MainActivity")
node = wait_node(lambda n: "Continuar como invitado" in label(n))
capture("01-login-android.png")
coords = [int(v) for v in re.findall(r"\d+", node.get("bounds", ""))]
assert len(coords) == 4
adb("shell", "input", "tap", str((coords[0] + coords[2]) // 2), str((coords[1] + coords[3]) // 2))
wait_node(lambda n: "Ver canasta" in label(n) or "Buscar producto" in label(n) or "Buscar productos" in label(n))
# Show the actual product grid rather than the introductory store photograph.
adb("shell", "input", "swipe", "540", "1650", "540", "450", "650")
wait_node(lambda n: "Agregar" in label(n), seconds=150)
time.sleep(6)
# Products may arrive after the first swipe. Scroll only after their layout exists.
for _ in range(2):
    adb("shell", "input", "swipe", "540", "1550", "540", "450", "650")
    time.sleep(2)
tree = hierarchy()
visible = "\n".join(label(n) for n in tree.iter("node"))
assert "@gmail.com" not in visible and "@icloud.com" not in visible
assert "Saldo anterior" not in visible and "Cuentas y roles" not in visible
capture("02-catalogo-android.png")
metadata = {
    "package": PACKAGE,
    "android": adb("shell", "getprop", "ro.build.version.release").strip(),
    "device": adb("shell", "getprop", "ro.product.model").strip(),
    "resolution": adb("shell", "wm", "size").strip(),
    "source": "adb exec-out screencap -p; unmodified emulator display",
    "session": "fresh guest, no orders or payments created",
}
(ROOT / "capture-metadata.json").write_text(json.dumps(metadata, indent=2))
print("Real Android login/catalog screenshots ready; no staff or financial records accessed.", flush=True)

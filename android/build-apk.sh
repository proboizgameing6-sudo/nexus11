#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="$(cd "$ROOT_DIR/.." && pwd)"

ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
PLATFORM_JAR="$ANDROID_HOME/platforms/android-35/android.jar"

OUT_DIR="$ROOT_DIR/build"
GEN_DIR="$OUT_DIR/gen"
OBJ_DIR="$OUT_DIR/obj"
DEX_DIR="$OUT_DIR/dex"
KEYSTORE="$OUT_DIR/debug.keystore"
APK_OUT="$APP_ROOT/NEXUS11.apk"

rm -rf "$OUT_DIR"
mkdir -p "$GEN_DIR" "$OBJ_DIR" "$DEX_DIR"

echo "1) Generating launcher icons from public/icons..."
APP_ROOT_ENV="$APP_ROOT" ROOT_DIR_ENV="$ROOT_DIR" python3 - <<'PY'
import os
from PIL import Image, ImageDraw

app_root = os.environ["APP_ROOT_ENV"]
root_dir = os.environ["ROOT_DIR_ENV"]
icon_src = os.path.join(app_root, "public/icons/icon-512.png")
round_src = os.path.join(app_root, "public/icons/maskable-512.png")

sizes = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

base_sq = Image.open(icon_src).convert("RGBA")
base_rd = Image.open(round_src).convert("RGBA")

for folder, sz in sizes.items():
    out_folder = os.path.join(root_dir, "res", folder)
    os.makedirs(out_folder, exist_ok=True)
    sq = base_sq.resize((sz, sz), Image.LANCZOS)
    sq.save(os.path.join(out_folder, "ic_launcher.png"))

    rd = base_rd.resize((sz, sz), Image.LANCZOS)
    mask = Image.new("L", (sz, sz), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, sz - 1, sz - 1), fill=255)
    rd_out = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    rd_out.paste(rd, (0, 0), mask)
    rd_out.save(os.path.join(out_folder, "ic_launcher_round.png"))
PY

echo "2) Compiling resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$ROOT_DIR/res" -o "$OUT_DIR/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$OUT_DIR/base.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ROOT_DIR/AndroidManifest.xml" \
  --java "$GEN_DIR" \
  "$OUT_DIR/res.zip" \
  --auto-add-overlay

echo "3) Compiling Java sources..."
javac -source 11 -target 11 \
  -classpath "$PLATFORM_JAR" \
  -d "$OBJ_DIR" \
  "$GEN_DIR/com/nexus11/app/R.java" \
  "$ROOT_DIR/src/com/nexus11/app/MainActivity.java"

echo "4) Converting bytecode to DEX with d8..."
find "$OBJ_DIR" -name "*.class" | xargs "$BUILD_TOOLS/d8" --lib "$PLATFORM_JAR" --output "$DEX_DIR"

echo "5) Adding classes.dex to APK..."
zip -q -j "$OUT_DIR/base.apk" "$DEX_DIR/classes.dex"

echo "6) Aligning APK with zipalign..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT_DIR/base.apk" "$OUT_DIR/aligned.apk"

echo "7) Signing APK (debug keystore)..."
keytool -genkeypair -v \
  -keystore "$KEYSTORE" \
  -storepass android \
  -alias androiddebugkey \
  -keypass android \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "CN=NEXUS 11 Debug,O=NEXUS11,C=BD" \
  >/dev/null 2>&1

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "$APK_OUT" \
  "$OUT_DIR/aligned.apk"

echo "8) Verifying APK signature..."
"$BUILD_TOOLS/apksigner" verify --print-certs "$APK_OUT"
ls -lh "$APK_OUT"

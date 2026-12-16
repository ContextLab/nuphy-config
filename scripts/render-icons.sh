#!/bin/bash
# Rebuild every app icon file from the generated SVG sources.
# Needs rsvg-convert and ImageMagick (brew install librsvg imagemagick); iconutil ships with macOS.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/make-icon.py
SRC=src-tauri/icons/source
OUT=src-tauri/icons
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
export MAGICK_THREAD_LIMIT=4

png() { rsvg-convert -w "$2" -h "$2" "$SRC/icon.svg" -o "$1"; }

png "$OUT/32x32.png" 32
png "$OUT/64x64.png" 64
png "$OUT/128x128.png" 128
png "$OUT/128x128@2x.png" 256
png "$OUT/icon.png" 512

SET="$TMP/icon.iconset"
mkdir -p "$SET"
for s in 16 32 128 256 512; do
  png "$SET/icon_${s}x${s}.png" "$s"
  png "$SET/icon_${s}x${s}@2x.png" $((s * 2))
done
iconutil -c icns "$SET" -o "$OUT/icon.icns"

for s in 16 24 32 48 64 256; do png "$TMP/ico_$s.png" "$s"; done
# ICO with PNG-compressed entries (ImageMagick would store uncompressed bitmaps).
python3 - "$OUT/icon.ico" "$TMP"/ico_{16,24,32,48,64,256}.png <<'PY'
import struct, sys
out, pngs = sys.argv[1], sys.argv[2:]
blobs = [open(p, "rb").read() for p in pngs]
head = struct.pack("<HHH", 0, 1, len(blobs))
offset = 6 + 16 * len(blobs)
entries = b""
for blob in blobs:
    w, h = struct.unpack(">II", blob[16:24])
    entries += struct.pack("<BBBBHHII", w % 256, h % 256, 0, 0, 1, 32, len(blob), offset)
    offset += len(blob)
open(out, "wb").write(head + entries + b"".join(blobs))
PY

rsvg-convert -w 44 -h 44 "$SRC/tray.svg" -o "$OUT/tray.png"
echo "icons rebuilt"

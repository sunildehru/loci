#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
out="${1:-$root/../mnemoteca-release}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
cd "$root"
echo "Building Linux release; free space:"
df -h "$root"
# Default ort features download and statically link ONNX Runtime. Do not build
# with ORT_SKIP_DOWNLOAD or substitute runtime paths in a release environment.
if [[ -n "${ORT_SKIP_DOWNLOAD:-}" || -n "${ORT_LIB_LOCATION:-}" ]]; then
  echo "Unset ORT_SKIP_DOWNLOAD/ORT_LIB_LOCATION for reproducible bundled ONNX builds." >&2
  exit 1
fi
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
pnpm tauri build --ci --no-bundle
binary="$root/src-tauri/target/release/mnemoteca"
ldd "$binary" | tee "$out/native-dependencies.txt"
if grep -q 'not found' "$out/native-dependencies.txt"; then
  echo "Unresolved native dependency" >&2
  exit 1
fi
if grep -qi 'libonnxruntime' "$out/native-dependencies.txt"; then
  echo "Dynamic ONNX runtime detected; explicit bundling is required." >&2
  exit 1
fi
glibc="$(objdump -T "$binary" | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -1 | sed 's/GLIBC_//')"
python3 - "$glibc" "$out/linux-bundle-config.json" <<'PYCONFIG'
import json, sys
json.dump({"bundle": {"linux": {"deb": {"depends": ["libc6 (>= " + sys.argv[1] + ")"]}}}}, open(sys.argv[2], "w"), indent=2)
PYCONFIG
pnpm tauri bundle --ci --bundles deb --config "$out/linux-bundle-config.json"
version="$(python3 -c 'import json; print(json.load(open("src-tauri/tauri.conf.json"))["version"])')"
cp src-tauri/target/release/bundle/deb/*.deb "$out/"
cp "$binary" "$out/mnemoteca-$version-linux-x86_64"
chmod +x "$out/mnemoteca-$version-linux-x86_64"
sha256sum "$out"/*.deb "$out/mnemoteca-$version-linux-x86_64" > "$out/SHA256SUMS"
echo "Release artifacts: $out"

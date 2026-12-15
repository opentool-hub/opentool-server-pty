#!/usr/bin/env bash
set -euo pipefail

# Homebrew Node can link to libraries that are absent on the destination Mac.
version=24.14.0
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) arch=arm64 ;;
  Darwin-x86_64) arch=x64 ;;
  *) echo "This runtime bundler requires macOS arm64 or x64." >&2; exit 1 ;;
esac

project_dir="$(cd "$(dirname "$0")/.." && pwd)"
download_dir="$(mktemp -d)"
trap 'rm -rf "$download_dir"' EXIT
archive="node-v${version}-darwin-${arch}.tar.gz"
base_url="https://nodejs.org/dist/v${version}"

curl --fail --location --silent --show-error --retry 2 --retry-all-errors \
  "$base_url/$archive" --output "$download_dir/$archive"
curl --fail --location --silent --show-error --retry 2 --retry-all-errors \
  "$base_url/SHASUMS256.txt" --output "$download_dir/SHASUMS256.txt"
expected="$(awk -v archive="$archive" '$2 == archive {print $1}' "$download_dir/SHASUMS256.txt")"
actual="$(shasum -a 256 "$download_dir/$archive" | awk '{print $1}')"
if [ -z "$expected" ] || [ "$actual" != "$expected" ]; then
  echo "Node.js archive checksum verification failed." >&2
  exit 1
fi

tar -xzf "$download_dir/$archive" -C "$download_dir"
runtime_dir="$download_dir/node-v${version}-darwin-${arch}"
otool -L "$runtime_dir/bin/node" | tail -n +2 | awk '{print $1}' | while read -r library; do
  case "$library" in
    /usr/lib/*|/System/Library/*) ;;
    *) echo "Node.js has a non-system dependency: $library" >&2; exit 1 ;;
  esac
done

mkdir -p "$project_dir/build"
cp "$runtime_dir/bin/node" "$project_dir/build/node"
cp "$runtime_dir/LICENSE" "$project_dir/build/node-LICENSE"
chmod 0755 "$project_dir/build/node"
"$project_dir/build/node" --version

#!/bin/sh
# Package the backend for the in-browser demo: backend/app + bridge.py -> public/demo/docucore-backend.tar.gz
set -e
here="$(cd "$(dirname "$0")" && pwd)"
out="$here/../public/demo"
mkdir -p "$out"
staging="$(mktemp -d)"
cp -R "$here/../../backend/app" "$staging/app"
cp "$here/bridge.py" "$staging/bridge.py"
find "$staging" -name '__pycache__' -prune -exec rm -rf {} +
tar -czf "$out/docucore-backend.tar.gz" -C "$staging" app bridge.py
rm -rf "$staging"
echo "demo backend bundle: $(du -h "$out/docucore-backend.tar.gz" | cut -f1)"

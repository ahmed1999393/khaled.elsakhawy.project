#!/usr/bin/env bash
set -euo pipefail

OUT_KS="${1:-android-config/ar-stream-release.jks}"
ALIAS="${2:-arstream_release}"
PASS="${3:-ARStream2026!}"

rm -f "$OUT_KS"
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore "$OUT_KS" \
  -alias "$ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -storepass "$PASS" \
  -keypass "$PASS" \
  -dname "CN=AR Stream Player, OU=Mobile TV Engineering, O=ARStream, L=Riyadh, ST=Riyadh, C=SA"

echo "Generated new PKCS12 release keystore at: $OUT_KS"

#!/usr/bin/env bash
# Runs the crypto conformance harness end to end.
#   KOTLINC=/path/to/kotlinc JAVA_HOME=/path/to/jdk17 REPO=/path/to/wasla-chat ./tools/run-harness.sh
# Needs: node 22+, a JDK 17 (java + javac), the Kotlin compiler.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
KOTLINC="${KOTLINC:-kotlinc}"
JAVA_HOME="${JAVA_HOME:-}"
JAVA="${JAVA:-java}"
REPO="${REPO:-$(cd "$here/.." && pwd)}"  # the web repo root, for the shipped-keywrap check
WORK="${WORK:-/tmp/wasla-crypto-work}"

mkdir -p "$WORK"
echo "== 1. vectors from Node WebCrypto (the browser's API)"
node "$here/tools/crypto-vectors.mjs" gen "$WORK"

echo "== 2. compile the app crypto module + harness"
"$KOTLINC" "$here/app/src/main/java/com/mora/wasla/crypto/WaslaCrypto.kt" \
           "$here/crypto-harness/src/main/kotlin/Harness.kt" \
           -include-runtime -d "$WORK/harness.jar"

echo "== 3. Kotlin reads what the browser wrote"
"$JAVA" -Dfile.encoding=UTF-8 -jar "$WORK/harness.jar" "$WORK/node-vectors.txt" "$WORK/kotlin-out.txt"

echo "== 4. the browser reads what Kotlin wrote"
node "$here/tools/crypto-vectors.mjs" verify "$WORK"

if [ -f "$REPO/public/keywrap.js" ]; then
  echo "== 5. the shipped web code opens the app key blob"
  node "$here/tools/check-repo-keywrap.mjs" "$REPO" "$WORK"
else
  echo "== 5. skipped (no web repo at $REPO)"
fi

echo "== done"

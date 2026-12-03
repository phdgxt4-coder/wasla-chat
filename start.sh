#!/bin/sh
# تشغيل وصلة على جهازك: بيثبّت المكتبات أول مرة، وبيقرا .env لو موجود
set -e
cd "$(dirname "$0")"
if [ ! -d node_modules ]; then
  npm ci --omit=dev
fi
exec node --env-file-if-exists=.env server.js

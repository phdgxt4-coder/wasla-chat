#!/bin/sh
# سحب نسخة Wasla الاحتياطية من السيرفر (داتابيز كل يوم، وأرشيف الملفات لما يتغير بس).
#
# الاستخدام:
#   BACKUP_PULL_TOKEN=<token> ./pull-backup.sh
#   أو: RAILWAY_TOKEN_FILE=<path> ./pull-backup.sh     (بيجيب ADMIN_PATH من Railway ويشتق التوكن)
#
# متغيرات اختيارية:
#   OUT=/downloads/wasla-backup     مكان التنزيل
#   FORCE_UPLOADS=1                 نزّل أرشيف الملفات حتى لو بصمة القائمة ما اتغيرتش
#   DB_ONLY=1                       لقطة الداتابيز بس (مفيش أرشيف)
#   RAILWAY_CLI=railway             مسار الـCLI
#
# آخر سطر في الخرج JSON فيه: db_file, db_sha256, uploads_file, uploads_sha256, files, bytes, skipped_uploads
set -eu

BASE=${BASE:-https://wasla-chat-production.up.railway.app}
OUT=${OUT:-/downloads/wasla-backup}
RAILWAY_CLI=${RAILWAY_CLI:-railway}
STATE=${STATE:-$OUT/state.json}
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$OUT"

if [ -z "${BACKUP_PULL_TOKEN:-}" ]; then
  if [ -z "${RAILWAY_TOKEN_FILE:-}" ]; then
    echo "need BACKUP_PULL_TOKEN or RAILWAY_TOKEN_FILE" >&2
    exit 2
  fi
  RAILWAY_TOKEN=$(cat "$RAILWAY_TOKEN_FILE") "$RAILWAY_CLI" variable list --json > "$OUT/vars.json"
  BACKUP_PULL_TOKEN=$(node -e "const v=require(process.argv[1]);process.stdout.write(require('crypto').createHmac('sha256',v.ADMIN_PATH).update('wasla-backup-pull-v1').digest('hex'))" "$OUT/vars.json")
fi

H="X-Backup-Token: $BACKUP_PULL_TOKEN"
MAN="$OUT/manifest-$STAMP.json"

curl -fsS -H "$H" "$BASE/backup-pull/manifest" -o "$MAN"
echo "manifest: $(node -e "const m=require(process.argv[1]);console.log(m.uploads.files+' files, '+m.uploads.bytes+' bytes, db '+(m.db?m.db.bytes:0)+' bytes, build '+m.build)" "$MAN")"

# ---- الداتابيز ----
DB="$OUT/wasla-$STAMP.db"
curl -fsS -H "$H" -D "$OUT/db-$STAMP.headers" "$BASE/backup-pull/db" -o "$DB"
DB_SHA=$(sha256sum "$DB" | cut -d' ' -f1)
HDR_SHA=$(grep -i '^x-backup-sha256:' "$OUT/db-$STAMP.headers" | tr -d '\r' | awk '{print $2}')
[ "$DB_SHA" = "$HDR_SHA" ] || { echo "db sha256 mismatch: $DB_SHA vs header $HDR_SHA" >&2; exit 3; }

# ---- أرشيف الملفات (لما القائمة تتغير) ----
LIST_SHA=$(node -e "console.log(require(process.argv[1]).uploads.listSha256)" "$MAN")
PREV=$( [ -f "$STATE" ] && node -e "try{console.log(require(process.argv[1]).uploadsListSha256||'')}catch(e){console.log('')}" "$STATE" || echo "")
UP_FILE=""
UP_SHA=""
SKIPPED=0
if [ "${DB_ONLY:-0}" = "1" ]; then
  SKIPPED=1
elif [ "$LIST_SHA" = "$PREV" ] && [ "${FORCE_UPLOADS:-0}" != "1" ]; then
  SKIPPED=1
else
  UP_FILE="$OUT/wasla-$STAMP-uploads.tar"
  curl -fsS -H "$H" -D "$OUT/up-$STAMP.headers" "$BASE/backup-pull/uploads" -o "$UP_FILE"
  # الأرشيف سليم؟ قائمة الملفات جواه لازم تطابق العدد في المانيفست.
  GOT=$(tar -tf "$UP_FILE" | grep -v '/$' | wc -l | tr -d ' ')
  WANT=$(node -e "console.log(require(process.argv[1]).uploads.files)" "$MAN")
  [ "$GOT" = "$WANT" ] || { echo "tar has $GOT files, manifest says $WANT" >&2; exit 4; }
  UP_SHA=$(sha256sum "$UP_FILE" | cut -d' ' -f1)
fi

FILES=$(node -e "console.log(require(process.argv[1]).uploads.files)" "$MAN")
BYTES=$(node -e "console.log(require(process.argv[1]).uploads.bytes)" "$MAN")
printf '{"at":"%s","uploadsListSha256":"%s","dbFile":"%s","dbSha256":"%s","uploadsFile":"%s","uploadsSha256":"%s","uploadsFiles":%s,"uploadsBytes":%s}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$LIST_SHA" "$DB" "$DB_SHA" "${UP_FILE:-}" "${UP_SHA:-}" "$FILES" "$BYTES" > "$STATE.tmp"
mv "$STATE.tmp" "$STATE"

node -e 'const s=require(process.argv[1]);console.log(JSON.stringify({db_file:s.dbFile,db_sha256:s.dbSha256,uploads_file:s.uploadsFile||null,uploads_sha256:s.uploadsSha256||null,files:s.uploadsFiles,bytes:s.uploadsBytes,skipped_uploads:!(s.uploadsFile),manifest:process.argv[2]}))' "$STATE" "$MAN"

#!/bin/sh
# Wasla backup puller. Downloads the DB nightly and stages only media deltas for Drive.
# This client never writes to the server or deletes anything from Drive.
#
# Usage:
#   BACKUP_PULL_TOKEN=<token> PREVIOUS_MANIFEST=<verified Drive manifest path> ./pull-backup.sh
#   or RAILWAY_TOKEN_FILE=<path> ... ./pull-backup.sh
#
# Options:
#   OUT=/downloads/wasla-backup
#   PREVIOUS_MANIFEST=<latest successfully verified incremental manifest from Drive>
#   FULL_ARCHIVE=1       force a new full media base (also used automatically after a gap)
#   DB_ONLY=1            download only the DB; does not advance the media chain
#   RAILWAY_CLI=railway
#
# The final JSON line reports the plan. Upload and download-verify every listed DB/part,
# then run incremental.py finalize with the exact Drive file IDs and downloaded paths.
set -eu

BASE=${BASE:-https://wasla-chat-production.up.railway.app}
OUT=${OUT:-/downloads/wasla-backup}
RAILWAY_CLI=${RAILWAY_CLI:-railway}
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
HELPER="$SCRIPT_DIR/incremental.py"
BACKUP_PHASE='تهيئة النسخة'
backup_log_failure() {
  rc=$?
  if [ "$rc" -ne 0 ]; then
    printf 'النسخة فشلت: %s — تعذّر إكمال الأمر (exit %s) — مفيش إيصال اتسجل\n' "$BACKUP_PHASE" "$rc" >&2
  fi
}
trap backup_log_failure EXIT
trap 'BACKUP_PHASE="إشارة توقف"; exit 1' HUP INT TERM
STAMP=$(TZ=Africa/Cairo date +%Y%m%d-%H%M)
BACKUP_DATE=$(TZ=Africa/Cairo date +%F)
LAST_RECEIPT_AGE=$(curl -fsS --max-time 10 "$BASE/healthz" 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const o=JSON.parse(s).offsite||{};process.stdout.write(o.ageHours==null?'لا يوجد':String(o.ageHours))})" 2>/dev/null || printf 'غير متاح')
printf 'بدء النسخة: %s — العنوان المستهدف %s — آخر إيصال عمره %s ساعة\n' "$BACKUP_DATE" "$BASE" "$LAST_RECEIPT_AGE"
BACKUP_PHASE='تهيئة مجلد النسخة'
mkdir -p "$OUT"

if [ -z "${BACKUP_PULL_TOKEN:-}" ]; then
  BACKUP_PHASE='التحقق من صلاحية سحب النسخة'
  if [ -z "${RAILWAY_TOKEN_FILE:-}" ]; then
    echo "need BACKUP_PULL_TOKEN or RAILWAY_TOKEN_FILE" >&2
    exit 2
  fi
  RAILWAY_TOKEN=$(cat "$RAILWAY_TOKEN_FILE") "$RAILWAY_CLI" variable list --json > "$OUT/vars.json"
  BACKUP_PULL_TOKEN=$(node -e "const v=require(process.argv[1]);process.stdout.write(require('crypto').createHmac('sha256',v.ADMIN_PATH).update('wasla-backup-pull-v1').digest('hex'))" "$OUT/vars.json")
fi

BACKUP_PHASE='قراءة بيان الخادم'
H="X-Backup-Token: $BACKUP_PULL_TOKEN"
MAN="$OUT/manifest-$STAMP.json"
curl -fsS -H "$H" "$BASE/backup-pull/manifest" -o "$MAN"
python3 - "$MAN" <<'PY'
import json,sys
m=json.load(open(sys.argv[1],encoding='utf-8'))
u=m['uploads']
print(f"manifest: {u['files']} files, {u['bytes']} bytes, list {u['listSha256']}, newest {u.get('newestMtime')}, db {(m.get('db') or {}).get('bytes',0)} bytes, build {m.get('build')}")
PY

# ---- DB snapshot, always ----
BACKUP_PHASE='سحب لقطة قاعدة البيانات'
DB="$OUT/wasla-$STAMP.db"
curl -fsS -H "$H" -D "$OUT/db-$STAMP.headers" "$BASE/backup-pull/db" -o "$DB"
BACKUP_PHASE='التحقق من لقطة قاعدة البيانات'
DB_SHA=$(sha256sum "$DB" | cut -d' ' -f1)
DB_BYTES=$(wc -c < "$DB" | tr -d ' ')
HDR_SHA=$(grep -i '^x-backup-sha256:' "$OUT/db-$STAMP.headers" | tr -d '\r' | awk '{print $2}')
HDR_BYTES=$(grep -i '^x-backup-bytes:' "$OUT/db-$STAMP.headers" | tr -d '\r' | awk '{print $2}')
[ "$DB_SHA" = "$HDR_SHA" ] || { echo "db sha256 mismatch: $DB_SHA vs header $HDR_SHA" >&2; exit 3; }
[ "$DB_BYTES" = "$HDR_BYTES" ] || { echo "db size mismatch: $DB_BYTES vs header $HDR_BYTES" >&2; exit 3; }

if [ "${DB_ONLY:-0}" = "1" ]; then
  python3 - "$MAN" "$DB" "$DB_SHA" <<'PY'
import json,sys
m=json.load(open(sys.argv[1],encoding='utf-8'))
print(json.dumps({'mode':'db-only','db_file':sys.argv[2],'db_sha256':sys.argv[3],
 'files':m['uploads']['files'],'bytes':m['uploads']['bytes'],
 'media_chain_advanced':False},ensure_ascii=False))
PY
  exit 0
fi

BACKUP_PHASE='مقارنة البيان السابق'
if [ -n "${PREVIOUS_MANIFEST:-}" ]; then
  if [ "${FULL_ARCHIVE:-0}" = "1" ]; then
    NEED_ARCHIVE=$(python3 "$HELPER" needs-archive --server-manifest "$MAN" --previous-manifest "$PREVIOUS_MANIFEST" --force-full)
  else
    NEED_ARCHIVE=$(python3 "$HELPER" needs-archive --server-manifest "$MAN" --previous-manifest "$PREVIOUS_MANIFEST")
  fi
elif [ "${FULL_ARCHIVE:-0}" = "1" ]; then
  NEED_ARCHIVE=$(python3 "$HELPER" needs-archive --server-manifest "$MAN" --force-full)
else
  NEED_ARCHIVE=$(python3 "$HELPER" needs-archive --server-manifest "$MAN")
fi

UP="$OUT/wasla-$STAMP-server-uploads.tar"
if [ "$NEED_ARCHIVE" = "yes" ]; then
  BACKUP_PHASE='سحب أرشيف الوسائط للتحقق من التغييرات'
  curl -fsS -H "$H" -D "$OUT/up-$STAMP.headers" "$BASE/backup-pull/uploads" -o "$UP"
  BACKUP_PHASE='التحقق من أرشيف الوسائط'
  HDR_LIST=$(grep -i '^x-backup-list-sha256:' "$OUT/up-$STAMP.headers" | tr -d '\r' | awk '{print $2}')
  HDR_FILES=$(grep -i '^x-backup-files:' "$OUT/up-$STAMP.headers" | tr -d '\r' | awk '{print $2}')
  HDR_BYTES=$(grep -i '^x-backup-bytes:' "$OUT/up-$STAMP.headers" | tr -d '\r' | awk '{print $2}')
  EXPECTED=$(python3 -c "import json,sys;u=json.load(open(sys.argv[1],encoding='utf-8'))['uploads'];print(str(u['files'])+' '+str(u['bytes'])+' '+u['listSha256'])" "$MAN")
  EXPECTED_FILES=$(printf '%s\n' "$EXPECTED" | awk '{print $1}')
  EXPECTED_BYTES=$(printf '%s\n' "$EXPECTED" | awk '{print $2}')
  LIST_SHA=$(printf '%s\n' "$EXPECTED" | awk '{print $3}')
  [ "$HDR_LIST" = "$LIST_SHA" ] || { echo "uploads list fingerprint mismatch: $HDR_LIST vs $LIST_SHA" >&2; exit 4; }
  [ "$HDR_FILES" = "$EXPECTED_FILES" ] || { echo "uploads file count mismatch: $HDR_FILES vs $EXPECTED_FILES" >&2; exit 4; }
  [ "$HDR_BYTES" = "$EXPECTED_BYTES" ] || { echo "uploads size mismatch: $HDR_BYTES vs $EXPECTED_BYTES" >&2; exit 4; }
fi

# This stages a full base only when needed; otherwise it writes a TAR containing
# only added/changed files, plus a plan carrying deletion tombstones and the full index.
# It does not mutate local state. The next run's state comes from a verified Drive manifest.
BACKUP_PHASE='بناء خطة النسخة'
if [ -n "${PREVIOUS_MANIFEST:-}" ]; then
  if [ "${FULL_ARCHIVE:-0}" = "1" ]; then
    python3 "$HELPER" build --server-manifest "$MAN" --previous-manifest "$PREVIOUS_MANIFEST" \
      --uploads-tar "$UP" --db-file "$DB" --out-dir "$OUT" --stamp "$STAMP" --force-full
  elif [ "$NEED_ARCHIVE" = "yes" ]; then
    python3 "$HELPER" build --server-manifest "$MAN" --previous-manifest "$PREVIOUS_MANIFEST" \
      --uploads-tar "$UP" --db-file "$DB" --out-dir "$OUT" --stamp "$STAMP"
  else
    python3 "$HELPER" build --server-manifest "$MAN" --previous-manifest "$PREVIOUS_MANIFEST" \
      --db-file "$DB" --out-dir "$OUT" --stamp "$STAMP"
  fi
elif [ "${FULL_ARCHIVE:-0}" = "1" ]; then
  python3 "$HELPER" build --server-manifest "$MAN" --uploads-tar "$UP" --db-file "$DB" \
    --out-dir "$OUT" --stamp "$STAMP" --force-full
else
  python3 "$HELPER" build --server-manifest "$MAN" --uploads-tar "$UP" --db-file "$DB" \
    --out-dir "$OUT" --stamp "$STAMP"
fi
BACKUP_PHASE='تم تجهيز الخطة؛ بانتظار رفع Drive والتحقق وإرسال الإيصال'

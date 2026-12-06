'use strict';
// Old local photo posts predate stored dimensions. Read bounded headers only;
// never rewrite images or trust arbitrary database paths.
const fs = require('fs');
const uploads = require('./uploads');
const HEADER_LIMIT = 256 * 1024;
function backfillPhotoDimensions(db, dir) {
  const result = { scanned: 0, updated: 0, skipped: 0 };
  const rows = db.all("SELECT id, file FROM posts WHERE kind = 'photo' AND (COALESCE(photo_w,0) <= 0 OR COALESCE(photo_h,0) <= 0)");
  for (const row of rows) {
    result.scanned++;
    const file = uploads.filePath(dir, row.file);
    if (!file) { result.skipped++; continue; }
    let fd;
    try {
      // No symlinks: dimensions must come from a regular upload in this directory.
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) { result.skipped++; continue; }
      const buf = Buffer.alloc(Math.min(HEADER_LIMIT, stat.size));
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      const ext = row.file.split('.').pop();
      const size = uploads.imageSize(buf.subarray(0, n), ext);
      if (!size) { result.skipped++; continue; }
      db.run('UPDATE posts SET photo_w = ?, photo_h = ? WHERE id = ?', size.w, size.h, row.id);
      result.updated++;
    } catch (_) { result.skipped++; }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return result;
}
module.exports = { backfillPhotoDimensions, HEADER_LIMIT };

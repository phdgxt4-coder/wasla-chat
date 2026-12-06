import { mkdtempSync, writeFileSync, readFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { backfillPhotoDimensions } = require('../src/photo-dimensions');
const { openDatabase } = require('../src/db');
const dir = mkdtempSync(join(tmpdir(), 'wasla-photo-backfill-'));
let failures=0;
function ok(c,label){console.log((c?'PASS ':'FAIL ')+label);if(!c)failures++;}
const db=openDatabase(join(dir,'db.sqlite'));
try {
  db.run("INSERT INTO users (id,username,name,pass_hash,created_at) VALUES (1,'qa','qa','unused',1)");
  const a='a'.repeat(32)+'.png',b='b'.repeat(32)+'.png',c='c'.repeat(32)+'.jpg',d='d'.repeat(32)+'.png';
  const png=Buffer.alloc(40);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.writeUInt32BE(640,16);png.writeUInt32BE(480,20);
  writeFileSync(join(dir,a),png);writeFileSync(join(dir,c),Buffer.from('broken'));symlinkSync(join(dir,a),join(dir,d));
  const insert=(kind,file,w=null,h=null)=>Number(db.run('INSERT INTO posts (user_id,kind,body,file,photo_w,photo_h,created_at) VALUES (1,?,?,?,?,?,1)',kind,'',file,w,h).lastInsertRowid);
  const valid=insert('photo',a),missing=insert('photo',b),bad=insert('photo',c),unsafe=insert('photo','../outside.png'),link=insert('photo',d),existing=insert('photo',a,12,34),video=insert('video',a),partial=insert('photo',a,640,null);
  const result=backfillPhotoDimensions(db,dir);
  ok(result.scanned===6&&result.updated===2&&result.skipped===4,'backfills only valid missing dimensions, skips unavailable/unsafe headers');
  const row=db.get('SELECT photo_w,photo_h FROM posts WHERE id=?',valid);
  ok(row.photo_w===640&&row.photo_h===480,'old photo dimensions populated');
  ok(db.get('SELECT photo_h FROM posts WHERE id=?',partial).photo_h===480,'partial dimensions repaired');
  ok(db.get('SELECT photo_w FROM posts WHERE id=?',existing).photo_w===12,'existing metadata preserved');
  ok(db.get('SELECT photo_w FROM posts WHERE id=?',video).photo_w===null,'non-photo untouched');
  ok(readFileSync(join(dir,a)).equals(png),'original file bytes unchanged');
  ok(backfillPhotoDimensions(db,dir).updated===0,'repeat startup is idempotent');
  ok(db.get('SELECT count(*) n FROM posts').n===8,'no posts deleted');
} finally { db.close();rmSync(dir,{recursive:true,force:true}); }
if(failures)process.exit(1);
console.log('ALL PASS');

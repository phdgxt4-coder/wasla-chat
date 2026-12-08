// Schema migration coverage. All databases live in a temporary directory.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { openDatabase } from '../src/db.js';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const dir = mkdtempSync(join(tmpdir(), 'wasla-migration-'));
let failures = 0;
function check(condition, label) {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${label}`);
  if (!condition) failures++;
}
try {
  const legacyPath = join(dir, 'legacy.db');
  const legacy = new Database(legacyPath);
  legacy.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      is_bot INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      ts INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      cid TEXT,
      UNIQUE (from_id, cid)
    );
    CREATE TABLE chat_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      creator_id INTEGER,
      key_epoch INTEGER NOT NULL DEFAULT 1,
      needs_rotation INTEGER NOT NULL DEFAULT 0,
      invite_hash TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX messages_to_status ON messages(to_id, status, id);
    INSERT INTO users (username, name, pass_hash, created_at) VALUES ('legacy_a', 'legacy_a', 'hash', 1);
    INSERT INTO users (username, name, pass_hash, created_at) VALUES ('legacy_b', 'legacy_b', 'hash', 1);
    INSERT INTO messages (from_id, to_id, text, ts, status, cid) VALUES (1, 2, 'ciphertext', 2, 'read', 'c1');
    INSERT INTO chat_groups (name, created_at) VALUES ('legacy group', 1);
  `);
  legacy.close();

  const old = openDatabase(legacyPath);
  const columns = old.all('PRAGMA table_info(messages)').map(c => c.name);
  check(!columns.includes('status'), 'legacy message status column is removed');
  check(!old.all("PRAGMA index_list('messages')").some(i => i.name === 'messages_to_status'), 'legacy status index is removed');
  check(old.get('SELECT text, cid FROM messages WHERE id = 1')?.text === 'ciphertext', 'legacy message contents and idempotency key are preserved');
  check(!!old.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'chat_reads'"), 'local unread cursor table is added to legacy database');
  const legacyGroup = old.get('SELECT mod_add_members, mod_pin_messages, mod_delete_messages FROM chat_groups WHERE id = 1');
  check(legacyGroup && legacyGroup.mod_add_members === 1 && legacyGroup.mod_pin_messages === 1 && legacyGroup.mod_delete_messages === 1, 'legacy groups keep the existing moderator capabilities after migration');
  old.close();

  const freshPath = join(dir, 'fresh.db');
  const fresh = openDatabase(freshPath);
  const freshColumns = fresh.all('PRAGMA table_info(messages)').map(c => c.name);
  check(!freshColumns.includes('status') && freshColumns.includes('cid'), 'fresh database has message identifiers but no status column');
  check(!!fresh.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'chat_reads'"), 'fresh database creates local unread cursor table');
  fresh.run("INSERT INTO chat_groups (name, created_at) VALUES ('fresh group', 1)");
  const freshGroup = fresh.get('SELECT mod_add_members, mod_pin_messages, mod_delete_messages FROM chat_groups WHERE id = 1');
  check(freshGroup && freshGroup.mod_add_members === 1 && freshGroup.mod_pin_messages === 1 && freshGroup.mod_delete_messages === 1, 'new groups default to the existing moderator capabilities');
  fresh.close();
} catch (error) {
  console.error(error);
  failures++;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (failures) process.exitCode = 1;
else console.log('all migration checks passed');

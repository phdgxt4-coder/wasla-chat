// Test-only fixture: mark greetings played in an isolated temporary test database.
// Tests that are not about the onboarding gate should start with an active session,
// just as a real member would after listening. Never pass production DATA_DIR here.
import Database from 'better-sqlite3';
import { join } from 'node:path';

export function completeTestGreetings(dataDir) {
  if (!dataDir || !String(dataDir).startsWith('/tmp/wasla-')) {
    throw new Error('greeting fixture only accepts an isolated /tmp/wasla-* database');
  }
  const db = new Database(join(dataDir, 'wasla.db'), { timeout: 2000 });
  try {
    const now = Date.now();
    return db.prepare(`UPDATE greetings SET played_at = ?, played_ms = 21000
      WHERE played_at IS NULL AND user_id IN (SELECT id FROM users)`).run(now).changes;
  } finally {
    db.close();
  }
}

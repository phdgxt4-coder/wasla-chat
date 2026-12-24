'use strict';
// Storage layer. Uses better-sqlite3 when it loads; otherwise falls back to the
// built-in node:sqlite module (Node 22.13+), which needs no native install.
const fs = require('fs');
const path = require('path');

// Columns added after the first release. Existing databases are migrated on boot.
const USER_COLUMNS = {
  bio: 'TEXT',          // نبذة قصيرة يكتبها صاحب الحساب
  avatar: 'TEXT',        // uploaded file name of the profile photo (in the uploads folder)
  cover: 'TEXT',         // uploaded file name of the cover photo
  email: 'TEXT',         // linked Gmail address (optional)
  email_at: 'INTEGER',   // when the Gmail address was linked
  pub_key: 'TEXT',       // end-to-end public key (JSON JWK). The server never sees the private key.
  wrapped_key: 'TEXT',   // private key wrapped with a key derived from the password (JSON: salt, iv, ct)
  is_private: 'INTEGER NOT NULL DEFAULT 0', // private account: posts and photos only for followers
  named: 'INTEGER NOT NULL DEFAULT 0', // 1 = the person picked their own display name (not the username)
  // Account lifecycle: last time the member opened the app (a signed-in request or a sign-in), and the time the
  // inactivity warning email was sent (cleared when the member is active again).
  last_active: 'INTEGER',
  warned_at: 'INTEGER',
  title: 'TEXT',           // لقب العضو من مكتبة الألقاب (بادج جنب الاسم)
  recovery_key: 'TEXT',  // private key wrapped with the recovery key passphrase (JSON blob), so a password reset can keep old messages readable
  // رقم الهاتف (اختياري وقت التسجيل). بنخزنه زي ما اتكتب من غير مسافات، ومش بنستخدمه في أي حاجة تانية لحد دلوقتي.
  phone: 'TEXT',
  // التسجيل بقى بيطلب إيميل متأكد. must_verify = 1 معناها حساب اتولد بالتسجيل الجديد ولسه ما أكدش،
  // و pending_email هو العنوان اللي مستني تأكيده. الحسابات القديمة كلها must_verify = 0 وبتشتغل زي ما هي.
  must_verify: 'INTEGER NOT NULL DEFAULT 0',
  pending_email: 'TEXT',
};

// Post columns added later: video posts keep only an external link.
const POST_COLUMNS = {
  surface: 'TEXT',
  source_handle: 'TEXT',
  source_video_id: 'TEXT',
  source_batch: 'TEXT',
  music_start: 'INTEGER NOT NULL DEFAULT 0',
  music_len: 'INTEGER NOT NULL DEFAULT 30',
  video_url: 'TEXT',
  video_host: 'TEXT',
  shares: 'INTEGER NOT NULL DEFAULT 0', // how many times the reel was sent in a message
  photo_w: 'INTEGER', // عرض الصورة بالبكسل (بنحجزه في الصفحة قبل ما الصورة تنزل)
  photo_h: 'INTEGER',
  audio_dur: 'INTEGER', // مدة المنشور الصوتي بالثواني (kind='audio')
};

// Message columns added later: kind (text or voice), file (voice blob name), enc (1 = end-to-end ciphertext).
const MESSAGE_COLUMNS = {
  kind: "TEXT NOT NULL DEFAULT 'text'",
  file: 'TEXT',
  enc: 'INTEGER NOT NULL DEFAULT 0',
  reply_to: 'INTEGER',   // id of the message this one answers (same chat)
  reel_post_id: 'INTEGER', // the reel shared in this message, so the post counts a share
  edited_at: 'INTEGER',  // last edit time (text messages only)
  deleted_at: 'INTEGER', // set when the sender deletes it; text and file are cleared
  expires_at: 'INTEGER', // disappearing messages: removed by the sweep after this time
  fwd_from: 'INTEGER',   // original sender when this message was forwarded (metadata only)
  // بطاقة إجراء جهّزها مساعد وصلة: الرسالة دي مش نص عادي، هي طلب مستني تأكيد العضو.
  bot_action_id: 'INTEGER',
};

// Story columns added after the original photo-only release. Existing rows remain valid
// photo stories and receive the conservative defaults below during boot.
const STORY_COLUMNS = {
  kind: "TEXT NOT NULL DEFAULT 'photo'",
  bg_idx: 'INTEGER NOT NULL DEFAULT 0',
  text: 'TEXT',
  caption: 'TEXT',
  audience: "TEXT NOT NULL DEFAULT 'all'",
  audio_file: 'TEXT',
  audio_type: 'TEXT',
  music_name: 'TEXT',
  music_track_id: 'INTEGER',
  music_start: 'INTEGER NOT NULL DEFAULT 0',
  music_len: 'INTEGER NOT NULL DEFAULT 30',
};

function openDatabase(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let db, engine;
  try {
    const Better = require('better-sqlite3');
    db = new Better(file);
    engine = 'better-sqlite3';
  } catch (e) {
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(file);
    engine = 'node:sqlite';
  }
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      is_bot INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS contacts (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contact_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, contact_id)
    );
    -- Explicit opt-in for sending only the Wasla bot chat to Google Gemini.
    -- No prompt text, IP address, or device/session data is recorded here.
    CREATE TABLE IF NOT EXISTS bot_consents (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      accepted_at INTEGER NOT NULL,
      terms_version TEXT NOT NULL
    );
    -- عدّاد ردود المساعد في اليوم (تاريخ UTC): بيفضل بعد إعادة التشغيل عشان السقف يبقى صلب.
    CREATE TABLE IF NOT EXISTS bot_usage (
      day TEXT PRIMARY KEY,
      replies INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      ts INTEGER NOT NULL,
      cid TEXT,
      UNIQUE (from_id, cid)
    );
    CREATE INDEX IF NOT EXISTS messages_pair ON messages(from_id, to_id, id);
    -- ألبوم صور في الشات: صف لكل صورة في الرسالة الواحدة (الأولى برضه في messages.file).
    CREATE TABLE IF NOT EXISTS message_photos (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      n INTEGER NOT NULL,
      name TEXT NOT NULL,
      PRIMARY KEY (message_id, n)
    );
    CREATE TABLE IF NOT EXISTS chat_reads (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      peer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_message_id INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, peer_id)
    );
    CREATE INDEX IF NOT EXISTS chat_reads_peer ON chat_reads(peer_id, user_id);
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,            -- 'text' or 'photo'
      body TEXT NOT NULL DEFAULT '',
      file TEXT,                     -- uploaded photo file name (photo posts only)
      video_url TEXT,                -- رابط الفيديو على مستضيف خارجي (video posts only)
      video_host TEXT,               -- اسم المزوّد اللي شال الفيديو (cloudinary...)
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS posts_id ON posts(id);
    -- صور البوست الواحد (لينك/ألبوم): ملف لكل صف، والبوست نفسه file فاضي.
    CREATE TABLE IF NOT EXISTS post_photos (
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      n INTEGER NOT NULL,
      file TEXT NOT NULL,
      w INTEGER,
      h INTEGER,
      PRIMARY KEY (post_id, n)
    );
    CREATE TABLE IF NOT EXISTS post_likes (
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS post_saves (
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS post_comments_post ON post_comments(post_id, id);
    CREATE TABLE IF NOT EXISTS post_tags (
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      tag TEXT NOT NULL,             -- الوسم بحروف صغيرة (من غير #)
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, tag)
    );
    CREATE INDEX IF NOT EXISTS post_tags_tag ON post_tags(tag, post_id);
    CREATE TABLE IF NOT EXISTS watched_videos (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      session TEXT NOT NULL,          -- الجلسة اللي اتفرج فيها آخر مرة (كوكي المتصفح)
      watched_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, post_id)
    );
    CREATE INDEX IF NOT EXISTS watched_videos_user ON watched_videos(user_id, session);
    CREATE TABLE IF NOT EXISTS greeting_sends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_by INTEGER,
      kind TEXT NOT NULL,
      mode TEXT,
      recipients INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS greetings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      send_id INTEGER,
      kind TEXT NOT NULL,
      created_by INTEGER,
      created_at INTEGER NOT NULL,
      played_at INTEGER,
      played_ms INTEGER,
      title TEXT
    );
    CREATE INDEX IF NOT EXISTS greetings_user ON greetings(user_id, played_at);
    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS stories_expires ON stories(expires_at);
    CREATE TABLE IF NOT EXISTS music_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist TEXT NOT NULL DEFAULT '',
      lyrics TEXT NOT NULL DEFAULT '',
      file TEXT NOT NULL UNIQUE,
      mime TEXT NOT NULL DEFAULT 'audio/mpeg',
      created_at INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS music_tracks_active ON music_tracks(active, created_at DESC);
    CREATE TABLE IF NOT EXISTS email_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL,         -- 'link' (connect Gmail) or 'reset' (password reset)
      code_hash TEXT NOT NULL,
      target TEXT,                   -- Gmail address the code was sent to
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS email_codes_user ON email_codes(user_id, purpose, id);
    CREATE TABLE IF NOT EXISTS message_likes (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (message_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS comment_likes (
      comment_id INTEGER NOT NULL REFERENCES post_comments(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (comment_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS blobs (
      name TEXT PRIMARY KEY,         -- encrypted voice file in the uploads folder
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attached INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `);

  // Social tables (phase one). Added on boot if missing; nothing is dropped.
  db.exec(`
    CREATE TABLE IF NOT EXISTS follows (
      follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (follower_id, followee_id)
    );
    CREATE INDEX IF NOT EXISTS follows_followee ON follows(followee_id);
    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (blocker_id, blocked_id)
    );
    CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks(blocked_id);
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,            -- like, comment, follow, message
      ref_id INTEGER,                -- post id (like, comment) when there is one
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read, id);
  `);

  // Reactions, disappearing-message timers, follow requests. Added on boot if missing.
  db.exec(`
    CREATE TABLE IF NOT EXISTS reactions (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (message_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS chat_timers (
      lo_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      hi_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      seconds INTEGER NOT NULL DEFAULT 0,  -- 0 = off, 86400 = 24 h, 604800 = 7 days
      PRIMARY KEY (lo_id, hi_id)
    );
    CREATE TABLE IF NOT EXISTS chat_pins (
      lo_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      hi_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message_id INTEGER NOT NULL,
      pinned_by INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (lo_id, hi_id)
    );
    CREATE TABLE IF NOT EXISTS follow_requests (
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (requester_id, target_id)
    );
    CREATE INDEX IF NOT EXISTS follow_requests_target ON follow_requests(target_id);
  `);

  // Add missing user columns (older databases). Never drops anything.
  const have = new Set(all0(db, 'PRAGMA table_info(users)').map(r => r.name));
  for (const [col, type] of Object.entries(USER_COLUMNS)) {
    if (!have.has(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} ${type}`);
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL');
  // تأكيد الإيميل بضغطة واحدة من الرسالة: توكن بيتخزن هاشه بس، وبيتستخدم مرة واحدة.
  try {
    const ecHave = new Set(all0(db, 'PRAGMA table_info(email_codes)').map(r => r.name));
    if (!ecHave.has('link_token_hash')) db.exec('ALTER TABLE email_codes ADD COLUMN link_token_hash TEXT');
  } catch (e) { /* الجدول لسه بيتعمل */ }
  // سجل محو الحسابات اللي لسه من غير إيميل: صف لكل حساب اتحذف، بأرقام اللي اتشال معاه.
  // مفيش مفتاح أجنبي على users عن قصد: الصف لازم يفضل موجود بعد ما الحساب يتمسح.
  db.exec(`CREATE TABLE IF NOT EXISTS email_sweep_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ran_at INTEGER NOT NULL,
    user_id INTEGER,
    username TEXT,
    pending INTEGER NOT NULL DEFAULT 0,
    counts TEXT,
    files INTEGER NOT NULL DEFAULT 0,
    ok INTEGER NOT NULL DEFAULT 1,
    note TEXT
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS email_sweep_log_ran ON email_sweep_log(ran_at)');
  // حالة المحو: صف واحد بس (id = 1) بيتكتب أول ما دورة المحو تخلص. وجوده معناه «المحو خلص»،
  // يعني مفيش حذف تاني بعد كده مهما اشتغلت الدورة، حتى لو MAIL_SWEEP اتفتح تاني والموعد عدّى.
  // لو صاحب الموقع قرر يعمل محو جديد، بيمسح الصف ده ويحدد MAIL_DEADLINE_AT جديد.
  db.exec(`CREATE TABLE IF NOT EXISTS email_sweep_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    done_at INTEGER NOT NULL,
    deadline_at INTEGER,
    deleted INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0
  )`);
  // إشعار "رقم الهاتف اختياري": صف واحد لكل حساب جاوب، ووجود الصف معناه الإشعار مايتعرضش تاني.
  // الحذف مع الحساب: صاحب الحساب لما يتمسح مفيش حاجة بتفضل باسمه.
  db.exec(`CREATE TABLE IF NOT EXISTS phone_notices (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    answered_at INTEGER NOT NULL,
    choice TEXT NOT NULL
  )`);
  // طابور رسايل مؤجلة: مفتاح الاسترجاع بيتبعت بعد كود التأكيد بفترة، والطابور في القاعدة
  // عشان ما يضيعش لو العملية اتقفلت واشتغلت تاني. الصف بيتمسح بعد الإرسال.
  db.exec(`CREATE TABLE IF NOT EXISTS mail_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    to_email TEXT NOT NULL,
    payload TEXT,
    due_at INTEGER NOT NULL,
    sent_at INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS mail_queue_due ON mail_queue(due_at)');
  const pvHave = new Set(all0(db, 'PRAGMA table_info(posts)').map(r => r.name));
  for (const [col, type] of Object.entries(POST_COLUMNS)) {
    if (!pvHave.has(col)) db.exec(`ALTER TABLE posts ADD COLUMN ${col} ${type}`);
  }
  const mHave = new Set(all0(db, 'PRAGMA table_info(messages)').map(r => r.name));
  for (const [col, type] of Object.entries(MESSAGE_COLUMNS)) {
    if (!mHave.has(col)) db.exec(`ALTER TABLE messages ADD COLUMN ${col} ${type}`);
  }
  // Read state is a per-chat cursor used only for the recipient's unread badge.
  // It is never sent to the sender or exposed as a per-message status.
  // Older databases still carry the column. Drop it when it is there, but never let this
  // cleanup stop the app from booting: a failed DROP must not crash the process.
  if (mHave.has('status')) {
    try {
      db.exec('DROP INDEX IF EXISTS messages_to_status');
      db.exec('ALTER TABLE messages DROP COLUMN status');
    } catch (e) {
      console.warn('status column cleanup skipped:', (e && e.message) || e);
    }
  }
  const sHave = new Set(all0(db, 'PRAGMA table_info(stories)').map(r => r.name));
  for (const [col, type] of Object.entries(STORY_COLUMNS)) {
    if (!sHave.has(col)) db.exec(`ALTER TABLE stories ADD COLUMN ${col} ${type}`);
  }
  const mtHave = new Set(all0(db, 'PRAGMA table_info(music_tracks)').map(r => r.name));
  if (!mtHave.has('from_repo')) db.exec('ALTER TABLE music_tracks ADD COLUMN from_repo INTEGER NOT NULL DEFAULT 0');
  const pHave = new Set(all0(db, 'PRAGMA table_info(posts)').map(r => r.name));
  if (!pHave.has('music_track_id')) db.exec('ALTER TABLE posts ADD COLUMN music_track_id INTEGER');
  // Sessions remember the device name for the "الأجهزة" screen. The last-seen column is gone (no presence data is kept).
  const sesHave = new Set(all0(db, 'PRAGMA table_info(sessions)').map(r => r.name));
  if (!sesHave.has('ua')) db.exec('ALTER TABLE sessions ADD COLUMN ua TEXT');
  if (sesHave.has('last_seen')) db.exec('ALTER TABLE sessions DROP COLUMN last_seen');

  // Greeting rows get their own text (admin sends can carry a custom line).
  const grHave = new Set(all0(db, 'PRAGMA table_info(greetings)').map(r => r.name));
  if (!grHave.has('title')) db.exec('ALTER TABLE greetings ADD COLUMN title TEXT');
  if (!grHave.has('scene')) db.exec('ALTER TABLE greetings ADD COLUMN scene INTEGER');
  if (!grHave.has('started_at')) db.exec('ALTER TABLE greetings ADD COLUMN started_at INTEGER');
  if (!grHave.has('heard_ms')) db.exec('ALTER TABLE greetings ADD COLUMN heard_ms INTEGER');

  // Moderation: reports get a handled flag for the owner dashboard.
  const repHave = new Set(all0(db, 'PRAGMA table_info(reports)').map(r => r.name));
  if (!repHave.has('handled')) db.exec('ALTER TABLE reports ADD COLUMN handled INTEGER NOT NULL DEFAULT 0');
  // بلاغ على منشور أو تعليق: أعمدة إضافية بس (الصفوف القديمة بتفضل بلاغات على حسابات).
  if (!repHave.has('post_id')) db.exec('ALTER TABLE reports ADD COLUMN post_id INTEGER');
  if (!repHave.has('comment_id')) db.exec('ALTER TABLE reports ADD COLUMN comment_id INTEGER');
  db.exec(`
    CREATE TABLE IF NOT EXISTS story_views (
      story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      viewer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewed_at INTEGER NOT NULL,
      PRIMARY KEY (story_id, viewer_id)
    );
    CREATE INDEX IF NOT EXISTS story_views_story ON story_views(story_id, viewed_at);
  `);

  // Small helper: prepared statements are cached per SQL string.
  const cache = new Map();
  const stmt = sql => {
    let s = cache.get(sql);
    if (!s) { s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  const tx = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { try { db.exec('ROLLBACK'); } catch (_) { /* already closed */ } throw e; }
  };
  // Explore (استكشاف): what the member did (interest signals), what they asked to stop seeing, their searches
  // and their discovery preference. Added on boot if missing; nothing existing is changed.
  db.exec(`
    CREATE TABLE IF NOT EXISTS explore_signals (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,          -- like, comment, follow, join, search
      ref_kind TEXT NOT NULL,      -- post, user, group, query
      ref TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS explore_signals_user ON explore_signals(user_id, created_at);
    CREATE TABLE IF NOT EXISTS explore_hidden (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,          -- post, user, topic
      ref TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind, ref)
    );
    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      q TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS search_history_user ON search_history(user_id, id);
    CREATE TABLE IF NOT EXISTS explore_prefs (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      smart INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );
  `);
  db.exec(require('./groups').SCHEMA);
  // Group columns added after the first release: public @username, description, public flag.
  const gcols = db.prepare('PRAGMA table_info(chat_groups)').all().map(c => c.name);
  if (!gcols.includes('username')) db.exec('ALTER TABLE chat_groups ADD COLUMN username TEXT');
  if (!gcols.includes('description')) db.exec("ALTER TABLE chat_groups ADD COLUMN description TEXT NOT NULL DEFAULT ''");
  if (!gcols.includes('is_public')) db.exec('ALTER TABLE chat_groups ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0');
  // إعدادات الجروب (من شاشة معلومات الجروب): صلاحية الرابط، الرسايل القديمة للجداد، صورة، رسايل بتختفي.
  if (!gcols.includes('invite_perm')) db.exec("ALTER TABLE chat_groups ADD COLUMN invite_perm TEXT NOT NULL DEFAULT 'admins'");
  // سجل الجروب للأعضاء الجداد (إضافة بس، من غير مسح): أول رسالة يقدر يقراها العضو، وأول epoch اتسلّم له وقت الانضمام.
  // NULL = يمشي على joined_at لو الجروب «ماتظهرش». 0 = الأدمن بعت له السجل كله.
  const mcols = db.prepare('PRAGMA table_info(group_members)').all().map(c => c.name);
  if (!mcols.includes('history_from')) db.exec('ALTER TABLE group_members ADD COLUMN history_from INTEGER');
  if (!mcols.includes('join_epoch')) db.exec('ALTER TABLE group_members ADD COLUMN join_epoch INTEGER');
  if (!gcols.includes('history_perm')) db.exec("ALTER TABLE chat_groups ADD COLUMN history_perm TEXT NOT NULL DEFAULT 'all'");
  if (!gcols.includes('avatar')) db.exec('ALTER TABLE chat_groups ADD COLUMN avatar TEXT');
  if (!gcols.includes('ttl')) db.exec('ALTER TABLE chat_groups ADD COLUMN ttl INTEGER NOT NULL DEFAULT 0');
  if (!gcols.includes('pinned_id')) db.exec('ALTER TABLE chat_groups ADD COLUMN pinned_id INTEGER');
  if (!gcols.includes('wallpaper')) db.exec('ALTER TABLE chat_groups ADD COLUMN wallpaper TEXT');
  // كود دخول الجروب السري: الأدمن بيشوفه وينسخه، وبيتغيّر أو يتقفل وقت ما يحب.
  if (!gcols.includes('join_code')) db.exec('ALTER TABLE chat_groups ADD COLUMN join_code TEXT');
  if (!gcols.includes('wallpaper_crop')) db.exec('ALTER TABLE chat_groups ADD COLUMN wallpaper_crop TEXT');
  // صلاحيات المشرفين قابلة للإدارة؛ الافتراضيات تحفظ صلاحيات الإصدارات السابقة.
  if (!gcols.includes('mod_add_members')) db.exec('ALTER TABLE chat_groups ADD COLUMN mod_add_members INTEGER NOT NULL DEFAULT 1');
  if (!gcols.includes('mod_pin_messages')) db.exec('ALTER TABLE chat_groups ADD COLUMN mod_pin_messages INTEGER NOT NULL DEFAULT 1');
  if (!gcols.includes('mod_delete_messages')) db.exec('ALTER TABLE chat_groups ADD COLUMN mod_delete_messages INTEGER NOT NULL DEFAULT 1');
  const gmcols = db.prepare('PRAGMA table_info(group_members)').all().map(c => c.name);
  if (!gmcols.includes('muted')) db.exec('ALTER TABLE group_members ADD COLUMN muted INTEGER NOT NULL DEFAULT 0');
  // الجروب السري: جروب عادي + كود دخول لمرة واحدة + منع رجوع. ومش بيتشمسح ابدا.
  if (!gcols.includes('is_secret')) db.exec('ALTER TABLE chat_groups ADD COLUMN is_secret INTEGER NOT NULL DEFAULT 0');
  if (!gcols.includes('secret_slug')) db.exec('ALTER TABLE chat_groups ADD COLUMN secret_slug TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS chat_groups_secret_slug ON chat_groups(secret_slug) WHERE secret_slug IS NOT NULL');
  // صور وفويس في الشات الجماعي: عمود نوع الرسالة والملف المشفر.
  try {
    const mcols = db.prepare('PRAGMA table_info(group_messages)').all().map(c => c.name);
    if (mcols.length) {
      if (!mcols.includes('kind')) db.exec("ALTER TABLE group_messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'");
      if (!mcols.includes('file')) db.exec('ALTER TABLE group_messages ADD COLUMN file TEXT');
      if (!mcols.includes('enc')) db.exec('ALTER TABLE group_messages ADD COLUMN enc INTEGER NOT NULL DEFAULT 0');
    }
  } catch (_) { /* الجدول بيتعمل في groups.js */ }
  db.exec(`CREATE TABLE IF NOT EXISTS secret_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL,
    code_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    used_at INTEGER,
    revoked_at INTEGER
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS secret_codes_lookup ON secret_codes(group_id, code_hash)');
  db.exec(`CREATE TABLE IF NOT EXISTS secret_blocks (
    group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL,
    blocked_at INTEGER NOT NULL,
    PRIMARY KEY (group_id, user_id)
  )`);
  // سجل إجراءات لوحة الإدارة: مين عمل إيه وإمتى. جدول جديد بس، ومفيش فيه أي محتوى رسايل ولا باسوردات.
  db.exec(`CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    admin_id INTEGER NOT NULL,
    admin_name TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    status INTEGER NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS admin_audit_at ON admin_audit(at DESC)');
  // أجهزة موثوقة: جهاز دخل قبل كده بالباسورد الصح بياخد كوكي طويلة، وحدّه في الدخول منفصل عن حظر الاسم والمكان.
  // جدول جديد بس، بيتخزن فيه هاش التوكن مش التوكن نفسه، وبيتمسح مع الحساب (CASCADE).
  db.exec(`CREATE TABLE IF NOT EXISTS trusted_devices (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_used INTEGER NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS trusted_devices_user ON trusted_devices(user_id)');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS chat_groups_username ON chat_groups(username COLLATE NOCASE) WHERE username IS NOT NULL'); // encrypted groups (tables are only added, never changed)
  // نتايج الألعاب: صف واحد لكل لاعب في كل ماتش أونلاين. مفيش حالة وقت اللعب بتتخزن هنا،
  // بس النتيجة النهائية اللي السيرفر حسبها. الجدول جديد وبيتضاف بس، ومحدش بيتعدل.
  db.exec(`CREATE TABLE IF NOT EXISTS game_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    place INTEGER,
    players INTEGER,
    created_at INTEGER NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS game_results_user ON game_results(user_id, game, created_at DESC)');
  require('./games/bustan/schema').install(db);
  // ربط حساب العضو بالمساعد: جداول الإذن والبطاقات والسجل. إضافة بس، ومفيش أي تعديل على جداول موجودة.
  require('./bot-link').install(db);
  // المحفظة المشتركة: جداولها بتتعمل مرة، وأرصدة المزرعة القديمة بتتنقل لها مرة واحدة بس (idempotent)
  require('./wallet').install(db);
  try { require('./wallet').migrateFarm(db); } catch (e) { /* الترحيل مايوقفش البوت */ }
  // Retire only the deleted game's records. Shared balances and other games stay intact.
  tx(() => {
    const results = stmt('DELETE FROM game_results WHERE game = ?').run('foodrush').changes;
    const ledger = stmt('DELETE FROM wallet_ledger WHERE game = ?').run('foodrush').changes;
    if (results || ledger) console.log(`[games] retired kitchen rows: results=${results}, ledger=${ledger}`);
  });
  return {
    engine,
    run: (sql, ...p) => stmt(sql).run(...p),
    get: (sql, ...p) => stmt(sql).get(...p),
    all: (sql, ...p) => stmt(sql).all(...p),
    tx,
    close: () => { try { db.close(); } catch (e) { /* ignore */ } },
  };
}

function all0(db, sql) {
  const s = db.prepare(sql);
  return s.all();
}

module.exports = { openDatabase };

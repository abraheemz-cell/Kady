import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const configuredPath = process.env.DB_PATH || 'server/data/court.sqlite'
const databasePath = configuredPath === ':memory:' ? configuredPath : resolve(process.cwd(), configuredPath)

if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true })

export const db = new DatabaseSync(databasePath)

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'clerk', 'judge')),
    active INTEGER NOT NULL DEFAULT 1,
    permissions_json TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx ON auth_sessions(expires_at);

  CREATE TABLE IF NOT EXISTS workspace_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    state_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS case_records (
    case_id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    court TEXT NOT NULL,
    case_type TEXT NOT NULL,
    status TEXT NOT NULL,
    file_holder TEXT NOT NULL,
    next_session TEXT,
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS case_records_status_idx ON case_records(status);
  CREATE INDEX IF NOT EXISTS case_records_court_idx ON case_records(court);
  CREATE INDEX IF NOT EXISTS case_records_session_idx ON case_records(next_session);

  CREATE TABLE IF NOT EXISTS hearings (
    session_id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES case_records(case_id) ON DELETE CASCADE,
    session_date TEXT NOT NULL,
    session_time TEXT NOT NULL,
    status TEXT NOT NULL,
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS hearings_date_idx ON hearings(session_date, session_time);
  CREATE INDEX IF NOT EXISTS hearings_case_idx ON hearings(case_id);

  CREATE TABLE IF NOT EXISTS workspace_settings (
    setting_key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT,
    created_at TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}'
  );

  CREATE INDEX IF NOT EXISTS audit_log_created_at_idx ON audit_log(created_at);
`)

const usersSchema = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()?.sql || ''
if (usersSchema.includes("role IN ('clerk', 'judge')")) {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN IMMEDIATE;
    CREATE TABLE users_next (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'clerk', 'judge')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    INSERT INTO users_next SELECT id, username, password_salt, password_hash, role, active, NULL, created_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_next RENAME TO users;
    COMMIT;
    PRAGMA foreign_keys = ON;
  `)
}

const userColumns = db.prepare('PRAGMA table_info(users)').all().map((column) => column.name)
if (!userColumns.includes('permissions_json')) {
  db.exec('ALTER TABLE users ADD COLUMN permissions_json TEXT')
}

const initialState = {
  cases: [],
  sessions: [],
  customFields: [],
  visibleColumns: ['رقم القضية', 'الموضوع', 'المحكمة', 'الحالة', 'الجلسة القادمة', 'حائز الملف'],
  savedQueries: [],
  caseTypes: ['مدني', 'تجاري', 'أحوال شخصية', 'جزائي', 'إداري'],
  courts: ['محكمة غرب الأمانة', 'محكمة جنوب الأمانة', 'محكمة تعز الابتدائية', 'محكمة صيرة الابتدائية'],
  departments: ['الدائرة المدنية الأولى', 'الدائرة التجارية الأولى', 'دائرة الأحوال الشخصية'],
  workflowStages: ['مقيدة', 'منظورة', 'مؤجلة', 'للحكم', 'مكتملة'],
  reportOptions: ['القضايا بحسب النوع', 'الجلسات بحسب الدائرة', 'الملفات المنقولة'],
  defaultPage: 'dashboard',
}

db.prepare(`
  INSERT OR IGNORE INTO workspace_state (singleton, state_json, version, updated_at)
  VALUES (1, ?, 1, ?)
`).run(JSON.stringify(initialState), new Date().toISOString())

export function getWorkspaceState() {
  const row = db.prepare('SELECT state_json, version FROM workspace_state WHERE singleton = 1').get()
  return { state: JSON.parse(row.state_json), version: row.version }
}

export function replaceWorkspaceState(state, expectedVersion, userId) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = db.prepare('SELECT version FROM workspace_state WHERE singleton = 1').get()
    if (current.version !== expectedVersion) {
      const error = new Error('Workspace changed on another device')
      error.status = 409
      error.code = 'VERSION_CONFLICT'
      throw error
    }

    const updatedAt = new Date().toISOString()
    const nextVersion = current.version + 1
    syncCaseRecords(state.cases, updatedAt)
    syncHearings(state.sessions, updatedAt)
    syncWorkspaceSettings(state, updatedAt)
    db.prepare('UPDATE workspace_state SET state_json = ?, version = ?, updated_at = ? WHERE singleton = 1')
      .run(JSON.stringify(state), nextVersion, updatedAt)
    db.prepare('INSERT INTO audit_log (user_id, action, entity, created_at, details_json) VALUES (?, ?, ?, ?, ?)')
      .run(userId, 'workspace.update', 'workspace', updatedAt, JSON.stringify({ version: nextVersion }))
    db.exec('COMMIT')
    return { state, version: nextVersion, updatedAt }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function syncCaseRecords(cases, updatedAt) {
  const upsert = db.prepare(`
    INSERT INTO case_records (case_id, subject, court, case_type, status, file_holder, next_session, data_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(case_id) DO UPDATE SET
      subject = excluded.subject,
      court = excluded.court,
      case_type = excluded.case_type,
      status = excluded.status,
      file_holder = excluded.file_holder,
      next_session = excluded.next_session,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `)
  for (const item of cases) {
    upsert.run(item.id, item.subject || '', item.court || '', item.type || '', item.status, item.fileHolder || 'أمين السر', item.session || null, JSON.stringify(item), updatedAt)
  }

  const retained = new Set(cases.map((item) => item.id))
  const remove = db.prepare('DELETE FROM case_records WHERE case_id = ?')
  for (const row of db.prepare('SELECT case_id FROM case_records').all()) {
    if (!retained.has(row.case_id)) remove.run(row.case_id)
  }
}

function syncHearings(sessions, updatedAt) {
  const retained = new Set(sessions.map((item) => item.id))
  const remove = db.prepare('DELETE FROM hearings WHERE session_id = ?')
  for (const row of db.prepare('SELECT session_id FROM hearings').all()) {
    if (!retained.has(row.session_id)) remove.run(row.session_id)
  }

  const upsert = db.prepare(`
    INSERT INTO hearings (session_id, case_id, session_date, session_time, status, data_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      case_id = excluded.case_id,
      session_date = excluded.session_date,
      session_time = excluded.session_time,
      status = excluded.status,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `)
  for (const item of sessions) {
    upsert.run(item.id, item.caseId, item.date, item.time, item.status || 'قادمة', JSON.stringify(item), updatedAt)
  }
}

function syncWorkspaceSettings(state, updatedAt) {
  const upsert = db.prepare(`
    INSERT INTO workspace_settings (setting_key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
  `)
  for (const key of Object.keys(state)) {
    if (key !== 'cases' && key !== 'sessions') upsert.run(key, JSON.stringify(state[key]), updatedAt)
  }
}

export function createUserRecord({ id, username, passwordSalt, passwordHash, role, permissions }) {
  db.prepare(`
    INSERT INTO users (id, username, password_salt, password_hash, role, permissions_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, username, passwordSalt, passwordHash, role, permissions ? JSON.stringify(permissions) : null, new Date().toISOString())
}

export function findUserByUsername(username) {
  return db.prepare('SELECT id, username, password_salt, password_hash, role, active, permissions_json FROM users WHERE username = ?').get(username)
}

export function listUsers() {
  return db.prepare('SELECT id, username, role, active, permissions_json, created_at FROM users ORDER BY created_at ASC').all()
}

export function updateUserRecord(id, { role, active, permissions }) {
  if (role !== undefined) {
    if (!['admin', 'clerk', 'judge'].includes(role)) throw new Error('الدور غير صالح.')
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id)
  }
  if (active !== undefined) db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, id)
  if (permissions !== undefined) {
    db.prepare('UPDATE users SET permissions_json = ? WHERE id = ?').run(JSON.stringify(permissions), id)
  }
}

export function deleteUserRecord(id) {
  db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(id)
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
}

export function findUserById(id) {
  return db.prepare('SELECT id, username, role, active, permissions_json FROM users WHERE id = ?').get(id)
}

export function hasUsers() {
  return Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get())
}

export function createSession(tokenHash, userId, expiresAt) {
  db.prepare('INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash, userId, expiresAt, new Date().toISOString())
}

export function findSession(tokenHash) {
  return db.prepare(`
    SELECT users.id, users.username, users.role, users.permissions_json
    FROM auth_sessions
    INNER JOIN users ON users.id = auth_sessions.user_id
    WHERE auth_sessions.token_hash = ? AND auth_sessions.expires_at > ? AND users.active = 1
  `).get(tokenHash, Date.now())
}

export function deleteSession(tokenHash) {
  db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash)
}

export function recordAudit(userId, action, entity, entityId, details = {}) {
  db.prepare('INSERT INTO audit_log (user_id, action, entity, entity_id, created_at, details_json) VALUES (?, ?, ?, ?, ?, ?)')
    .run(userId, action, entity, entityId ?? null, new Date().toISOString(), JSON.stringify(details))
}

export function expireOldSessions() {
  db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(Date.now())
}

export function closeDatabase() {
  db.close()
}
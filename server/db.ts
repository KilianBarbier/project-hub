import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.PH_DATA_DIR ?? 'data');
mkdirSync(DATA_DIR, { recursive: true });
export const DB_PATH = path.join(DATA_DIR, 'project-hub.db');



function open() {
  const d = new DatabaseSync(DB_PATH);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  // Avant la migration « mémoire » d'une base existante : copie de sécurité (restaurable depuis les réglages).
  const hasProjects = d.prepare("SELECT 1 FROM sqlite_master WHERE name='projects'").get();
  const hasMemory = d.prepare("SELECT 1 FROM sqlite_master WHERE name='memory'").get();
  if (hasProjects && !hasMemory) {
    const dir = path.join(DATA_DIR, 'backups'); mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `project-hub-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}-avant-memoire.db`);
    d.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  }
  migrate(d);
  return d;
}

/** Réouvre la base (après une restauration de sauvegarde). */
export function reopen() {
  try { db.close(); } catch { /* déjà fermée */ }
  db = open();
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  release_stage TEXT NOT NULL DEFAULT 'development',
  version TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS phases (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo',
  criteria TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  depends_on INTEGER REFERENCES phases(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  phase_id INTEGER REFERENCES phases(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  estimate TEXT NOT NULL DEFAULT '',
  criteria TEXT NOT NULL DEFAULT '',
  criteria_met INTEGER NOT NULL DEFAULT 0,
  request_id INTEGER REFERENCES requests(id) ON DELETE SET NULL,
  position INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS task_deps (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  depends_on INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on)
);
CREATE TABLE IF NOT EXISTS features (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  phase_id INTEGER REFERENCES phases(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'not_started',
  criteria TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  feature_id INTEGER REFERENCES features(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  plain TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'bug',
  severity TEXT NOT NULL DEFAULT 'moderate',
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'identified',
  module TEXT NOT NULL DEFAULT '',
  solution TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  analysis TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS maturity (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  dimension TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started',
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (project_id, dimension)
);
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  roles TEXT NOT NULL DEFAULT '[]',
  role_state TEXT NOT NULL DEFAULT 'unidentified',
  proposed_roles TEXT NOT NULL DEFAULT '[]',
  proposal_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  prev_status TEXT,
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  checked_at TEXT,
  last_modified TEXT,
  has_git INTEGER,
  git TEXT,
  removed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_locations_project ON locations(project_id);
CREATE TABLE IF NOT EXISTS location_reports (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  location_ids TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  report TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- GitHub (lecture seule). Le jeton est chiffré (DPAPI sous Windows) et n'est jamais renvoyé par l'API.
CREATE TABLE IF NOT EXISTS github_account (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  login TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  auth_kind TEXT NOT NULL DEFAULT 'token',
  token_enc TEXT NOT NULL,
  token_hint TEXT NOT NULL DEFAULT '',
  scopes TEXT,
  status TEXT NOT NULL DEFAULT 'ok',
  connected_at TEXT NOT NULL DEFAULT (datetime('now')),
  checked_at TEXT
);
CREATE TABLE IF NOT EXISTS gh_repos (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  html_url TEXT NOT NULL DEFAULT '',
  default_branch TEXT NOT NULL DEFAULT '',
  private INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  location_ids TEXT NOT NULL DEFAULT '[]',
  data TEXT,
  synced_at TEXT,
  sync_error TEXT,
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  removed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gh_repos_project ON gh_repos(project_id);
CREATE TABLE IF NOT EXISTS gh_links (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  repo_id INTEGER NOT NULL REFERENCES gh_repos(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  removed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gh_links_project ON gh_links(project_id);
CREATE TABLE IF NOT EXISTS gh_cache (
  url TEXT PRIMARY KEY,
  etag TEXT,
  body TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Assistant en ligne (assistant.ts) : clé chiffrée, et projets que l'utilisateur accepte de partager.
CREATE TABLE IF NOT EXISTS assistant_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  models TEXT NOT NULL DEFAULT '[]',
  key_enc TEXT NOT NULL,
  connected_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS assistant_projects (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS agent_sessions (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent TEXT NOT NULL DEFAULT 'claude-code',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_sync_at TEXT,
  ended_at TEXT,
  ops_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_project ON agent_sessions(project_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_activity_project ON activity(project_id, created_at DESC);
-- Mémoire persistante des agents : décisions, connaissances, mémoire du projet (voir server/memory.ts).
CREATE TABLE IF NOT EXISTS memory (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('project','decision','knowledge')),
  topic TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  rationale TEXT NOT NULL DEFAULT '',
  alternatives TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('user','code','inference','test')),
  confidence TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('low','medium','high')),
  evidence TEXT NOT NULL DEFAULT '',
  files TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disputed','superseded','invalid')),
  validated_at TEXT,
  verified_at TEXT,
  superseded_by INTEGER REFERENCES memory(id) ON DELETE SET NULL,
  conflicts_with TEXT NOT NULL DEFAULT '[]',
  feature_id INTEGER REFERENCES features(id) ON DELETE SET NULL,
  session_id INTEGER REFERENCES agent_sessions(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_memory_project ON memory(project_id, kind, status);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(title, body, rationale, topic, files, content='memory', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS memory_ai AFTER INSERT ON memory BEGIN
  INSERT INTO memory_fts(rowid, title, body, rationale, topic, files) VALUES (new.id, new.title, new.body, new.rationale, new.topic, new.files); END;
CREATE TRIGGER IF NOT EXISTS memory_ad AFTER DELETE ON memory BEGIN
  INSERT INTO memory_fts(memory_fts, rowid, title, body, rationale, topic, files) VALUES ('delete', old.id, old.title, old.body, old.rationale, old.topic, old.files); END;
CREATE TRIGGER IF NOT EXISTS memory_au AFTER UPDATE ON memory BEGIN
  INSERT INTO memory_fts(memory_fts, rowid, title, body, rationale, topic, files) VALUES ('delete', old.id, old.title, old.body, old.rationale, old.topic, old.files);
  INSERT INTO memory_fts(rowid, title, body, rationale, topic, files) VALUES (new.id, new.title, new.body, new.rationale, new.topic, new.files); END;
`;

/** Retour arrière de la migration « mémoire » (scripts/memory-down.mts) : ne touche à aucune autre donnée. */
export const MEMORY_DOWN = `DROP TRIGGER IF EXISTS memory_ai; DROP TRIGGER IF EXISTS memory_ad; DROP TRIGGER IF EXISTS memory_au;
DROP TABLE IF EXISTS memory_fts; DROP TABLE IF EXISTS memory;`;
export const MEMORY_SESSION_COLS = ['goal', 'done', 'remaining', 'files', 'tests', 'next_action'];

function migrate(d: DatabaseSync) {
  d.exec(SCHEMA);
  // Colonnes ajoutées après coup (bases existantes) : ALTER idempotent.
  const cols = (t: string) => new Set((d.prepare(`PRAGMA table_info(${t})`).all() as any[]).map((c) => c.name));
  const add = (t: string, c: string, def: string) => { if (!cols(t).has(c)) d.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
  add('github_account', 'token_expires_at', 'TEXT');
  add('gh_repos', 'access', "TEXT NOT NULL DEFAULT 'unknown'");
  add('gh_repos', 'missing', "TEXT NOT NULL DEFAULT '[]'");
  // Sessions structurées (objectif, fait, reste, fichiers, tests, prochaine action).
  for (const c of MEMORY_SESSION_COLS) add('agent_sessions', c, "TEXT NOT NULL DEFAULT ''");
  // Migration non destructive : l'ancien chemin unique devient un emplacement au rôle non identifié.
  d.exec(`INSERT INTO locations (project_id, path, name, added_at)
    SELECT p.id, p.path, '', p.created_at FROM projects p
    WHERE p.path != '' AND NOT EXISTS (SELECT 1 FROM locations l WHERE l.project_id = p.id)`);
}

export let db = open();

export type Row = Record<string, any>;
export const all = (sql: string, ...p: any[]) => db.prepare(sql).all(...p) as Row[];
export const get = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as Row | undefined;
export const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);

/** Transaction réentrante : les appels imbriqués utilisent des points de sauvegarde. */
let depth = 0;
export function tx<T>(fn: () => T): T {
  const sp = `sp${depth}`;
  db.exec(depth === 0 ? 'BEGIN' : `SAVEPOINT ${sp}`);
  depth++;
  try {
    const r = fn();
    depth--;
    db.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return r;
  } catch (e) {
    depth--;
    db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  }
}

export function log(e: { project_id?: number | null; entity: string; entity_id?: number | null; action: string; summary: string; reason?: string; actor?: string }) {
  run(
    'INSERT INTO activity (project_id, entity, entity_id, action, summary, reason, actor) VALUES (?,?,?,?,?,?,?)',
    e.project_id ?? null, e.entity, e.entity_id ?? null, e.action, e.summary, e.reason ?? '', e.actor ?? 'user',
  );
  if (e.project_id) run("UPDATE projects SET updated_at = datetime('now') WHERE id = ?", e.project_id);
}

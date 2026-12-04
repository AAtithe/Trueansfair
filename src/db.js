import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const SCHEMA_VERSION = 3;
// Oldest version that can be upgraded in place. Version 3 only adds tables.
const MIN_UPGRADABLE = 2;

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  role TEXT,
  focus_segment TEXT,
  weekly_target INTEGER NOT NULL DEFAULT 15,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS jurisdictions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT,
  region TEXT,
  ifrs_status TEXT NOT NULL DEFAULT 'required',
  monitoring_board INTEGER NOT NULL DEFAULT 0,
  asaf INTEGER NOT NULL DEFAULT 0,
  iosco_board INTEGER NOT NULL DEFAULT 0,
  receptiveness INTEGER NOT NULL DEFAULT 3 CHECK (receptiveness BETWEEN 1 AND 5),
  stance TEXT NOT NULL DEFAULT 'neutral',
  owner_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  key_bodies TEXT,
  route TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stakeholders (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'organisation' CHECK (kind IN ('organisation','individual')),
  segment TEXT NOT NULL,
  jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
  country TEXT,
  influence INTEGER NOT NULL DEFAULT 3 CHECK (influence BETWEEN 1 AND 5),
  stance TEXT NOT NULL DEFAULT 'neutral',
  owner_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'identified',
  ask TEXT,
  website TEXT,
  aum_bn REAL,
  action_type TEXT,
  action_date TEXT,
  action_summary TEXT,
  harm_area TEXT,
  amount REAL,
  evidence_url TEXT,
  verified_by INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  verified_at TEXT,
  decline_reason TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  workstream TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'not_started',
  target_date TEXT,
  owner_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  metric TEXT,
  target_value REAL,
  evidence_url TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT,
  email TEXT,
  phone TEXT,
  decision_maker INTEGER NOT NULL DEFAULT 0,
  opted_out INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY,
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id) ON DELETE CASCADE,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  team_member_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  channel TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound','inbound')),
  outcome TEXT NOT NULL,
  summary TEXT,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stage_history (
  id INTEGER PRIMARY KEY,
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id) ON DELETE CASCADE,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  changed_by INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  note TEXT,
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  stakeholder_id INTEGER REFERENCES stakeholders(id) ON DELETE CASCADE,
  assigned_to INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  due_date TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS checkins (
  id INTEGER PRIMARY KEY,
  team_member_id INTEGER NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  led_by INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  checkin_date TEXT NOT NULL,
  wellbeing INTEGER NOT NULL CHECK (wellbeing BETWEEN 1 AND 5),
  workload INTEGER NOT NULL CHECK (workload BETWEEN 1 AND 5),
  wins TEXT,
  blockers TEXT,
  support_needed TEXT,
  actions TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- The public interest legal route: one row per regulator per jurisdiction.
CREATE TABLE IF NOT EXISTS legal_reviews (
  id INTEGER PRIMARY KEY,
  jurisdiction_id INTEGER NOT NULL REFERENCES jurisdictions(id) ON DELETE CASCADE,
  body_type TEXT NOT NULL,
  body_name TEXT NOT NULL,
  stakeholder_id INTEGER REFERENCES stakeholders(id) ON DELETE SET NULL,
  remit_text TEXT,
  remit_source_url TEXT,
  status TEXT NOT NULL DEFAULT 'not_started',
  counsel TEXT,
  opinion_url TEXT,
  conclusion TEXT,
  next_step TEXT,
  next_date TEXT,
  owner_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  notes TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (jurisdiction_id, body_type, body_name)
);

CREATE INDEX IF NOT EXISTS idx_activities_stakeholder ON activities(stakeholder_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_activities_member ON activities(team_member_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(assigned_to, done, due_date);
CREATE INDEX IF NOT EXISTS idx_contacts_stakeholder ON contacts(stakeholder_id);
CREATE INDEX IF NOT EXISTS idx_checkins_member ON checkins(team_member_id, checkin_date);
CREATE INDEX IF NOT EXISTS idx_stakeholders_jurisdiction ON stakeholders(jurisdiction_id);
`;

export function openDb(file = process.env.CRM_DB ?? 'data/crm.db') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const hasTables = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'stakeholders'").get().n > 0;
  if (hasTables && version < MIN_UPGRADABLE) {
    // Never drop data silently. Version 1 only ever held demo data.
    throw new Error(`Database ${file} is schema version ${version}; this build needs ${SCHEMA_VERSION}. Back it up and delete it, then run npm run seed.`);
  }
  db.exec(SCHEMA);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

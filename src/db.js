import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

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

CREATE TABLE IF NOT EXISTS stakeholders (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'organisation' CHECK (kind IN ('organisation','individual')),
  segment TEXT NOT NULL,
  country TEXT,
  influence INTEGER NOT NULL DEFAULT 3 CHECK (influence BETWEEN 1 AND 5),
  stance TEXT NOT NULL DEFAULT 'neutral',
  owner_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'identified',
  ask TEXT,
  website TEXT,
  accounts_period TEXT,
  harm_area TEXT,
  recognition_method TEXT,
  provision_amount REAL,
  evidence_url TEXT,
  in_accounts_at TEXT,
  verified_by INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
  verified_at TEXT,
  decline_reason TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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

CREATE INDEX IF NOT EXISTS idx_activities_stakeholder ON activities(stakeholder_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_activities_member ON activities(team_member_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(assigned_to, done, due_date);
CREATE INDEX IF NOT EXISTS idx_contacts_stakeholder ON contacts(stakeholder_id);
CREATE INDEX IF NOT EXISTS idx_checkins_member ON checkins(team_member_id, checkin_date);
`;

export function openDb(file = process.env.CRM_DB ?? 'data/crm.db') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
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

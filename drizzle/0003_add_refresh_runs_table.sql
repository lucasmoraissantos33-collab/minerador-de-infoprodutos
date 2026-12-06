CREATE TABLE refresh_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger TEXT NOT NULL DEFAULT 'manual',
  focus TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'solicitado',
  summary TEXT,
  sources TEXT,
  requested_at TEXT NOT NULL,
  finished_at TEXT,
  created_at INTEGER NOT NULL
);

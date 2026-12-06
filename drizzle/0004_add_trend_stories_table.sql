CREATE TABLE trend_stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'BR',
  country_name TEXT NOT NULL DEFAULT 'Brasil',
  lat REAL NOT NULL DEFAULT -14.235,
  lng REAL NOT NULL DEFAULT -51.925,
  category TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  why_trending TEXT NOT NULL DEFAULT '',
  buzz_label TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  evidence_url TEXT,
  image_url TEXT,
  observed_at TEXT NOT NULL DEFAULT '2026-12-06',
  created_at INTEGER NOT NULL
);

-- Door pins (SalesRabbit-style), drawn turfs, and hail alert zones.
CREATE TABLE doors (
  id SERIAL PRIMARY KEY,
  rep_id INTEGER REFERENCES reps(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION NOT NULL,
  lon DOUBLE PRECISION NOT NULL,
  address TEXT,
  status TEXT NOT NULL DEFAULT 'not_home',
  name TEXT,
  phone TEXT,
  note TEXT,
  follow_up DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_doors_created ON doors (created_at DESC);
CREATE INDEX idx_doors_rep ON doors (rep_id, created_at DESC);
CREATE INDEX idx_doors_followup ON doors (follow_up) WHERE follow_up IS NOT NULL;

CREATE TABLE turfs (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  polygon JSONB NOT NULL,
  rep_id INTEGER REFERENCES reps(id) ON DELETE SET NULL,
  color TEXT NOT NULL DEFAULT '#2563eb',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE alert_zones (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lon DOUBLE PRECISION NOT NULL,
  radius_mi DOUBLE PRECISION NOT NULL DEFAULT 10,
  min_hail DOUBLE PRECISION NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE zone_alerts (
  zone_id INTEGER NOT NULL REFERENCES alert_zones(id) ON DELETE CASCADE,
  report_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (zone_id, report_key)
);

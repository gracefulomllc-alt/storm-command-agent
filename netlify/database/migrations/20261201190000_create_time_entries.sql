-- Clock in / clock out punches. One open entry (clock_out IS NULL) per rep at a time.
CREATE TABLE time_entries (
  id SERIAL PRIMARY KEY,
  rep_id INTEGER NOT NULL REFERENCES reps(id) ON DELETE CASCADE,
  clock_in TIMESTAMPTZ NOT NULL,
  clock_out TIMESTAMPTZ,
  in_lat DOUBLE PRECISION,
  in_lon DOUBLE PRECISION,
  out_lat DOUBLE PRECISION,
  out_lon DOUBLE PRECISION,
  job_site TEXT,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  break_started_at TIMESTAMPTZ,
  edited_by_manager BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_time_one_open ON time_entries (rep_id) WHERE clock_out IS NULL;
CREATE INDEX idx_time_in ON time_entries (clock_in DESC);

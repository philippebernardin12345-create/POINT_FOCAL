CREATE TABLE IF NOT EXISTS pf_dashboard_settings (
  singleton_id boolean PRIMARY KEY CHECK (singleton_id),
  show_registered_user_count boolean NOT NULL
);

INSERT INTO pf_dashboard_settings (singleton_id, show_registered_user_count)
VALUES (true, true)
ON CONFLICT (singleton_id) DO NOTHING;

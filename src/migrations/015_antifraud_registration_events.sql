CREATE TABLE IF NOT EXISTS public.antifraud_registration_events (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  email_hash char(64),
  whatsapp_hash char(64),
  ip_hash char(64),
  installation_hash char(64),
  user_agent_hash char(64),
  risk_score smallint NOT NULL DEFAULT 0,
  blocked boolean NOT NULL DEFAULT false,
  reason_codes text[] NOT NULL DEFAULT '{}'
);

ALTER TABLE public.antifraud_registration_events ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS antifraud_registration_events_created_idx ON public.antifraud_registration_events (created_at DESC);
CREATE INDEX IF NOT EXISTS antifraud_registration_events_email_created_idx ON public.antifraud_registration_events (email_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS antifraud_registration_events_whatsapp_created_idx ON public.antifraud_registration_events (whatsapp_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS antifraud_registration_events_ip_created_idx ON public.antifraud_registration_events (ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS antifraud_registration_events_installation_created_idx ON public.antifraud_registration_events (installation_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS antifraud_registration_events_user_agent_created_idx ON public.antifraud_registration_events (user_agent_hash, created_at DESC);

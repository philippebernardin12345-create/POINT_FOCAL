ALTER TABLE users
  ADD COLUMN IF NOT EXISTS whatsapp_visible_to_direct_referrals
  BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN users.whatsapp_visible_to_direct_referrals IS
  'Consentement explicite pour partager le numéro WhatsApp avec les filleuls directs.';

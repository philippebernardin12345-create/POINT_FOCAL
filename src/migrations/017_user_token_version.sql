ALTER TABLE users
  ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;

UPDATE users
SET token_version = 0
WHERE token_version IS NULL;

ALTER TABLE users
  ALTER COLUMN token_version SET DEFAULT 0,
  ALTER COLUMN token_version SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_token_version_nonnegative'
      AND conrelid = 'users'::regclass
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_token_version_nonnegative
      CHECK (token_version >= 0) NOT VALID;
  END IF;
END;
$;

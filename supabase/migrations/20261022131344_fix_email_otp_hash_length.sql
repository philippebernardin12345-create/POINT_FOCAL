-- email_otp stores an HMAC-SHA256 hexadecimal digest (64 characters), not the six-digit OTP.
ALTER TABLE public.users
  ALTER COLUMN email_otp TYPE character varying(64);

COMMENT ON COLUMN public.users.email_otp IS
  'HMAC-SHA256 hexadecimal digest of the six-digit email OTP';

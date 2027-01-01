CREATE TABLE IF NOT EXISTS public.pf_entry_assignments AS
SELECT u.id AS user_id, o.id AS opportunity_id, u.id AS sponsor_user_id,
       NULL::text AS referral_link, NULL::timestamptz AS assigned_at
FROM public.users u CROSS JOIN public.opportunities o
WITH NO DATA;

ALTER TABLE public.pf_entry_assignments
  ADD PRIMARY KEY (user_id),
  ALTER COLUMN opportunity_id SET NOT NULL,
  ALTER COLUMN sponsor_user_id SET NOT NULL,
  ALTER COLUMN referral_link SET NOT NULL,
  ALTER COLUMN assigned_at SET NOT NULL,
  ADD FOREIGN KEY (user_id) REFERENCES public.users(id),
  ADD FOREIGN KEY (sponsor_user_id) REFERENCES public.users(id),
  ADD FOREIGN KEY (opportunity_id) REFERENCES public.opportunities(id);

ALTER TABLE public.pf_entry_assignments ENABLE ROW LEVEL SECURITY;

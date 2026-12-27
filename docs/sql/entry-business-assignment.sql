-- Apply before deploying the dynamic entry backend. Existing accounts are preserved.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS entry_assignment_business_id bigint REFERENCES public.pf_businesses(id);
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS entry_assignment_sponsor_id uuid REFERENCES public.users(id);

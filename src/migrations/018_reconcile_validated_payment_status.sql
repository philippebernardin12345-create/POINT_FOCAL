-- Reconcile legacy VA payment rows written by the verified payment flow.
-- The application inserts a payment only after BNB receipt/amount checks pass,
-- then writes the user's Victory personal link in the same DB transaction.
-- Some isolated migration test schemas do not include these application tables.
DO $migration$
BEGIN
  IF to_regclass('public.payments') IS NOT NULL
     AND to_regclass('public.users') IS NOT NULL
     AND to_regclass('public.opportunities') IS NOT NULL THEN
    WITH victory_automatic AS (
      SELECT id
      FROM public.opportunities
      WHERE slug = 'victory-automatic'
      ORDER BY created_at ASC
      LIMIT 1
    )
    UPDATE public.payments AS p
    SET
      tx_status = 'validated',
      validated_at = COALESCE(p.validated_at, p.created_at),
      amount_required = COALESCE(p.amount_required, 2.03),
      amount_paid = COALESCE(p.amount_paid, p.amount),
      opportunity_id = COALESCE(p.opportunity_id, va.id)
    FROM public.users AS u
    LEFT JOIN victory_automatic AS va ON TRUE
    WHERE p.user_id = u.id
      AND p.campaign_id = u.campaign_id
      AND p.tx_status = 'pending'
      AND p.validated_at IS NULL
      AND p.tx_hash IS NOT NULL
      AND btrim(p.tx_hash) <> ''
      AND p.network = 'BNB_CHAIN'
      AND p.token = 'USDT_BEP20'
      AND p.amount >= 2.03
      AND u.victory_personal_link IS NOT NULL
      AND btrim(u.victory_personal_link) <> '';
  END IF;
END
$migration$;

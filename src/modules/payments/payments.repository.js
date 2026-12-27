const db = require("../../config/db");

async function findUserPaymentStart(userId) {
  const result = await db.query(
    `
    SELECT
      id,
      email,
      status,
      campaign_id,
      victory_assigned_at,
      victory_parent_identifier,
      entry_assignment_business_id,
      entry_assignment_sponsor_id,
      victory_started_at,
      victory_expires_at,
      victory_expired,
      victory_personal_link,
      victory_identifier,
      invitation_code,
      link_active
    FROM users
    WHERE id = $1
    LIMIT 1
    `,
    [userId]
  );

  return result.rows[0] || null;
}

async function findPaymentByHash(txHash) {
  const result = await db.query(
    `
    SELECT
      id,
      user_id,
      tx_hash
    FROM payments
    WHERE tx_hash = $1
    LIMIT 1
    `,
    [txHash]
  );

  return result.rows[0] || null;
}

async function findUserByVictoryIdentifier(victoryIdentifier) {
  const result = await db.query(
    `
    SELECT
      id,
      email,
      victory_identifier,
      victory_personal_link
    FROM users
    WHERE victory_identifier = $1
    LIMIT 1
    `,
    [victoryIdentifier]
  );

  return result.rows[0] || null;
}

async function findUserByBusinessLink(link, slug) {
  const result = await db.query(`
    SELECT u.id, u.email, $1::text AS victory_personal_link
    FROM users u WHERE u.victory_personal_link = $1
    UNION
    SELECT u.id, u.email, $1::text AS victory_personal_link
    FROM users u
    JOIN user_opportunities m ON m.user_id = u.id
    JOIN opportunities o ON o.id = m.opportunity_id
    WHERE o.slug = $2 AND m.referral_link = $1
    LIMIT 2
  `, [link, slug]);
  if (result.rows.length > 1) throw new Error("Lien associé à plusieurs comptes.");
  return result.rows[0] || null;
}

async function findBusinessBySlug(slug) {
  const result = await db.query(
    `
    SELECT id, slug, nom, montant_provision, genere_lien_pf, actif,
           type_verification, adresse_contrat, evenement_attendu, confirmations_min,
           adresse_fixe_optionnelle, format_lien
    FROM pf_businesses
    WHERE slug = $1
    LIMIT 1
    `,
    [slug]
  );

  return result.rows[0] || null;
}

async function savePayment(
  userId,
  campaignId,
  opportunityId,
  txHash,
  targetAddress,
  amount,
  amountRequired,
  options = {}
) {
  const client = options.client || db;

  const result = await client.query(
    `
      INSERT INTO payments (
        user_id,
        campaign_id,
        opportunity_id,
        tx_hash,
        target_address,
        network,
        token,
        amount,
        amount_required,
        amount_paid,
        tx_status,
        validated_at
      )
      VALUES ($1, $2, $3, $4, $5, 'BNB_CHAIN', 'USDT_BEP20', $6, $7, $6, 'validated', NOW())
      RETURNING *
    `,
    [
      userId,
      campaignId,
      opportunityId,
      txHash,
      targetAddress,
      amount,
      amountRequired
    ]
  );

  return result.rows[0] || null;
}

async function saveVictoryPersonalLink(
  userId,
  victoryLink,
  victoryIdentifier,
  options = {}
) {
  const client = options.client || db;

  const result = await client.query(
    `
      UPDATE users
      SET
        victory_personal_link = $2,
        victory_identifier = $3
      WHERE id = $1
      RETURNING
        id,
        victory_personal_link,
        victory_identifier
    `,
    [
      userId,
      victoryLink,
      victoryIdentifier
    ]
  );

  return result.rows[0] || null;
}

async function markUserVictoryExpired(userId) {
  const result = await db.query(
    `
      UPDATE users
      SET
        status = 'expired',
        victory_expired = true,
        link_active = false
      WHERE id = $1
      RETURNING
        id,
        email,
        status,
        victory_expired,
        victory_expires_at,
        link_active
    `,
    [userId]
  );

  return result.rows[0] || null;
}

async function activatePointFocalLink(
  userId,
  invitationCode,
  options = {}
) {
  const client = options.client || db;

  const result = await client.query(
    `
      UPDATE users
      SET
        invitation_code = $2,
        status = 'active',
        victory_expired = false,
        link_active = CASE
          WHEN is_leader = true
            AND EXISTS (
              SELECT 1
              FROM v106_runtime_state
              WHERE singleton_id = true
                AND phase = 'LEADER_LAUNCH'
            )
          THEN false
          ELSE true
        END
      WHERE id = $1
      RETURNING
        id,
        email,
        invitation_code,
        victory_personal_link,
        victory_identifier,
        status,
        victory_expired,
        link_active
    `,
    [userId, invitationCode]
  );

  return result.rows[0] || null;
}

async function findActiveEntryBusiness() {
  const result = await db.query(`
    SELECT b.* FROM pf_businesses b
    JOIN opportunities o ON o.slug = b.slug
    WHERE b.actif = true AND o.status = 'ACTIVE' AND o.is_entry = true
    LIMIT 2
  `);
  return result.rows.length === 1 ? result.rows[0] : null;
}

module.exports = {
  findActiveEntryBusiness,
  findUserPaymentStart,
  findPaymentByHash,
  findUserByVictoryIdentifier,
  findUserByBusinessLink,
  findBusinessBySlug,
  savePayment,
  saveVictoryPersonalLink,
  markUserVictoryExpired,
  activatePointFocalLink
};
const db = require("../../config/db");
const { requireCompletedVideo } = require("../victory/victory.service");
const { findConfiguredEntryBusiness } = require("./payments.repository");
const { parseBusinessReferralLink } = require("./business-link-format");

async function findOrCreateAssignment(userId) {
  return db.withTransaction(async (client) => {
    const { rows: [user] } = await client.query(
      "SELECT id, link_active, invitation_code, status, email_confirmed FROM users WHERE id = $1 FOR UPDATE",
      [userId]
    );

    if (!user || user.status !== "active" || !user.email_confirmed) {
      return null;
    }

    const { rows: [existing] } = await client.query(
      `SELECT o.slug AS business, a.referral_link AS url, a.assigned_at AS "assignedAt"
       FROM pf_entry_assignments a
       JOIN opportunities o ON o.id = a.opportunity_id
       WHERE a.user_id = $1`,
      [userId]
    );
    if (existing) return existing;

    await requireCompletedVideo(user);
    const business = await findConfiguredEntryBusiness(client);
    if (!business?.format_lien) return null;

    const { rows: candidates } = await client.query(
      `SELECT membership.user_id, membership.referral_link
       FROM user_opportunities membership
       JOIN users sponsor ON sponsor.id = membership.user_id
       WHERE membership.opportunity_id = $1
         AND membership.user_id <> $2
         AND membership.status = 'active'
         AND sponsor.status = 'active'
         AND sponsor.email_confirmed = true
         AND membership.referral_link IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM payments payment
           WHERE payment.user_id = membership.user_id
             AND payment.opportunity_id = membership.opportunity_id
             AND payment.tx_status = 'validated'
         )
       ORDER BY membership.joined_at ASC NULLS LAST, membership.user_id ASC`,
      [business.opportunity_id, userId]
    );

    for (const candidate of candidates) {
      let link;
      try {
        link = parseBusinessReferralLink(business.format_lien, candidate.referral_link);
      } catch {
        continue;
      }

      const { rows: [saved] } = await client.query(
        `INSERT INTO pf_entry_assignments
           (user_id, opportunity_id, sponsor_user_id, referral_link, assigned_at)
         VALUES ($1, $2, $3, $4, NOW())
         RETURNING referral_link AS url, assigned_at AS "assignedAt"`,
        [userId, business.opportunity_id, candidate.user_id, link.url]
      );
      return { business: business.slug, ...saved };
    }
    return null;
  });
}

async function assignEntryBusiness(req, res) {
  try {
    const assignment = await findOrCreateAssignment(req.user.id);
    if (!assignment) {
      return res.status(409).json({
        success: false,
        message: "Aucun lien d’entrée éligible n’est disponible pour ce compte."
      });
    }
    return res.json({ success: true, ...assignment });
  } catch (error) {
    if (error.message.startsWith("La vidéo obligatoire")) {
      return res.status(403).json({ success: false, message: error.message });
    }
    console.error("[Entry assignment]", error);
    return res.status(500).json({
      success: false,
      message: "Impossible d’attribuer un lien d’entrée."
    });
  }
}

module.exports = { assignEntryBusiness };

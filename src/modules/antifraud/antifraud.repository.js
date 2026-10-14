const db = require("../../config/db");

async function evaluateAndRecordRegistration(hashes, assessRisk) {
  return db.withTransaction(async (client) => {
    const cleanup = await client.query(
      "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired",
      ["antifraud-registration-cleanup"]
    );
    if (cleanup.rows[0]?.acquired) {
      await client.query(`
        DELETE FROM public.antifraud_registration_events
        WHERE id IN (
          SELECT id
          FROM public.antifraud_registration_events
          WHERE created_at < NOW() - INTERVAL '30 days'
          ORDER BY created_at
          LIMIT 1000
        )
      `);
    }

    const lockKeys = Object.values(hashes).filter(Boolean).sort();
    for (const key of lockKeys) {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key]);
    }
    const countsResult = await client.query(`
      SELECT
        COUNT(*) FILTER (WHERE email_hash = $1 AND created_at >= NOW() - INTERVAL '15 minutes')::int AS email_attempts,
        COUNT(*) FILTER (WHERE whatsapp_hash = $2 AND created_at >= NOW() - INTERVAL '1 hour')::int AS whatsapp_attempts,
        COUNT(*) FILTER (WHERE ip_hash = $3 AND created_at >= NOW() - INTERVAL '1 hour')::int AS ip_attempts,
        COUNT(*) FILTER (WHERE installation_hash = $4 AND created_at >= NOW() - INTERVAL '24 hours')::int AS installation_attempts,
        COUNT(*) FILTER (WHERE user_agent_hash = $5 AND created_at >= NOW() - INTERVAL '24 hours')::int AS browser_attempts
      FROM public.antifraud_registration_events
      WHERE created_at >= NOW() - INTERVAL '24 hours'
        AND (email_hash = $1 OR whatsapp_hash = $2 OR ip_hash = $3 OR installation_hash = $4 OR user_agent_hash = $5)
    `, [hashes.emailHash, hashes.whatsappHash, hashes.ipHash, hashes.installationHash, hashes.userAgentHash]);
    const assessment = assessRisk(countsResult.rows[0] || {});
    await client.query(`
      INSERT INTO public.antifraud_registration_events (
        email_hash, whatsapp_hash, ip_hash, installation_hash,
        user_agent_hash, risk_score, blocked, reason_codes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      hashes.emailHash, hashes.whatsappHash, hashes.ipHash,
      hashes.installationHash, hashes.userAgentHash,
      assessment.score, assessment.blocked, assessment.reasons
    ]);
    return assessment;
  });
}

module.exports = { evaluateAndRecordRegistration };

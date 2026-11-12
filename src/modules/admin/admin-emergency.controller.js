const db = require("../../config/db");
const { invalidateEmergencyCache } = require("../../middlewares/emergency.middleware");

async function readState() {
  const result = await db.query(
    "SELECT emergency_active, reason, started_at, expires_at FROM pf_system_state WHERE id = 1"
  );
  const row = result.rows[0];

  if (!row) {
    return { active: false, reason: null, startedAt: null, expiresAt: null };
  }

  let active = row.emergency_active === true;
  if (active && row.expires_at && new Date(row.expires_at) <= new Date()) {
    active = false;
  }

  return {
    active,
    reason: row.reason,
    startedAt: row.started_at,
    expiresAt: row.expires_at
  };
}

async function emergencyStatus(req, res) {
  try {
    const state = await readState();
    return res.status(200).json({ success: true, data: state });
  } catch (error) {
    console.error("[Emergency] Lecture impossible:", error);
    return res.status(500).json({
      success: false,
      message: "Impossible de lire l'état de l'arrêt d'urgence."
    });
  }
}

async function emergencyStop(req, res) {
  try {
    const reason = String(req.body?.reason || "").trim();

    if (reason.length < 5 || reason.length > 200) {
      return res.status(400).json({
        success: false,
        message: "Le motif doit contenir entre 5 et 200 caractères."
      });
    }

    let duration = null;
    if (req.body?.duration !== undefined && req.body?.duration !== null) {
      duration = Math.floor(Number(req.body.duration));
      if (!Number.isFinite(duration) || duration < 1 || duration > 10080) {
        return res.status(400).json({
          success: false,
          message: "La durée doit être comprise entre 1 et 10080 minutes."
        });
      }
    }

    await db.query(
      `
      UPDATE pf_system_state
      SET
        emergency_active = true,
        reason = $1,
        started_at = NOW(),
        expires_at = CASE
          WHEN $2::int IS NULL THEN NULL
          ELSE NOW() + ($2::int * INTERVAL '1 minute')
        END,
        updated_at = NOW()
      WHERE id = 1
      `,
      [reason, duration]
    );

    invalidateEmergencyCache();
    console.warn("[Emergency] ARRÊT D'URGENCE activé par", req.admin?.email, "-", reason);

    const state = await readState();
    return res.status(200).json({ success: true, data: state });
  } catch (error) {
    console.error("[Emergency] Arrêt impossible:", error);
    return res.status(500).json({
      success: false,
      message: "Impossible d'activer l'arrêt d'urgence."
    });
  }
}

async function emergencyResume(req, res) {
  try {
    await db.query(
      `
      UPDATE pf_system_state
      SET
        emergency_active = false,
        reason = NULL,
        started_at = NULL,
        expires_at = NULL,
        updated_at = NOW()
      WHERE id = 1
      `
    );

    invalidateEmergencyCache();
    console.warn("[Emergency] Fonctionnement repris par", req.admin?.email);

    const state = await readState();
    return res.status(200).json({ success: true, data: state });
  } catch (error) {
    console.error("[Emergency] Reprise impossible:", error);
    return res.status(500).json({
      success: false,
      message: "Impossible de reprendre le fonctionnement."
    });
  }
}

module.exports = { emergencyStatus, emergencyStop, emergencyResume };
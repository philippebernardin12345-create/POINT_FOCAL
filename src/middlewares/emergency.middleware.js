const db = require("../config/db");

const CACHE_MS = 5000;
let cache = { at: 0, active: false };

function invalidateEmergencyCache() {
  cache = { at: 0, active: false };
}

async function isEmergencyActive() {
  const now = Date.now();
  if (now - cache.at < CACHE_MS) return cache.active;

  try {
    const result = await db.query(
      "SELECT emergency_active, expires_at FROM pf_system_state WHERE id = 1"
    );
    const row = result.rows[0];
    let active = Boolean(row && row.emergency_active === true);

    if (active && row.expires_at && new Date(row.expires_at) <= new Date()) {
      active = false;
    }

    cache = { at: now, active };
  } catch (error) {
    console.error("[Emergency] Lecture de l'état impossible:", error.message);
    cache = { at: now, active: cache.active };
  }

  return cache.active;
}

function isExempt(req) {
  if (req.method === "OPTIONS") return true;

  const path = req.path || "/";
  if (path === "/" || path === "/health" || path === "/healthz") return true;
  if (path === "/api/admin" || path.startsWith("/api/admin/")) return true;

  return false;
}

async function emergencyGuard(req, res, next) {
  try {
    if (isExempt(req)) return next();

    if (await isEmergencyActive()) {
      res.set("Retry-After", "300");
      return res.status(503).json({
        success: false,
        maintenance: true,
        message: "La plateforme est en maintenance. Merci de réessayer dans quelques instants.",
        error: "La plateforme est en maintenance. Merci de réessayer dans quelques instants."
      });
    }

    return next();
  } catch (error) {
    return next();
  }
}

module.exports = { emergencyGuard, invalidateEmergencyCache };
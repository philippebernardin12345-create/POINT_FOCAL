const antifraudService = require("../modules/antifraud/antifraud.service");

async function antifraudMiddleware(req, res, next) {
  if (process.env.NODE_ENV === "development" && process.env.SKIP_ANTIFRAUD === "true") return next();
  try {
    const result = await antifraudService.inspectRegistrationAttempt({
      email: req.body?.email,
      whatsapp: req.body?.whatsapp,
      ip: req.ip || null,
      installationId: req.get("x-installation-id") || null,
      userAgent: req.get("user-agent") || null
    });
    req.antifraud = { score: result.score, passed: result.allowed };
    if (result.blocked) {
      return res.status(429).json({
        success: false,
        message: "Trop de tentatives d’inscription. Réessayez plus tard.",
        code: "REGISTRATION_ANTIFRAUD_BLOCKED",
        reasons: result.reasons
      });
    }
    return next();
  } catch (error) {
    console.error("[antifraud] Registration check failed:", error.code || error.message);
    return res.status(503).json({
      success: false,
      message: "La vérification de sécurité est momentanément indisponible. Réessayez plus tard.",
      code: "ANTIFRAUD_UNAVAILABLE"
    });
  }
}
module.exports = { antifraudMiddleware };

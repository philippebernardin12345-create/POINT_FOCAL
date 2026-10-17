const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function turnstileMiddleware(expectedAction = "auth") {
  return async function verifyTurnstile(req, res, next) {
    const secret = String(process.env.TURNSTILE_SECRET_KEY || "").trim();

    // Bypass is only available for an explicit local development opt-out.
    if (!secret) {
      const localBypass =
        process.env.NODE_ENV !== "production" &&
        process.env.TURNSTILE_ALLOW_LOCAL_BYPASS === "true";

      if (localBypass) return next();

      return res.status(503).json({
        success: false,
        code: "TURNSTILE_NOT_CONFIGURED",
        message: "La vérification anti-robot est temporairement indisponible."
      });
    }

    const token = String(
      req.body?.turnstileToken ||
      req.body?.["cf-turnstile-response"] ||
      ""
    ).trim();

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Veuillez terminer la vérification anti-robot."
      });
    }

    try {
      const response = await fetch(SITEVERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret, response: token }),
        signal: AbortSignal.timeout(5000)
      });

      if (!response.ok) {
        throw new Error(`Cloudflare Siteverify HTTP ${response.status}`);
      }

      const result = await response.json();
      if (!result.success || (expectedAction && result.action !== expectedAction)) {
        return res.status(403).json({
          success: false,
          message: "La vérification anti-robot a échoué. Rechargez le contrôle et réessayez."
        });
      }

      return next();
    } catch (error) {
      console.error("[turnstile] Siteverify unavailable:", error.message);
      return res.status(503).json({
        success: false,
        message: "La vérification anti-robot est temporairement indisponible. Réessayez."
      });
    }
  };
}

module.exports = { turnstileMiddleware };

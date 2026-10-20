const rateLimit = require("express-rate-limit");

function emailKeyGenerator(req) {
  const email = String(req.body?.email || "")
    .trim()
    .toLowerCase()
    .slice(0, 320);

  return email || "missing-email";
}

function frenchLimitHandler(message, code) {
  return (req, res) => res.status(429).json({
    success: false,
    message,
    code
  });
}

const confirmOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: emailKeyGenerator,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: frenchLimitHandler(
    "Trop de codes incorrects. Réessayez dans 15 minutes.",
    "OTP_ATTEMPTS_LIMIT"
  )
});

const forgotPasswordEmailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: emailKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: frenchLimitHandler(
    "Trop de demandes de réinitialisation. Réessayez plus tard.",
    "PASSWORD_RESET_LIMIT"
  )
});

const forgotPasswordIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: frenchLimitHandler(
    "Trop de demandes de réinitialisation. Réessayez plus tard.",
    "PASSWORD_RESET_LIMIT"
  )
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: frenchLimitHandler(
    "Trop de tentatives. Réessayez plus tard.",
    "PASSWORD_RESET_ATTEMPTS_LIMIT"
  )
});

const resendOtpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: emailKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: frenchLimitHandler(
    "Trop de demandes de code. Réessayez dans une heure.",
    "OTP_RESEND_LIMIT"
  )
});

module.exports = {
  confirmOtpLimiter,
  resendOtpLimiter,
  forgotPasswordEmailLimiter,
  forgotPasswordIpLimiter,
  resetPasswordLimiter,
  emailKeyGenerator
};

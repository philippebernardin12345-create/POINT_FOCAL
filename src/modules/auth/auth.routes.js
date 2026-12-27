const express = require("express");
const authController = require("./auth.controllers");
const { authenticate, requirePointFocalLink } = require("../../middlewares/auth.middleware");
const { antifraudMiddleware } = require("../../middlewares/antifraud.middleware");
const { turnstileMiddleware } = require("../../middlewares/turnstile.middleware");
const {
  confirmOtpLimiter,
  resendOtpLimiter,
  forgotPasswordEmailLimiter,
  forgotPasswordIpLimiter,
  resetPasswordLimiter
} = require("../../middlewares/auth-rate-limit.middleware");

const router = express.Router();

// État public du lancement V10.6
router.get(
  "/runtime-state",
  authController.runtimeState
);

// Inscription
router.post("/register", turnstileMiddleware("auth"), antifraudMiddleware, authController.register);

// Création d’un lien à usage unique par le compte racine pendant LEADER_LAUNCH
router.post(
  "/prelaunch-invites",
  authenticate,
  authController.createPrelaunchInvite
);

// Connexion
router.post("/login", turnstileMiddleware("auth"), authController.login);

// Confirmation par code OTP : 5 erreurs par compte toutes les 15 minutes
router.post("/confirm-otp", confirmOtpLimiter, authController.confirmOtp);
// Renvoi du code OTP : 3 envois par compte par heure
router.post("/resend-otp", resendOtpLimiter, authController.resendOtp);

// Demande de réinitialisation du mot de passe
router.post("/forgot-password", forgotPasswordIpLimiter, forgotPasswordEmailLimiter, authController.forgotPassword);

// Enregistrement du nouveau mot de passe
router.post("/reset-password", resetPasswordLimiter, authController.resetPassword);

// Utilisateur connecté
router.get("/me", authenticate, authController.me);
router.get("/platform-identity", authenticate, authController.platformIdentity);
router.patch(
  "/me/whatsapp-visibility",
  authenticate,
  requirePointFocalLink,
  authController.updateWhatsappVisibility
);

module.exports = router;

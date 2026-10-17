const express = require("express");
const authController = require("./auth.controllers");
const { authenticate } = require("../../middlewares/auth.middleware");
const { antifraudMiddleware } = require("../../middlewares/antifraud.middleware");
const { turnstileMiddleware } = require("../../middlewares/turnstile.middleware");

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

// Confirmation par code OTP
router.post("/confirm-otp", authController.confirmOtp);
// Renvoi dun nouveau code OTP
router.post("/resend-otp", authController.resendOtp);

// Ancienne confirmation par lien
router.get("/confirm-email/:userId", authController.confirmEmail);

// Demande de réinitialisation du mot de passe
router.post("/forgot-password", turnstileMiddleware("auth"), authController.forgotPassword);

// Enregistrement du nouveau mot de passe
router.post("/reset-password", authController.resetPassword);

// Utilisateur connecté
router.get("/me", authenticate, authController.me);

module.exports = router;

/**
 * POINT FOCAL V10.4 - Routes API
 * 
 * Point d'entrée de toutes les routes de l'API
 * 
 * RÉFÉRENCE : Constitution Technique V10.4 - Article 35
 */

const express = require("express");

// Modules existants
const videoRoutes = require("../modules/video/video.routes");
const paymentsRoutes = require("../modules/payments/payments.routes");
const opportunitiesRoutes = require("../modules/opportunities/opportunities.routes");

// NOUVEAUX MODULES V10.4
const authRoutes = require("../modules/auth/auth.routes");
const adminRoutes = require("../modules/admin/admin.routes");
const followmeRoutes = require("../modules/followme/followme.routes");
const notificationsRoutes = require("../modules/notifications/notifications.routes");
const victoryRoutes = require("../modules/victory/victory.routes");
const victoryWorldRoutes = require("../modules/victory-world/victory-world.routes");

const router = express.Router();

// ─── Statut API ──────────────────────────────────────────────────────────────
router.get("/", (req, res) => {
  res.json({
    status: "OK",
    message: "API Point Focal V10.4",
    version: "10.4.0",
    modules: {
      auth: true,
      admin: true,
      video: true,
      payments: true,
      opportunities: true,
      followme: true,
      notifications: true
    }
  });
});

// ─── Authentification ────────────────────────────────────────────────────────
router.use("/auth", authRoutes);

// ─── Administration ──────────────────────────────────────────────────────────
router.use("/admin", adminRoutes);

// ─── Vidéos ──────────────────────────────────────────────────────────────────
router.use("/video", videoRoutes);

// ─── Paiements ───────────────────────────────────────────────────────────────
router.use("/payment", paymentsRoutes);

// ─── Opportunités (moteur générique V10.4) ──────────────────────────────────
router.use("/opportunities", opportunitiesRoutes);


// ─── Follow Me ──────────────────────────────────────────────────────────────
router.use("/followme", followmeRoutes);

// ─── Notifications ──────────────────────────────────────────────────────────
router.use("/notifications", notificationsRoutes);
router.use("/business-link", victoryRoutes);
// Temporary compatibility alias for deployed clients.
router.use("/victory-link", victoryRoutes);
router.use("/victory-world", victoryWorldRoutes);

module.exports = router;

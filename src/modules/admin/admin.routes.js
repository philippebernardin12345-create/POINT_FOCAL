 /**
 * POINT FOCAL V10.4 - Routes Administration
 *
 * RÉFÉRENCE : Constitution Technique V10.4 - Article 33, 34
 */

const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();

const { authenticateAdmin } = require("../../middlewares/admin-auth.middleware");
const adminController = require("./admin.controller");
const adminProvision = require("./admin-provision.controller");
const adminEmergency = require("./admin-emergency.controller");
const dashboardSettings = require("../../db/dashboard-settings");

// Limite les essais de connexion pour freiner les attaques par mot de passe.
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Trop de tentatives de connexion. Réessayez dans 15 minutes."
  }
});

/** POST /api/admin/login - Connexion administrateur */
router.post("/login", adminLoginLimiter, adminController.login);
router.post("/prelaunch-invites", authenticateAdmin, adminController.createPrelaunchInvite);

/** GET /api/admin/dashboard - Statistiques du dashboard admin */
router.get("/dashboard", authenticateAdmin, adminController.getDashboardStats);

/** GET /api/admin/users - Liste des utilisateurs */
router.get("/users", authenticateAdmin, adminController.getUsers);

/** GET /api/admin/users/:userId - Détails d'un utilisateur */
router.get("/users/:userId", authenticateAdmin, adminController.getUserDetails);

/** PUT /api/admin/users/:userId/status - Met à jour le statut d'un utilisateur */
router.put("/users/:userId/status", authenticateAdmin, adminController.updateUserStatus);

/** GET /api/admin/opportunities - Liste des opportunités */
router.get("/opportunities", authenticateAdmin, adminController.getOpportunities);

/** POST /api/admin/opportunities - Crée une nouvelle opportunité */
router.post("/opportunities", authenticateAdmin, adminController.createOpportunity);

/** PUT /api/admin/opportunities/:opportunityId - Met à jour une opportunité */
router.put("/opportunities/:opportunityId", authenticateAdmin, adminController.updateOpportunity);

/** DELETE /api/admin/opportunities/:opportunityId - Supprime une opportunité */
router.delete("/opportunities/:opportunityId", authenticateAdmin, adminController.deleteOpportunity);

/** GET /api/admin/leaders - Liste des leaders */
router.get("/leaders", authenticateAdmin, adminController.getLeaders);

/** GET /api/admin/leaders/count - Compte les leaders */
router.get("/leaders/count", authenticateAdmin, adminController.countLeaders);

/** GET /api/admin/payments - Liste des paiements */
router.get("/payments", authenticateAdmin, adminController.getPayments);

/** POST /api/admin/announcements - Envoie une annonce à tous les utilisateurs */
router.post("/announcements", authenticateAdmin, adminController.sendAnnouncement);

/** Arrêt d'urgence : mode maintenance pour les membres */
router.post("/emergency/stop", authenticateAdmin, adminEmergency.emergencyStop);
router.post("/emergency/resume", authenticateAdmin, adminEmergency.emergencyResume);
router.get("/emergency/status", authenticateAdmin, adminEmergency.emergencyStatus);

/** Réglages de provision (montant par business) */
router.get("/provision-settings", authenticateAdmin, adminProvision.listProvisionSettings);
router.put("/provision-settings/:slug", authenticateAdmin, adminProvision.updateProvisionSettings);

router.get("/dashboard-settings", authenticateAdmin, async (req, res, next) => {
  try {
    const showRegisteredUserCount = await dashboardSettings.getCountVisibility();
    return res.json({ success: true, data: { showRegisteredUserCount } });
  } catch (error) {
    return next(error);
  }
});

router.put("/dashboard-settings", authenticateAdmin, async (req, res, next) => {
  const { showRegisteredUserCount } = req.body || {};
  if (typeof showRegisteredUserCount !== "boolean") {
    return res.status(400).json({ success: false, message: "Le réglage doit être un booléen." });
  }

  try {
    await dashboardSettings.setCountVisibility(showRegisteredUserCount);
    return res.json({ success: true, data: { showRegisteredUserCount } });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
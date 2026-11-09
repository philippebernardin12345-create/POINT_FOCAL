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

/**
 * POST /api/admin/login
 * Connexion administrateur
 * 
 * Body:
 * - email: string
 * - password: string
 */
router.post("/login", adminLoginLimiter, adminController.login);
router.post("/prelaunch-invites", authenticateAdmin, adminController.createPrelaunchInvite);

/**
 * GET /api/admin/dashboard
 * Statistiques du dashboard admin
 */
router.get("/dashboard", authenticateAdmin, adminController.getDashboardStats);

/**
 * GET /api/admin/users
 * Liste des utilisateurs
 * 
 * Query:
 * - page: number (défaut: 1)
 * - limit: number (défaut: 20)
 * - search: string (optionnel)
 */
router.get("/users", authenticateAdmin, adminController.getUsers);

/**
 * GET /api/admin/users/:userId
 * Détails d'un utilisateur
 */
router.get("/users/:userId", authenticateAdmin, adminController.getUserDetails);

/**
 * PUT /api/admin/users/:userId/status
 * Met à jour le statut d'un utilisateur
 * 
 * Body:
 * - status: string (active, blocked, suspended, pending)
 */
router.put("/users/:userId/status", authenticateAdmin, adminController.updateUserStatus);

/**
 * GET /api/admin/opportunities
 * Liste des opportunités
 */
router.get("/opportunities", authenticateAdmin, adminController.getOpportunities);

/**
 * POST /api/admin/opportunities
 * Crée une nouvelle opportunité
 * 
 * Body:
 * - name: string
 * - slug: string
 * - description: string (optionnel)
 * - status: string (active, inactive, draft)
 * - isAvailable: boolean
 * - priority: number
 * - isEntry: boolean
 * - canGeneratePointFocalLink: boolean
 * - requiresProvision: boolean
 * - provisionAmount: number (optionnel)
 * - provisionMessage: string (optionnel)
 * - registrationUrl: string (optionnel)
 * - dependsOn: string (optionnel)
 */
router.post("/opportunities", authenticateAdmin, adminController.createOpportunity);

/**
 * PUT /api/admin/opportunities/:opportunityId
 * Met à jour une opportunité
 */
router.put("/opportunities/:opportunityId", authenticateAdmin, adminController.updateOpportunity);

/**
 * DELETE /api/admin/opportunities/:opportunityId
 * Supprime une opportunité
 */
router.delete("/opportunities/:opportunityId", authenticateAdmin, adminController.deleteOpportunity);

/**
 * GET /api/admin/leaders
 * Liste des leaders
 */
router.get("/leaders", authenticateAdmin, adminController.getLeaders);

/**
 * GET /api/admin/leaders/count
 * Compte les leaders
 */
router.get("/leaders/count", authenticateAdmin, adminController.countLeaders);

/**
 * GET /api/admin/payments
 * Liste des paiements
 */
router.get("/payments", authenticateAdmin, adminController.getPayments);

/**
 * POST /api/admin/announcements
 * Envoie une annonce à tous les utilisateurs
 * 
 * Body:
 * - title: string
 * - message: string
 * - language: string (optionnel)
 */
router.post("/announcements", authenticateAdmin, adminController.sendAnnouncement);

/**
 * POST /api/admin/emergency/stop
 * Arrêt d'urgence - Suspend les opérations critiques
 * 
 * Body:
 * - reason: string
 * - duration: number (minutes, optionnel)
 */
router.post("/emergency/stop", authenticateAdmin, adminController.emergencyStop);

/**
 * POST /api/admin/emergency/resume
 * Reprise après arrêt d'urgence
 */
router.post("/emergency/resume", authenticateAdmin, adminController.emergencyResume);

/**
 * GET /api/admin/emergency/status
 * Statut de l'arrêt d'urgence
 */
router.get("/emergency/status", authenticateAdmin, adminController.emergencyStatus);
const adminProvision = require("./admin-provision.controller");
router.get("/provision-settings", authenticateAdmin, adminProvision.listProvisionSettings);
router.put("/provision-settings/:slug", authenticateAdmin, adminProvision.updateProvisionSettings);

module.exports = router;
 
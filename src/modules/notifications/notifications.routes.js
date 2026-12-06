
/**
 * POINT FOCAL V10.4 - Routes Notifications
 * 
 * RÉFÉRENCE : Constitution Technique V10.4 - Article 31, 32
 */

const express = require("express");
const router = express.Router();

const { authenticate, requirePointFocalLink } = require("../../middlewares/auth.middleware");
const { authenticateAdmin } = require("../../middlewares/admin-auth.middleware");
const notificationsController = require("./notifications.controller");

/**
 * GET /api/notifications
 * Récupère les notifications de l'utilisateur
 * 
 * Query:
 * - page: number (défaut: 1)
 * - limit: number (défaut: 20)
 * - read: boolean (filtrer par lu/non lu)
 */
router.get("/", authenticate, requirePointFocalLink, notificationsController.getNotifications);

/**
 * GET /api/notifications/unread/count
 * Récupère le nombre de notifications non lues
 */
router.get("/unread/count", authenticate, requirePointFocalLink, notificationsController.getUnreadCount);

/**
 * PUT /api/notifications/:notificationId/read
 * Marque une notification comme lue
 */
router.put("/:notificationId/read", authenticate, requirePointFocalLink, notificationsController.markAsRead);

/**
 * PUT /api/notifications/read-all
 * Marque toutes les notifications comme lues
 */
router.put("/read-all", authenticate, requirePointFocalLink, notificationsController.markAllAsRead);

/**
 * POST /api/notifications/test
 * Envoie une notification de test (super-admin uniquement)
 * 
 * Body:
 * - title: string
 * - message: string
 * - userId: string (optionnel)
 */
router.post("/test", authenticateAdmin, notificationsController.sendTestNotification);

module.exports = router;

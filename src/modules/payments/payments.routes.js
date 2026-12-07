
const express = require("express");
const { authenticate } = require("../../middlewares/auth.middleware");
const paymentsController = require("./payments.controller");

const { assignEntryBusiness } = require("./entry-assignment");

const router = express.Router();

router.get("/entry-business", paymentsController.getEntryBusiness);
router.post("/entry-business/assignment", authenticate, assignEntryBusiness);
router.get("/business/:slug", paymentsController.getBusinessInfo);
router.post("/validate-victory-link", authenticate, paymentsController.validateVictoryLink);
router.post("/auto-trigger", authenticate, paymentsController.autoTrigger);

module.exports = router;
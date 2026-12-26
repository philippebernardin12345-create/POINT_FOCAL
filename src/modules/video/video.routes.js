const express = require("express");
const router = express.Router();

const videoController = require("./video.controller");
const { authenticate } = require("../../middlewares/auth.middleware");

router.get("/session", authenticate, videoController.getVideoSession);

router.post("/start", authenticate, videoController.startVideo);

router.post("/progress", authenticate, videoController.updateProgress);

router.post("/return", authenticate, videoController.returnFromVideo);

router.post("/provision", authenticate, async (req, res) => {
  try {
    const result = await require("./video.repository").confirmProvision(req.user.id);
    if (!result) return res.status(409).json({ success: false, message: "Vidéo non validée." });
    return res.json({ success: true, data: { provisionConfirmed: true, provisionConfirmedAt: result.provision_confirmed_at } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Confirmation indisponible." });
  }
});

module.exports = router;
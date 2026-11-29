const express = require("express");
const router = express.Router();

const videoController = require("./video.controller");
const { authenticate } = require("../../middlewares/auth.middleware");
🖐️console.log("CONTROLLER KEYS:", Object.keys(videoController));
console.log("AUTHENTICATE TYPE:", typeof authenticate);🖐️
router.get("/session", authenticate, videoController.getVideoSession);

router.post("/start", authenticate, videoController.startVideo);

router.post("/progress", authenticate, videoController.updateProgress);

router.post("/return", authenticate, videoController.returnFromVideo);

module.exports = router;





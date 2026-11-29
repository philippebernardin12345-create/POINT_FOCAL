const videoService = require("./video.service");

async function getVideoSession(req, res) {
  try {
    const userId = req.user.id;

    const session = await videoService.getOrCreateVideoSession(userId);

    return res.status(200).json({
      success: true,
      data: session
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erreur lors de la récupération de la session vidéo."
    });
  }
}

async function startVideo(req, res) {
  try {
    const userId = req.user.id;

    const session = await videoService.startVideo(userId);

    return res.status(200).json({
      success: true,
      data: session
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erreur lors du démarrage de la vidéo."
    });
  }
}

async function updateProgress(req, res) {
  try {
    const userId = req.user.id;

    // Le corps de la requête (watchedSeconds) est volontairement ignoré.
    const session = await videoService.updateProgress(userId);

    return res.status(200).json({
      success: true,
      data: session
    });
  } catch (error) {
    console.error(error);

    if (error.statusCode === 400) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    return res.status(500).json({
      success: false,
      message: "Erreur lors de la mise à jour de la progression."
    });
  }
}

/*
 * Appelé quand l'utilisateur revient sur Point Focal après YouTube.
 * Réponse à plat (reset + remainingSeconds) : c'est ce que lit video.html.
 */
async function returnFromVideo(req, res) {
  try {
    const result = await videoService.confirmReturn(req.user.id);

    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erreur lors de la vérification du retour."
    });
  }
}

module.exports = {
  getVideoSession,
  startVideo,
  updateProgress,
  returnFromVideo
}; 
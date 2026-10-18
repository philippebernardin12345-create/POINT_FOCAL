
const paymentsService = require("./payments.service");

async function validateVictoryLink(req, res) {
  try {
    const result = await paymentsService.validateVictoryLinkForUser(
      req.user.id,
      req.body?.victoryLink
    );

    return res.status(200).json({
      success: true,
      message: "Le lien Victory Automatic existe et le parrain attribué est enregistré dans Point Focal.",
      victoryLink: result.normalizedVictoryLink
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || "Impossible de vérifier le lien Victory Automatic."
    });
  }
}

async function autoTrigger(req, res) {
  try {
    const result = await paymentsService.autoTrigger(req.user.id, req.body);

    return res.status(200).json({
      success: true,
      message: "Paiement test validé",
      publicLink: result.publicLink
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      error: err.message || "Erreur validation paiement test"
    });
  }
}

module.exports = {
  autoTrigger,
  validateVictoryLink
};
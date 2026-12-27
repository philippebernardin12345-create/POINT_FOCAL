const paymentsService = require("./payments.service");
const repository = require("./payments.repository");

async function validateVictoryLink(req, res) {
  try {
    const result = await paymentsService.validateVictoryLinkForUser(
      req.user.id,
      req.body?.victoryLink,
      null,
      req.body?.business
    );

    return res.status(200).json({
      success: true,
      message: "Le format du lien est valide et le parrain attribué est enregistré dans Point Focal.",
      victoryLink: result.normalizedVictoryLink
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || "Impossible de vérifier le lien du business."
    });
  }
}

async function autoTrigger(req, res) {
  try {
    const result = await paymentsService.autoTrigger(req.user.id, req.body);

    return res.status(200).json({
      success: true,
      message: "Paiement validé",
      publicLink: result.publicLink
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      error: err.message || "Erreur de validation du paiement"
    });
  }
}

async function getBusinessInfo(req, res) {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();

    if (!/^[a-z0-9-]+$/.test(slug)) {
      return res.status(400).json({
        success: false,
        message: "Business invalide."
      });
    }

    const business = slug === "entry"
      ? await repository.findActiveEntryBusiness()
      : await repository.findBusinessBySlug(slug);

    if (!business || !business.actif) {
      return res.status(404).json({
        success: false,
        message: "Business introuvable."
      });
    }

    return res.status(200).json({
      success: true,
      business: {
        slug: business.slug,
        nom: business.nom,
        montant: Number(business.montant_provision),
        type_verification: business.type_verification,
        format_lien: business.format_lien
      }
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Impossible de charger les informations du business."
    });
  }
}

module.exports = {
  autoTrigger,
  validateVictoryLink,
  getBusinessInfo
};
const paymentsService = require("./payments.service");
const repository = require("./payments.repository");

async function validateVictoryLink(req, res) {
  try {
    const result = await paymentsService.validateVictoryLinkForUser(
      req.user.id,
      req.body?.victoryLink
    );

    return res.status(200).json({
      success: true,
      message: "Le lien Victory Automatic existe et son parrain est enregistré dans Point Focal.",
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

async function getEntryBusiness(req, res) {
  try {
    const business = await repository.findConfiguredEntryBusiness();
    if (!business) {
      return res.status(404).json({
        success: false,
        message: "Aucun business d’entrée actif et configuré."
      });
    }

    return res.json({
      success: true,
      business: {
        slug: business.slug,
        nom: business.nom,
        montant: Number(business.montant_provision),
        formatLien: business.format_lien,
        typeVerification: business.type_verification,
        genereLienPf: business.genere_lien_pf
      }
    });
  } catch (error) {
    console.error("[Payment] Lecture du business d’entrée impossible:", error);
    return res.status(500).json({
      success: false,
      message: "Impossible de charger le business d’entrée."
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

    const business = await repository.findBusinessBySlug(slug);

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
        montant: Number(business.montant_provision)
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
  getBusinessInfo,
  getEntryBusiness
};
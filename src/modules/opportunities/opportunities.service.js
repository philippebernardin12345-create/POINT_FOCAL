/**
 * POINT FOCAL V10.4 - Service Opportunités
 *
 * RÉFÉRENCE : Constitution Technique V10.4 - Article 4, 5, 6
 */

const registry = require("./opportunities.registry");
const opportunitiesRepository = require("./opportunities.repository");
const {
  getEntryOpportunity: engineGetEntryOpportunity,
  getGeneratorOpportunity: engineGetGeneratorOpportunity,
  getNextOpportunity: engineGetNextOpportunity,
  getOpportunityBySlug: engineGetOpportunityBySlug,
  getOpportunityById: engineGetOpportunityById,
  getAvailableOpportunities
} = require("../../core/opportunity.engine");
const followmeEngine = require("../../core/followme.engine");
const { findUserById } = require("../users/users.repository");
const { resolveRegisteredSponsor } = require("../../core/registered-sponsor.service");
const { logger } = require("../../utils/logger");

/**
 * Récupère toutes les opportunités
 */
async function getAllOpportunities() {
  return registry.list();
}

/**
 * Récupère les opportunités actives
 */
async function getActiveOpportunities() {
  return getAvailableOpportunities();
}


/**
 * Returns the active opportunity sequence and the authenticated user's states.
 */
async function getUserProgress(userId) {
  return opportunitiesRepository.findActiveForUser(userId);
}

/**
 * Enregistre le lien Follow Me pour une opportunité
 */
async function registerFollowMeLink({ userId, opportunityId, referralLink, targetAddress = null, paymentHash = null, sponsorId = null }, options = {}) {
  try {
    // Vérifier que l'opportunité existe
    const opportunity = await engineGetOpportunityById(opportunityId);

    if (!opportunity) {
      throw new Error("Opportunité introuvable");
    }

    // Vérifier que l'opportunité est active
    if (opportunity.status !== "active" && opportunity.isActive !== true) {
      throw new Error("Opportunité non active");
    }

    // Enregistrer le lien via le service Follow Me
    const result = await followmeEngine.registerUserLink({
      userId,
      opportunityId,
      referralLink,
      targetAddress,
      paymentHash,
      sponsorId
    }, options);

    return result;
  } catch (error) {
    logger.error("[OpportunitiesService] Erreur registerFollowMeLink:", error);
    throw error;
  }
}

/**
 * Prévalide le parrain d'un lien pour toute opportunité Follow Me.
 * Le sponsorId n'est jamais pris depuis le client : seule la structure
 * du lien et le parrain structurel enregistré sont utilisés.
 */
async function validateFollowMeLink({ userId, opportunityId, referralLink }) {
  if (!userId || !opportunityId || !referralLink) {
    throw new Error("Utilisateur, opportunité et lien sont obligatoires.");
  }

  const opportunity = await engineGetOpportunityById(opportunityId);
  if (!opportunity) throw new Error("Opportunité introuvable");
  if (opportunity.status !== "active" && opportunity.isActive !== true) {
    throw new Error("Opportunité non active");
  }

  if (
    opportunity.validationRules &&
    !(await followmeEngine.validateLink(referralLink, opportunity.validationRules))
  ) {
    throw new Error("Format de lien invalide pour cette opportunité");
  }

  const structure = await followmeEngine.validateLinkStructure(referralLink, opportunity);
  if (!structure.valid) throw new Error(structure.message || "Lien invalide");

  const user = await findUserById(userId);
  if (!user) throw new Error("Utilisateur introuvable.");

  const resolved = await resolveRegisteredSponsor({
    user,
    referralLink
  });

  return {
    success: true,
    sponsorUserId: resolved.sponsorId
  };
}

/**
 * Vérifie si une opportunité peut générer le lien PF
 */
async function canGeneratePointFocalLink(opportunityId) {
  const opportunity = await engineGetOpportunityById(opportunityId);

  if (!opportunity) {
    return false;
  }

  return opportunity.canGeneratePointFocalLink === true;
}

/**
 * Récupère les exigences de provision d'une opportunité
 */
async function getProvisionRequirements(opportunityId) {
  const opportunity = await engineGetOpportunityById(opportunityId);

  if (!opportunity) {
    return { requires: false, amount: null, message: null };
  }

  return {
    requires: opportunity.requiresProvision === true,
    amount: opportunity.provisionAmount || null,
    message: opportunity.provisionMessage || null
  };
}

module.exports = {
  getAllOpportunities,
  getActiveOpportunities,
  getUserProgress,
  getEntryOpportunity: engineGetEntryOpportunity,
  getGeneratorOpportunity: engineGetGeneratorOpportunity,
  getNextOpportunity: engineGetNextOpportunity,
  getOpportunityBySlug: engineGetOpportunityBySlug,
  registerFollowMeLink,
  validateFollowMeLink,
  canGeneratePointFocalLink,
  getProvisionRequirements
};
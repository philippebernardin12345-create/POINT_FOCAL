const repository = require(
  "./victory.repository"
);

const opportunityService = require(
  "../opportunities/opportunities.service"
);

const paymentRepository = require("../payments/payments.repository");

const videoService = require("../video/video.service");

const { getEntryOpportunity } = require("../../core/opportunity.engine");

function normalizeVictoryLink(victoryLink) {
  return String(victoryLink || "")
    .trim()
    .replace(/\/+$/, "");
}

function extractVictoryIdentifier(link, format) {
  const value = String(link || "").trim();
  if (typeof format !== "string" || format.split("{code}").length !== 2) throw new Error("Format du business non configuré.");
  const [prefix, suffix] = format.split("{code}");
  const url = new URL(value);
  if (url.protocol !== "https:" || !value.startsWith(prefix) || !value.endsWith(suffix)) throw new Error("Lien incompatible avec le business actif.");
  const code = value.slice(prefix.length, suffix ? -suffix.length : undefined);
  if (!/^[a-zA-Z0-9._-]+$/.test(code)) throw new Error("Identifiant invalide.");
  return code;
}
function matchesBusiness(link, format) {
  try { extractVictoryIdentifier(link, format); return true; } catch { return false; }
}
function buildVictoryLink(identifier, format) {
  if (!/^[a-zA-Z0-9._-]+$/.test(String(identifier || ""))) throw new Error("Identifiant du parrain invalide.");
  const link = format.replace("{code}", identifier);
  extractVictoryIdentifier(link, format);
  return link;
}

function hasActivePointFocalLink(user) {
  const linkActive =
    user &&
    (
      user.link_active === true ||
      user.link_active === 1 ||
      String(user.link_active).toLowerCase() === "true"
    );

  const invitationCode = String(
    user?.invitation_code ?? ""
  ).trim();

  return Boolean(linkActive && invitationCode);
}

async function requireCompletedVideo(user) {
  /*
   * Un compte qui possède déjà un lien POINT FOCAL actif
   * et son code d'invitation ne repasse pas la vidéo.
   * Ces deux valeurs proviennent du profil chargé en base.
   */
  if (hasActivePointFocalLink(user)) {
    return;
  }

  if (!(await videoService.isVideoCompleted(user.id))) {
    throw new Error(
      `La vidéo obligatoire de ${videoService.VIDEO_REQUIRED_SECONDS} secondes doit être validée avant de continuer.`
    );
  }
}

async function assignVictoryLink(userId, options = {}) {
  if (!userId) {
    throw new Error(
      "Utilisateur non authentifié."
    );
  }

  const userWithSponsor =
    await repository.findUserWithSponsor(
      userId
    );

  if (!userWithSponsor) {
    throw new Error(
      "Utilisateur introuvable."
    );
  }

  await requireCompletedVideo(userWithSponsor);

  if (
    userWithSponsor.victory_expired === true ||
    userWithSponsor.status === "expired"
  ) {
    throw new Error(
      "Votre délai de 24 heures a expiré. Demandez une réactivation."
    );
  }

  const business = await paymentRepository.findActiveEntryBusiness();
  if (!business || (options.business && options.business !== business.slug)) throw new Error("Business d’entrée indisponible ou modifié.");
  const format = business.format_lien;
  let assignedVictoryLink = null;
  let assignedSponsorUserId = null;
  let source = null;

  /*
    PRIORITÉ 1 :
    lien du business du parrain réel.
  */
  if (
    userWithSponsor.sponsor_user_id &&
    userWithSponsor.sponsor_victory_link &&
    matchesBusiness(userWithSponsor.sponsor_victory_link, format)
  ) {
    assignedVictoryLink =
      userWithSponsor.sponsor_victory_link;

    assignedSponsorUserId =
      userWithSponsor.sponsor_user_id;

    source = "sponsor";
  }

  /*
    PRIORITÉ 3 :
    lien Victory du compte racine.
  */
  if (!assignedVictoryLink) {
    const rootUser =
      await repository.findRootVictoryLink();

    if (
      rootUser &&
      rootUser.victory_personal_link &&
      matchesBusiness(rootUser.victory_personal_link, format)
    ) {
      assignedVictoryLink =
        rootUser.victory_personal_link;

      assignedSponsorUserId =
        rootUser.id || null;

      source = "root-user";
    }
  }

  /*
    PRIORITÉ 4 :
    lien racine enregistré dans opportunities.
  */
    if (!assignedVictoryLink) {
      const entryOpportunity = await getEntryOpportunity({ userId });

      if (entryOpportunity && entryOpportunity.rootSponsorLink && matchesBusiness(entryOpportunity.rootSponsorLink, format)) {
        assignedVictoryLink = entryOpportunity.rootSponsorLink;
        source = "root-opportunity";
      }
    }

  if (!assignedVictoryLink) {
    throw new Error(
      "Aucun lien du business disponible."
    );
  }

  const victoryParentIdentifier =
    extractVictoryIdentifier(
      assignedVictoryLink, format
    );

  const registeredSponsor = await paymentRepository.findUserByBusinessLink(assignedVictoryLink, business.slug);
  if (!registeredSponsor || String(registeredSponsor.id) === String(userId)) throw new Error("Parrain du business non enregistré ou invalide.");
  assignedSponsorUserId = registeredSponsor.id;

  const savedParentIdentifier =
    await repository
      .saveVictoryParentIdentifier(
        userId,
        victoryParentIdentifier,
        { ...options, businessId: business.id, sponsorId: assignedSponsorUserId }
      );

  if (!savedParentIdentifier) {
    throw new Error(
      "Impossible d’enregistrer l’identifiant Victory du parrain."
    );
  }

  const now = new Date();

  const expiresAt = new Date(
    now.getTime() +
      24 * 60 * 60 * 1000
  );

  const assignedUser =
    await repository.markVictoryAssigned(
      userId,
      now,
      expiresAt,
      options
    );

  if (!assignedUser) {
    throw new Error(
      "Impossible d’attribuer le lien du business."
    );
  }

  return {
    url: normalizeVictoryLink(
      assignedVictoryLink
    ),

    source,

    sponsorUserId:
      assignedSponsorUserId,

    victoryParentIdentifier,

    startedAt:
      assignedUser.victory_started_at,

    expiresAt:
      assignedUser.victory_expires_at
  };
}

async function saveVictoryPersonalLink(
  userId,
  victoryPersonalLink
) {
  if (!userId) {
    throw new Error(
      "Utilisateur non authentifié."
    );
  }

  const business = await paymentRepository.findActiveEntryBusiness();
  if (!business) throw new Error("Business d’entrée indisponible.");
  const format = business.format_lien;
  const normalizedPersonalLink =
    normalizeVictoryLink(
      victoryPersonalLink
    );

  /*
    Vérifie le domaine, le chemin et
    l’identifiant du lien personnel.
  */
  extractVictoryIdentifier(
    normalizedPersonalLink, format
  );

  const user =
    await repository.findUserWithSponsor(
      userId
    );

  if (!user) {
    throw new Error(
      "Utilisateur introuvable."
    );
  }

  await requireCompletedVideo(user);

  if (
    user.victory_expired === true ||
    user.status === "expired"
  ) {
    throw new Error(
      "Votre délai de 24 heures a expiré. Demandez une réactivation."
    );
  }

  if (String(user.entry_assignment_business_id || '') !== String(business.id) || !user.entry_assignment_sponsor_id) throw new Error('Veuillez obtenir une attribution pour le business actif.');

  if (!user.victory_started_at) {
    throw new Error(
      "Aucun lien du business ne vous a encore été attribué."
    );
  }

  if (
    user.victory_expires_at &&
    new Date(user.victory_expires_at) <
      new Date()
  ) {
    throw new Error(
      "Votre délai de 24 heures a expiré. Demandez une réactivation."
    );
  }

  if (user.victory_personal_link) {
    throw new Error(
      "Votre lien du business est déjà enregistré."
    );
  }

  const duplicateLink =
    await paymentRepository.findUserByBusinessLink(normalizedPersonalLink, business.slug);

  if (
    duplicateLink &&
    duplicateLink.id !== userId
  ) {
    throw new Error(
      "Ce lien du business appartient déjà à un autre membre."
    );
  }

  if (!user.victory_parent_identifier) {
    throw new Error(
      "Le parrain Victory attribué est introuvable."
    );
  }

  /*
    Le lien du parrain est reconstruit
    à partir de l’identifiant enregistré
    lors de l’attribution.
  */
  const realParentLink =
    buildVictoryLink(
      user.victory_parent_identifier, format
    );

  if (
    normalizedPersonalLink ===
    realParentLink
  ) {
    throw new Error(
      "Votre lien personnel ne peut pas être identique au lien du parrain."
    );
  }

  const opportunity = await getEntryOpportunity({ userId });

  if (!opportunity) {
    throw new Error("Aucune opportunité d’entrée active et disponible.");
  }

  /*
    Le moteur Follow Me enregistre le lien personnel
    dans user_opportunities avec le sponsor Victory attribué.
  */
  const parentUser =
    await paymentRepository.findUserByBusinessLink(realParentLink, business.slug);

  if (!parentUser || String(parentUser.id) !== String(user.entry_assignment_sponsor_id)) {
    throw new Error(
      "Le parrain Victory attribué n’est pas enregistré dans Point Focal."
    );
  }

  const assignment =
    await opportunityService.registerFollowMeLink({
      userId,
      opportunityId: opportunity.id,
      referralLink: normalizedPersonalLink,
      targetAddress: null,
      paymentHash: null,
      sponsorId: parentUser.id
    });

  if (!assignment || assignment.success !== true) {
    throw new Error(
      "Impossible d’enregistrer le lien avec son parrain Point Focal."
    );
  }

  const savedUser =
    await repository.saveVictoryPersonalLink(
      userId,
      normalizedPersonalLink
    );

  if (!savedUser) {
    throw new Error(
      "Impossible d’enregistrer le lien du business."
    );
  }

  return {
    victoryPersonalLink:
      savedUser.victory_personal_link,

    victoryParentLink:
      realParentLink,

    opportunityId:
      opportunity.id
  };
}

async function reactivateVictory(userId) {
  if (!userId) {
    throw new Error(
      "Utilisateur non authentifié."
    );
  }

  const user =
    await repository.reactivateVictoryUser(
      userId
    );

  if (!user) {
    throw new Error(
      "Ce compte n’est pas expiré ou ne peut pas être réactivé."
    );
  }

  return {
    message:
      "Votre compte a été réactivé avec succès. Un nouveau délai de 24 heures commence maintenant.",

    status:
      user.status,

    startedAt:
      user.victory_started_at,

    expiresAt:
      user.victory_expires_at,

    victoryExpired:
      user.victory_expired,

    linkActive:
      user.link_active
  };
}

module.exports = {
  assignVictoryLink,
  saveVictoryPersonalLink,
  reactivateVictory
};

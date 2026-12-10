const repository = require(
  "./victory.repository"
);

const opportunityService = require(
  "../opportunities/opportunities.service"
);

const videoService = require("../video/video.service");

const { getEntryOpportunity } = require("../../core/opportunity.engine");

function normalizeVictoryLink(victoryLink) {
  return String(victoryLink || "")
    .trim()
    .replace(/\/+$/, "");
}

function extractVictoryIdentifier(victoryLink) {
  let parsedUrl;

  try {
    parsedUrl = new URL(
      normalizeVictoryLink(victoryLink)
    );
  } catch {
    throw new Error(
      "Lien Victory Automatic invalide."
    );
  }

  if (
    parsedUrl.protocol === "https:" &&
    parsedUrl.hostname.toLowerCase().replace(/^www\./, "") ===
      "xglobalmatrix.com"
  ) {
    const referral = String(
      parsedUrl.searchParams.get("referral") || ""
    ).trim();

    if (!/^[a-zA-Z0-9._-]+$/.test(referral)) {
      throw new Error("Identifiant XGLOBAL MATRIX invalide.");
    }

    return referral;
  }

  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname.toLowerCase() !==
      "victoryautomatic.com"
  ) {
    throw new Error(
      "Le lien Victory Automatic utilise un domaine invalide."
    );
  }

  const parts = parsedUrl.pathname
    .split("/")
    .filter(Boolean);

  if (
    parts.length !== 3 ||
    parts[0] !== "user" ||
    parts[1] !== "register"
  ) {
    throw new Error(
      "Le lien Victory Automatic ne respecte pas le format attendu."
    );
  }

  const identifier =
    decodeURIComponent(parts[2]).trim();

  if (!identifier) {
    throw new Error(
      "Identifiant Victory introuvable."
    );
  }

  if (
    !/^[a-zA-Z0-9._-]+$/.test(
      identifier
    )
  ) {
    throw new Error(
      "Identifiant Victory invalide."
    );
  }

  return identifier;
}

function buildVictoryLink(identifier) {
  const normalizedIdentifier =
    String(identifier || "").trim();

  if (!normalizedIdentifier) {
    throw new Error(
      "Identifiant du parrain Victory manquant."
    );
  }

  return (
    "https://victoryautomatic.com/user/register/" +
    encodeURIComponent(normalizedIdentifier)
  );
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

function isXglobalLink(link) {
  try {
    const u = new URL(normalizeVictoryLink(link));
    return (
      u.protocol === "https:" &&
      u.hostname.toLowerCase().replace(/^www\./, "") ===
        "xglobalmatrix.com"
    );
  } catch {
    return false;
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

  let assignedVictoryLink = null;
  let assignedSponsorUserId = null;
  let source = null;

  /*
    PRIORITÉ 1 :
    lien Victory Automatic du parrain réel.
  */
  if (
    userWithSponsor.sponsor_user_id &&
    userWithSponsor.sponsor_victory_link &&
    isXglobalLink(userWithSponsor.sponsor_victory_link)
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
      isXglobalLink(rootUser.victory_personal_link)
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

      if (entryOpportunity && entryOpportunity.rootSponsorLink) {
        assignedVictoryLink = entryOpportunity.rootSponsorLink;
        source = "root-opportunity";
      }
    }

  if (!assignedVictoryLink) {
    throw new Error(
      "Aucun lien Victory Automatic disponible."
    );
  }

  const victoryParentIdentifier =
    extractVictoryIdentifier(
      assignedVictoryLink
    );

  const savedParentIdentifier =
    await repository
      .saveVictoryParentIdentifier(
        userId,
        victoryParentIdentifier,
        options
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
      "Impossible d’attribuer le lien Victory Automatic."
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

  const normalizedPersonalLink =
    normalizeVictoryLink(
      victoryPersonalLink
    );

  /*
    Vérifie le domaine, le chemin et
    l’identifiant du lien personnel.
  */
  extractVictoryIdentifier(
    normalizedPersonalLink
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

  if (!user.victory_started_at) {
    throw new Error(
      "Aucun lien Victory Automatic ne vous a encore été attribué."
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
      "Votre lien Victory Automatic est déjà enregistré."
    );
  }

  const duplicateLink =
    await repository
      .findUserByVictoryPersonalLink(
        normalizedPersonalLink
      );

  if (
    duplicateLink &&
    duplicateLink.id !== userId
  ) {
    throw new Error(
      "Ce lien Victory Automatic appartient déjà à un autre membre."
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
      user.victory_parent_identifier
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
    await repository.findUserByVictoryIdentifier(
      user.victory_parent_identifier
    );

  if (!parentUser) {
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
      "Impossible d’enregistrer le lien Victory Automatic."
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

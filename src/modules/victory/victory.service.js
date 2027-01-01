const db = require("../../config/db");
const repository = require("./victory.repository");
const opportunityService = require("../opportunities/opportunities.service");
const videoService = require("../video/video.service");
const { getEntryOpportunity } = require("../../core/opportunity.engine");

const VICTORY_EXPIRY_ENABLED = false; // true = remettre le délai de 24 h

/* Business 1 = première ligne active de pf_businesses */
async function getActiveBusiness() {
  const result = await db.query(
    "SELECT * FROM pf_businesses WHERE actif = true ORDER BY id LIMIT 1"
  );
  const business = result.rows[0];

  if (!business) {
    throw new Error("Aucun business disponible actuellement.");
  }

  const parts = String(business.format_lien || "").trim().split("{code}");

  if (parts.length !== 2) {
    throw new Error("Le format du lien de ce business n’est pas configuré.");
  }

  return { ...business, prefix: parts[0], suffix: parts[1] };
}

function normalizeLink(link) {
  return String(link || "").trim().replace(/\/+$/, "");
}

/* Renvoie l’identifiant si le lien appartient au business, sinon null */
function readCode(link, business) {
  const value = normalizeLink(link);
  const { prefix } = business;
  const suffix = business.suffix.replace(/\/+$/, "");

  if (!value.startsWith(prefix) || !value.endsWith(suffix)) {
    return null;
  }

  const code = value.slice(prefix.length, value.length - suffix.length);
  return /^[a-zA-Z0-9._-]+$/.test(code) ? code : null;
}

function requireCode(link, business) {
  const code = readCode(link, business);

  if (!code) {
    throw new Error(
      `Lien ${business.nom} invalide. Format attendu : ` +
        `${business.prefix}identifiant${business.suffix}`
    );
  }

  return code;
}

function checkExpiry(user) {
  if (!VICTORY_EXPIRY_ENABLED) return;

  if (
    user.victory_expired === true ||
    user.status === "expired" ||
    (user.victory_expires_at &&
      new Date(user.victory_expires_at) < new Date())
  ) {
    throw new Error(
      "Votre délai de 24 heures a expiré. Demandez une réactivation."
    );
  }
}

function hasActivePointFocalLink(user) {
  const active = String(user?.link_active).toLowerCase();
  const code = String(user?.invitation_code ?? "").trim();
  return Boolean((active === "true" || active === "1") && code);
}

async function requireCompletedVideo(user) {
  if (hasActivePointFocalLink(user)) return;

  if (!(await videoService.isVideoCompleted(user.id))) {
    throw new Error(
      `La vidéo obligatoire de ${videoService.VIDEO_REQUIRED_SECONDS} secondes doit être validée avant de continuer.`
    );
  }
}

async function loadUser(userId) {
  if (!userId) {
    throw new Error("Utilisateur non authentifié.");
  }

  const user = await repository.findUserWithSponsor(userId);

  if (!user) {
    throw new Error("Utilisateur introuvable.");
  }

  await requireCompletedVideo(user);
  checkExpiry(user);
  return user;
}

async function assignVictoryLink(userId, options = {}) {
  const user = await loadUser(userId);
  const business = await getActiveBusiness();

  let link = null;
  let sponsorUserId = null;
  let source = null;

  /* 1. Le parrain réel */
  if (user.sponsor_user_id && readCode(user.sponsor_victory_link, business)) {
    link = user.sponsor_victory_link;
    sponsorUserId = user.sponsor_user_id;
    source = "sponsor";
  }

  /* 2. Le compte racine */
  if (!link) {
    const root = await repository.findRootVictoryLink();

    if (root && readCode(root.victory_personal_link, business)) {
      link = root.victory_personal_link;
      sponsorUserId = root.id;
      source = "root-user";
    }
  }

  /* 3. Le lien racine de l’opportunité */
  if (!link) {
    const entry = await getEntryOpportunity({ userId });

    if (entry && readCode(entry.rootSponsorLink, business)) {
      link = entry.rootSponsorLink;
      source = "root-opportunity";
    }
  }

  if (!link) {
    throw new Error(`Aucun lien ${business.nom} disponible.`);
  }

  const parentIdentifier = readCode(link, business);

  const savedParent = await repository.saveVictoryParentIdentifier(
    userId,
    parentIdentifier,
    options
  );

  if (!savedParent) {
    throw new Error("Impossible d’enregistrer l’identifiant du parrain.");
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const assigned = await repository.markVictoryAssigned(
    userId,
    now,
    expiresAt,
    options
  );

  if (!assigned) {
    throw new Error(`Impossible d’attribuer le lien ${business.nom}.`);
  }

  return {
    url: normalizeLink(link),
    source,
    sponsorUserId,
    victoryParentIdentifier: parentIdentifier,
    startedAt: assigned.victory_started_at,
    expiresAt: assigned.victory_expires_at
  };
}

async function saveVictoryPersonalLink(userId, victoryPersonalLink) {
  const user = await loadUser(userId);
  const business = await getActiveBusiness();
  const link = normalizeLink(victoryPersonalLink);
  const code = requireCode(link, business);

  if (!user.victory_started_at) {
    throw new Error(`Aucun lien ${business.nom} ne vous a encore été attribué.`);
  }

  if (readCode(user.victory_personal_link, business)) {
    throw new Error(`Votre lien ${business.nom} est déjà enregistré.`);
  }

  const duplicate = await repository.findUserByVictoryPersonalLink(link);

  if (duplicate && duplicate.id !== userId) {
    throw new Error("Ce lien appartient déjà à un autre membre.");
  }

  if (!user.victory_parent_identifier) {
    throw new Error("Le parrain attribué est introuvable.");
  }

  if (code === user.victory_parent_identifier) {
    throw new Error(
      "Votre lien personnel ne peut pas être identique au lien du parrain."
    );
  }

  const opportunity = await opportunityService.getOpportunityBySlug(
    business.slug
  );

  if (!opportunity) {
    throw new Error("L’opportunité de ce business est introuvable.");
  }

  const parent = await repository.findUserByVictoryIdentifier(
    user.victory_parent_identifier
  );

  if (!parent) {
    throw new Error("Le parrain attribué n’est pas enregistré dans Point Focal.");
  }

  const assignment = await opportunityService.registerFollowMeLink({
    userId,
    opportunityId: opportunity.id,
    referralLink: link,
    targetAddress: null,
    paymentHash: null,
    sponsorId: parent.id
  });

  if (!assignment || assignment.success !== true) {
    throw new Error("Impossible d’enregistrer le lien avec son parrain.");
  }

  const saved = await repository.saveVictoryPersonalLink(userId, link);

  if (!saved) {
    throw new Error(`Impossible d’enregistrer le lien ${business.nom}.`);
  }

  return {
    victoryPersonalLink: saved.victory_personal_link,
    victoryParentLink:
      business.prefix +
      encodeURIComponent(user.victory_parent_identifier) +
      business.suffix,
    opportunityId: opportunity.id
  };
}

async function reactivateVictory(userId) {
  if (!userId) {
    throw new Error("Utilisateur non authentifié.");
  }

  const user = await repository.reactivateVictoryUser(userId);

  if (!user) {
    throw new Error(
      "Ce compte n’est pas expiré ou ne peut pas être réactivé."
    );
  }

  return {
    message:
      "Votre compte a été réactivé avec succès. Un nouveau délai de 24 heures commence maintenant.",
    status: user.status,
    startedAt: user.victory_started_at,
    expiresAt: user.victory_expires_at,
    victoryExpired: user.victory_expired,
    linkActive: user.link_active
  };
}

module.exports = {
  requireCompletedVideo,
  assignVictoryLink,
  saveVictoryPersonalLink,
  reactivateVictory
};

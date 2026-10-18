const {
  findUserById,
  findUserByInvitationCode
} = require("../modules/users/users.repository");

async function extractSponsorFromLink(link) {
  let url;
  try {
    url = new URL(String(link || "").trim());
  } catch {
    throw new Error("Lien de parrainage invalide.");
  }

  const params = new URLSearchParams(url.search);
  const code = params.get("ref") || params.get("code") || params.get("invitation");

  if (code) {
    const sponsor = await findUserByInvitationCode(code);
    if (!sponsor) {
      const error = new Error(
        "Le code du parrain du lien n'est pas enregistré dans Point Focal."
      );
      error.code = "UNREGISTERED_SPONSOR";
      throw error;
    }
    return sponsor;
  }

  const pathParts = url.pathname.split("/").filter(Boolean);
  const lastPart = pathParts[pathParts.length - 1];
  if (lastPart) {
    const sponsor = await findUserByInvitationCode(lastPart);
    if (sponsor) return sponsor;
  }

  return null;
}

/**
 * Resolves an opportunity sponsor and confirms it is a Point Focal member.
 * The same rule is used by generic Follow Me registrations and custom
 * opportunity flows. sponsorId must come from server-side assignment data.
 */
async function resolveRegisteredSponsor({
  user,
  userId,
  sponsorId = null,
  referralLink = null
} = {}) {
  const member = user || (userId ? await findUserById(userId) : null);
  if (userId && !member) {
    throw new Error("Utilisateur introuvable.");
  }

  const linkedSponsor = referralLink
    ? await extractSponsorFromLink(referralLink)
    : null;
  const assignedSponsorId = sponsorId || member?.sponsor_id || null;

  if (
    linkedSponsor &&
    assignedSponsorId &&
    String(linkedSponsor.id) !== String(assignedSponsorId)
  ) {
    throw new Error("Le parrain du lien ne correspond pas au parrain attribué.");
  }

  const resolvedSponsorId = linkedSponsor?.id || assignedSponsorId;
  if (!resolvedSponsorId) {
    throw new Error(
      "Le parrain associé à ce lien doit déjà être enregistré dans Point Focal."
    );
  }

  const sponsor = await findUserById(resolvedSponsorId);
  if (!sponsor) {
    throw new Error(
      "Le parrain associé à ce lien n'est pas enregistré dans Point Focal."
    );
  }

  return {
    sponsor,
    sponsorId: sponsor.id
  };
}

module.exports = {
  extractSponsorFromLink,
  resolveRegisteredSponsor
};

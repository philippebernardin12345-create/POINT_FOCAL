const repository = require("./payments.repository");
const opportunityService = require("../opportunities/opportunities.service");
const { withTransaction } = require("../../config/db");
const { confirmMatrixLinkHandoff } = require("./matrix-link-handoff");
const { generateUniqueInvitationCodes } = require("../../utils/codeGenerator");

const {
  web3,
  USDT_CONTRACT,
  ERC20_TRANSFER_TOPIC
} = require("../../config/blockchain");

const MIN_USDT_AMOUNT = 2.03;
const USDT_DECIMALS = 18;
const REQUIRED_CONFIRMATIONS = 12;
const DEFAULT_BUSINESS_SLUG = "xglobal-matrix";

function normalizeAddress(address) {
  return String(address || "")
    .trim()
    .toLowerCase();
}

function decodeTransferLog(log) {
  if (
    !log ||
    !log.topics ||
    log.topics.length < 3
  ) {
    throw new Error(
      "Journal de transfert blockchain invalide."
    );
  }

  const from =
    "0x" + String(log.topics[1]).slice(26);

  const to =
    "0x" + String(log.topics[2]).slice(26);

  const amountRaw = BigInt(log.data);

  const amount =
    Number(amountRaw) /
    Math.pow(10, USDT_DECIMALS);

  return {
    from: normalizeAddress(from),
    to: normalizeAddress(to),
    amount
  };
}

async function getTransactionTimestamp(blockNumber) {
  const block =
    await web3.eth.getBlock(blockNumber);

  if (!block) {
    throw new Error(
      "Bloc de la transaction introuvable."
    );
  }

  return Number(block.timestamp);
}

function validateVictoryLink(victoryLink) {
  let parsedVictoryUrl;

  try {
    parsedVictoryUrl = new URL(String(victoryLink || "").trim());
  } catch {
    throw new Error("Format du lien d’opportunité invalide.");
  }

  if (parsedVictoryUrl.protocol !== "https:") {
    throw new Error("Le lien d’opportunité doit commencer par https://.");
  }

  const victoryHost = parsedVictoryUrl.hostname
    .toLowerCase()
    .replace(/^www\./, "");

  if (victoryHost === "xglobalmatrix.com") {
    if (parsedVictoryUrl.pathname !== "/public/register.php") {
      throw new Error(
        "Le lien XGLOBAL MATRIX doit respecter le format https://xglobalmatrix.com/public/register.php?referral=identifiant."
      );
    }

    const referral = String(
      parsedVictoryUrl.searchParams.get("referral") || ""
    ).trim();

    if (!/^[a-zA-Z0-9._-]+$/.test(referral)) {
      throw new Error("Identifiant XGLOBAL MATRIX invalide.");
    }

    return {
      victoryIdentifier: referral,
      victoryHost,
      normalizedVictoryLink:
        `https://xglobalmatrix.com/public/register.php?referral=${encodeURIComponent(referral)}`
    };
  }

  let rawIdentifier;
  let pathPrefix;

  const pathParts = parsedVictoryUrl.pathname
    .split("/")
    .filter(Boolean);

  if (victoryHost === "victoryworld.club") {
    if (pathParts.length !== 1) {
      throw new Error(
        "Le lien Victory World doit respecter le format https://victoryworld.club/identifiant."
      );
    }
    rawIdentifier = pathParts[0];
    pathPrefix = "";
  } else if (
    ["victoryautomatic.com", "automaticvictory.com"].includes(victoryHost)
  ) {
    if (
      pathParts.length !== 3 ||
      pathParts[0] !== "user" ||
      pathParts[1] !== "register"
    ) {
      throw new Error(
        "Le lien Victory Automatic doit respecter le format https://victoryautomatic.com/user/register/identifiant."
      );
    }
    rawIdentifier = pathParts[2];
    pathPrefix = "/user/register";
  } else {
    throw new Error("Le lien fourni utilise un domaine invalide.");
  }

  let victoryIdentifier;
  try {
    victoryIdentifier = decodeURIComponent(rawIdentifier).trim();
  } catch {
    throw new Error("Identifiant invalide.");
  }

  if (
    !victoryIdentifier ||
    !/^[a-zA-Z0-9._-]+$/.test(victoryIdentifier)
  ) {
    throw new Error("Identifiant invalide.");
  }

  return {
    victoryIdentifier,
    victoryHost,
    normalizedVictoryLink:
      `https://${victoryHost}${pathPrefix}/${encodeURIComponent(victoryIdentifier)}`
  };
}

function validateTargetAddress(adresseCible) {
  const normalizedAddress =
    normalizeAddress(adresseCible);

  if (
    normalizedAddress.length !== 42 ||
    !normalizedAddress.startsWith("0x") ||
    !/^0x[a-f0-9]{40}$/.test(
      normalizedAddress
    ) ||
    !web3.utils.isAddress(
      normalizedAddress
    )
  ) {
    throw new Error(
      "L’adresse cible doit contenir exactement 42 caractères, commencer par 0x et être une adresse blockchain valide."
    );
  }

  return normalizedAddress;
}

function resolvePaymentTargetAddress(submittedAddress) {
  return validateTargetAddress(submittedAddress);
}

function validateTransactionHash(txHash) {
  const normalizedTxHash =
    String(txHash || "")
      .trim()
      .toLowerCase();

  if (
    normalizedTxHash.length !== 66 ||
    !normalizedTxHash.startsWith("0x") ||
    !/^0x[a-f0-9]{64}$/.test(
      normalizedTxHash
    ) ||
    !web3.utils.isHexStrict(
      normalizedTxHash
    )
  ) {
    throw new Error(
      "Le hash doit contenir exactement 66 caractères, commencer par 0x et contenir uniquement des caractères hexadécimaux."
    );
  }

  return normalizedTxHash;
}

async function verifyUsdtPayment(
  txHash,
  adresseCible,
  victoryAssignedAt,
  amountRequired,
  minConfirmations = REQUIRED_CONFIRMATIONS
) {
  const receipt =
    await web3.eth.getTransactionReceipt(
      txHash
    );

  if (!receipt) {
    throw new Error(
      "Transaction introuvable sur la BNB Chain."
    );
  }

  if (!receipt.status) {
    throw new Error(
      "Transaction échouée ou non confirmée."
    );
  }

  const latestBlockNumber =
    await web3.eth.getBlockNumber();

  const confirmations =
    Number(latestBlockNumber) -
    Number(receipt.blockNumber) +
    1;

  if (
    confirmations <
    minConfirmations
  ) {
    throw new Error(
      `Transaction trop récente. ${confirmations}/${minConfirmations} confirmations.`
    );
  }

  const victoryAssignedAtMs =
    new Date(
      victoryAssignedAt
    ).getTime();

  if (
    !victoryAssignedAtMs ||
    Number.isNaN(
      victoryAssignedAtMs
    )
  ) {
    throw new Error(
      "Date d’attribution du lien invalide."
    );
  }

  const victoryAssignedAtSeconds =
    Math.floor(
      victoryAssignedAtMs / 1000
    );

  const transactionTimestamp =
    await getTransactionTimestamp(
      receipt.blockNumber
    );

  if (
    transactionTimestamp <
    victoryAssignedAtSeconds
  ) {
    throw new Error(
      "Transaction trop ancienne. Le paiement/don doit être effectué après l’attribution du lien."
    );
  }

  const transferLog =
    receipt.logs.find((log) => {
      if (
        !log.topics ||
        log.topics.length < 3
      ) {
        return false;
      }

      const logContract =
        normalizeAddress(log.address);

      const transferTopic =
        String(
          log.topics[0]
        ).toLowerCase();

      const logTargetAddress =
        normalizeAddress(
          "0x" +
          String(
            log.topics[2]
          ).slice(26)
        );

      return (
        logContract ===
          normalizeAddress(
            USDT_CONTRACT
          ) &&
        transferTopic ===
          String(
            ERC20_TRANSFER_TOPIC
          ).toLowerCase() &&
        logTargetAddress ===
          normalizeAddress(adresseCible)
      );
    });

  if (!transferLog) {
    throw new Error(
      "Aucun transfert USDT BEP-20 vers l’adresse cible indiquée."
    );
  }

  const payment =
    decodeTransferLog(
      transferLog
    );

  if (payment.amount < amountRequired) {
    throw new Error(
      `Montant insuffisant. Minimum requis : ${amountRequired} USDT.`
    );
  }

  return {
    ...payment,
    confirmations,
    blockNumber:
      Number(receipt.blockNumber),
    transactionTimestamp
  };
}

async function verifyContractPayment(
  txHash,
  business,
  victoryAssignedAt,
  amountRequired
) {
  const contractAddress = normalizeAddress(business.adresse_contrat);
  const minConfirmations =
    Number(business.confirmations_min) || REQUIRED_CONFIRMATIONS;

  const receipt = await web3.eth.getTransactionReceipt(txHash);

  if (!receipt) {
    throw new Error("Transaction introuvable sur la blockchain.");
  }

  if (!receipt.status) {
    throw new Error("Transaction échouée ou non confirmée.");
  }

  if (normalizeAddress(receipt.to) !== contractAddress) {
    throw new Error(
      "Cette transaction n’est pas adressée au smart contract du business."
    );
  }

  const latestBlockNumber = await web3.eth.getBlockNumber();
  const confirmations =
    Number(latestBlockNumber) - Number(receipt.blockNumber) + 1;

  if (confirmations < minConfirmations) {
    throw new Error(
      `Transaction trop récente. ${confirmations}/${minConfirmations} confirmations.`
    );
  }

  const assignedMs = new Date(victoryAssignedAt).getTime();
  if (!assignedMs || Number.isNaN(assignedMs)) {
    throw new Error("Date d’attribution du lien invalide.");
  }

  const transactionTimestamp =
    await getTransactionTimestamp(receipt.blockNumber);

  if (transactionTimestamp < Math.floor(assignedMs / 1000)) {
    throw new Error(
      "Transaction trop ancienne. Le paiement doit être effectué après l’attribution du lien."
    );
  }

  if (business.evenement_attendu) {
    const expectedTopic = String(business.evenement_attendu)
      .trim()
      .toLowerCase();

    const eventFound = receipt.logs.some(
      (log) =>
        normalizeAddress(log.address) === contractAddress &&
        log.topics &&
        log.topics[0] &&
        String(log.topics[0]).toLowerCase() === expectedTopic
    );

    if (!eventFound) {
      throw new Error(
        "L’événement attendu du smart contract est absent de cette transaction."
      );
    }
  }

  const sender = normalizeAddress(receipt.from);

  const expectedTopic = String(business.evenement_attendu || "")
    .trim()
    .toLowerCase();

  const paymentLog = receipt.logs.find(
    (log) =>
      normalizeAddress(log.address) === contractAddress &&
      log.topics &&
      log.topics.length >= 3 &&
      String(log.topics[0]).toLowerCase() === expectedTopic
  );

  if (!paymentLog) {
    throw new Error(
      "L’événement de paiement du smart contract est absent de cette transaction."
    );
  }

  const eventUser = normalizeAddress(
    "0x" + String(paymentLog.topics[2]).slice(26)
  );

  if (eventUser !== sender) {
    throw new Error(
      "Ce paiement n’a pas été effectué par l’expéditeur de la transaction."
    );
  }

  const totalAmount =
    Number(BigInt(paymentLog.data)) / Math.pow(10, USDT_DECIMALS);

  if (totalAmount < amountRequired) {
    throw new Error(
      `Montant insuffisant. Minimum requis : ${amountRequired} USDT.`
    );
  }

  return {
    from: sender,
    to: contractAddress,
    amount: totalAmount,
    confirmations,
    blockNumber: Number(receipt.blockNumber),
    transactionTimestamp
  };
}

async function verifyVictoryAccountExists(
  victoryIdentifier,
  normalizedVictoryLink
) {
  const host = new URL(normalizedVictoryLink).hostname
    .toLowerCase()
    .replace(/^www\./, "");

  if (host === "xglobalmatrix.com") {
    return { sponsorIdentifier: victoryIdentifier };
  }

  const isWorld = host === "victoryworld.club";

  const verificationUrl = isWorld
    ? normalizedVictoryLink
    : `https://victoryautomatic.com/user/register/${encodeURIComponent(victoryIdentifier)}`;

  const expectedHost = isWorld
    ? "victoryworld.club"
    : "victoryautomatic.com";

  const unavailable = () => {
    const error = new Error(
      "La vérification du lien d’opportunité est temporairement indisponible. Réessayez."
    );
    error.statusCode = 503;
    return error;
  };

  let response;
  try {
    response = await fetch(verificationUrl, {
      method: "GET",
      headers: {
        Accept: "text/html",
        "User-Agent": "PointFocal-Link-Validator/1.0"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    throw unavailable();
  }

  let finalUrl;
  try {
    finalUrl = new URL(response.url || verificationUrl);
  } catch {
    finalUrl = null;
  }

  if (
    !response.ok ||
    !finalUrl ||
    finalUrl.hostname.toLowerCase().replace(/^www\./, "") !== expectedHost
  ) {
    throw unavailable();
  }

  if (isWorld) {
    return { sponsorIdentifier: victoryIdentifier };
  }

  const html = await response.text();
  const snapshotAttributeMatch = html.match(
    /\bwire:snapshot\s*=\s*(["'])([\s\S]*?)\1/i
  );

  let snapshot;
  try {
    const decodedSnapshot = String(snapshotAttributeMatch?.[2] || "")
      .replace(/&quot;/gi, '"')
      .replace(/&#0*34;/gi, '"')
      .replace(/&#x0*22;/gi, '"')
      .replace(/&amp;/gi, "&");
    snapshot = JSON.parse(decodedSnapshot);
  } catch {
    throw new Error(
      "Impossible d’identifier le parrain depuis ce lien. Vérifiez le lien personnel saisi."
    );
  }

  const sponsorIdentifier = String(
    snapshot?.data?.sponsor || ""
  ).trim();

  if (!/^[a-zA-Z0-9._-]+$/.test(sponsorIdentifier)) {
    throw new Error(
      "Impossible d’identifier le parrain depuis ce lien. Vérifiez le lien personnel saisi."
    );
  }

  return { sponsorIdentifier };
}

async function validateVictoryLinkForUser(userId, victoryLink, knownUser = null) {
  if (!userId) {
    throw new Error("Utilisateur non authentifié.");
  }

  const { victoryIdentifier, normalizedVictoryLink } =
    validateVictoryLink(victoryLink);

  const user =
    knownUser || await repository.findUserPaymentStart(userId);

  if (!user) {
    throw new Error("Utilisateur introuvable.");
  }

  if (!user.victory_assigned_at) {
    throw new Error(
      "Aucune attribution d’opportunité trouvée pour cet utilisateur."
    );
  }

  if (!user.victory_parent_identifier) {
    throw new Error("Le parrain attribué est introuvable.");
  }

  if (
    user.victory_expired === true ||
    user.status === "expired" ||
    (user.victory_expires_at && new Date() >= new Date(user.victory_expires_at))
  ) {
    throw new Error(
      "Votre délai de 24 heures a expiré. Votre place a été libérée."
    );
  }

  const identifierOwner =
    await repository.findUserByVictoryIdentifier(victoryIdentifier);

  if (
    identifierOwner &&
    String(identifierOwner.id) !== String(userId)
  ) {
    throw new Error(
      "Ce lien d’opportunité appartient déjà à un autre utilisateur Point Focal."
    );
  }

  const { sponsorIdentifier: linkOwnerIdentifier } =
    await verifyVictoryAccountExists(victoryIdentifier, normalizedVictoryLink);

  if (
    linkOwnerIdentifier.toLowerCase() !==
    victoryIdentifier.toLowerCase()
  ) {
    throw new Error(
      "Le lien fourni ne correspond pas à l’identifiant indiqué."
    );
  }

  const assignedSponsorIdentifier = String(
    user.victory_parent_identifier || ""
  ).trim();

  if (!assignedSponsorIdentifier) {
    throw new Error(
      "Le parrain attribué est introuvable."
    );
  }

  if (!/^[a-zA-Z0-9._-]+$/.test(assignedSponsorIdentifier)) {
    throw new Error(
      "Le parrain attribué est invalide."
    );
  }

  const victorySponsor =
    await repository.findUserByVictoryIdentifier(
      assignedSponsorIdentifier
    );

  if (!victorySponsor) {
    throw new Error(
      "Le parrain attribué n’est pas enregistré dans Point Focal."
    );
  }

  await require("../../core/registered-sponsor.service").resolveRegisteredSponsor({
    sponsorId: victorySponsor.id
  });

  return {
    victoryIdentifier,
    normalizedVictoryLink,
    victorySponsor
  };
}

async function autoTrigger(
  userId,
  payload = {}
) {
  if (!userId) {
    throw new Error(
      "Utilisateur non authentifié."
    );
  }

  const {
    victoryLink,
    adresseCible,
    txHash
  } = payload;

  if (!victoryLink) {
    throw new Error(
      "Lien d’opportunité personnel obligatoire."
    );
  }

  const {
    victoryIdentifier,
    normalizedVictoryLink
  } = validateVictoryLink(victoryLink);

  const businessEarly =
    await repository.findBusinessBySlug(
      String(payload.business || "").trim() || DEFAULT_BUSINESS_SLUG
    );

  const verificationType =
    (businessEarly && businessEarly.type_verification) || "adresse_hash";

  const isContract = verificationType === "smart_contract";
  const isDapp = verificationType === "dapp";

  if (isContract && !businessEarly.adresse_contrat) {
    throw new Error("Ce business n’est pas encore configuré.");
  }

  if (isDapp && !businessEarly.adresse_fixe_optionnelle) {
    throw new Error("Ce business n’est pas encore configuré.");
  }

  const normalizedTargetAddress = isContract
    ? validateTargetAddress(businessEarly.adresse_contrat)
    : isDapp
      ? validateTargetAddress(businessEarly.adresse_fixe_optionnelle)
      : resolvePaymentTargetAddress(adresseCible);

  const normalizedTxHash =
    validateTransactionHash(
      txHash
    );

  const user =
    await repository.findUserPaymentStart(
      userId
    );

  if (!user) {
    throw new Error(
      "Utilisateur introuvable."
    );
  }

  if (
    user.link_active === true &&
    user.victory_personal_link
  ) {
    const existingPublicLink =
        user.invitation_code
          ? `https://pointfocalapp.com/register.html?ref=${user.invitation_code}`
          : null;

      return {
      success: true,
      alreadyValidated: true,
      message:
        "Votre paiement a déjà été validé.",
      publicLink:
        existingPublicLink,
      victoryLink:
        user.victory_personal_link,
      victoryIdentifier:
        user.victory_identifier
    };
  }

  const linkValidation =
    await validateVictoryLinkForUser(
      userId,
      normalizedVictoryLink,
      user
    );

  const victorySponsor =
    linkValidation.victorySponsor;

  const existingPayment =
    await repository.findPaymentByHash(
      normalizedTxHash
    );

  if (existingPayment) {
    throw new Error(
      "Ce hash de transaction a déjà été utilisé."
    );
  }

  const business = businessEarly;

  if (!business || !business.actif) {
    throw new Error(
      "Ce business n’est pas disponible actuellement."
    );
  }

  const amountRequired =
    Number(business.montant_provision);

  if (!amountRequired || Number.isNaN(amountRequired)) {
    throw new Error(
      "Le montant de la provision n’est pas configuré."
    );
  }

  const payment = isContract
    ? await verifyContractPayment(
        normalizedTxHash,
        business,
        user.victory_assigned_at,
        amountRequired
      )
    : await verifyUsdtPayment(
        normalizedTxHash,
        normalizedTargetAddress,
        user.victory_assigned_at,
        amountRequired,
        Number(business.confirmations_min) || REQUIRED_CONFIRMATIONS
      );

  const victoryAutomatic =
    await opportunityService.getOpportunityBySlug(
      String(payload.business || "").trim() || DEFAULT_BUSINESS_SLUG
    );

  if (!victoryAutomatic || !victoryAutomatic.id) {
    throw new Error(
      "L’opportunité ciblée est introuvable."
    );
  }

  const activationResult = await withTransaction(async (client) => {
    const savedPayment =
      await repository.savePayment(
        userId,
        user.campaign_id,
        victoryAutomatic.id,
        normalizedTxHash,
        normalizedTargetAddress,
        payment.amount,
        amountRequired,
        { client }
      );

    if (!savedPayment) {
      throw new Error(
        "Impossible d’enregistrer le paiement."
      );
    }

    const savedVictoryLink =
      await repository.saveVictoryPersonalLink(
        userId,
        normalizedVictoryLink,
        victoryIdentifier,
        { client }
      );

    if (!savedVictoryLink) {
      throw new Error(
        "Impossible d’enregistrer le lien d’opportunité personnel."
      );
    }

    const membership =
      await opportunityService.registerFollowMeLink(
        {
          userId,
          opportunityId: victoryAutomatic.id,
          referralLink: normalizedVictoryLink,
          targetAddress: normalizedTargetAddress,
          paymentHash: normalizedTxHash,
          sponsorId: victorySponsor.id
        },
        { client }
      );

    if (!membership || membership.success !== true) {
      throw new Error(
        "Impossible d’enregistrer l’adhésion à l’opportunité."
      );
    }

    const [invitationCode] =
      await generateUniqueInvitationCodes(
        1,
        async (code) => {
          const authRepository =
            require("../auth/auth.repository");

          const existing =
            await authRepository.findUserByInvitationCode(
              code,
              { client }
            );

          return Boolean(existing);
        }
      );

    if (!invitationCode) {
      throw new Error(
        "Impossible de générer le code d’invitation unique."
      );
    }

    await confirmMatrixLinkHandoff(userId, business.slug);

    const activatedUser =
      await repository.activatePointFocalLink(
        userId,
        invitationCode,
        { client }
      );

    if (!activatedUser) {
      throw new Error(
        "Impossible d’activer le lien Point Focal."
      );
    }

    return {
      savedPayment,
      savedVictoryLink,
      activatedUser
    };
  });

  const {
    savedVictoryLink,
    activatedUser
  } = activationResult;

  const publicLink =
    `https://pointfocalapp.com/register.html?ref=${activatedUser.invitation_code}`;

  return {
    success: true,
    message:
      "Paiement validé et lien Point Focal activé.",
    publicLink,
    victoryLink:
      savedVictoryLink.victory_personal_link,
    victoryIdentifier:
      savedVictoryLink.victory_identifier,
    invitationCode:
      activatedUser.invitation_code,
    payment: {
      amount:
        payment.amount,
      targetAddress:
        payment.to,
      confirmations:
        payment.confirmations,
      blockNumber:
        payment.blockNumber
    }
  };
}

module.exports = {
  autoTrigger,
  validateVictoryLinkForUser,
  resolvePaymentTargetAddress
};
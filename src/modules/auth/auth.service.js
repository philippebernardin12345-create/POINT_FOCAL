 const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const authRepository = require("./auth.repository");
const db = require("../../config/db");
const v106Runtime = require("../../db/v106-runtime");
const notificationsService = require("../notifications/notifications.service");
const { signToken } = require("../../config/jwt");
const { getSponsorWhatsappContact } = require("../../utils/sponsor-contact");
const { sendEmail } = require("../../config/email");
const { isValidPassword } = require("../../utils/validators");
const { hashOtp } = require("../../utils/otp");
const { generateUniqueInvitationCodes } = require("../../utils/codeGenerator");

const ROOT_INVITATION_CODE = "ABCD1000";
const PRELAUNCH_INVITE_REQUIRED = false;

function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

async function register(payload) {
  const {
    email,
    whatsapp,
    countryCode,
    password,
    confirmPassword,
    invitationCode,
    sponsorCode,
    language = "fr"
  } = payload;

  const normalizedEmail =
    String(email || "").trim().toLowerCase();
  const normalizedCountryCode = /^[A-Z]{2}$/.test(String(countryCode || "").trim().toUpperCase())
    ? String(countryCode).trim().toUpperCase()
    : null;

  const providedSponsorCode =
    String(
      invitationCode ||
      sponsorCode ||
      ""
    )
      .trim()
      .toUpperCase();
  const prelaunchInviteToken =
    String(payload.prelaunchInviteToken || "").trim();

  /*
    Pendant LEADER_LAUNCH, une invitation distincte du code
    de parrain est obligatoire. Les comptes déjà créés ne sont
    pas concernés : ce contrôle ne s'applique qu'à register().
  */
  if (
    !normalizedEmail ||
    !whatsapp ||
    !password ||
    !confirmPassword
  ) {
    throw new Error(
      "Tous les champs obligatoires doivent être renseignés."
    );
  }

  if (password !== confirmPassword) {
    throw new Error(
      "Les mots de passe ne correspondent pas."
    );
  }

  if (!isValidPassword(password, 12) || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Le mot de passe doit contenir au moins 12 caractères et au maximum 72 octets UTF-8.");
  }

  const existingUser =
    await authRepository.findUserByEmail(
      normalizedEmail
    );

  if (existingUser) {
    throw new Error(
      "Cet email est déjà utilisé."
    );
  }

  let sponsor = null;
  let sponsorAssignment = "personal";

  const campaign =
    await authRepository.getActiveCampaign();

  if (!campaign) {
    throw new Error(
      "Aucune campagne active disponible."
    );
  }

  const passwordHash =
    await bcrypt.hash(password, 10);


  const isLeader = false;
  const isPrelaunchLeader = false;
  const linkActive = false;

  let skipOtpConfirmation = false;
  let globalPlacementSponsor = null;

  const user = await db.withTransaction(async (client) => {

    /*
      V10.6
      Le choix du parrain doit être effectué
      DANS la transaction afin d'éviter les courses
      concurrentes sur le FIFO et les slots.
    */

    const runtimeState =
      await v106Runtime.getRuntimeState({ client });

    if (!runtimeState) {
      throw new Error("V106_RUNTIME_STATE_NOT_CONFIGURED");
    }

    if (!["LEADER_LAUNCH", "NORMAL_OPERATION"].includes(runtimeState.phase)) {
      throw new Error("INSCRIPTION_PHASE_NOT_OPEN");
    }
    skipOtpConfirmation = runtimeState.phase === "NORMAL_OPERATION";

    let prelaunchInviteHash = null;

    if (runtimeState.phase === "LEADER_LAUNCH") {
      if (PRELAUNCH_INVITE_REQUIRED) {
        if (!prelaunchInviteToken) {
          throw new Error("Une invitation de prélancement est requise.");
        }

        prelaunchInviteHash = crypto
          .createHash("sha256")
          .update(prelaunchInviteToken)
          .digest("hex");

        const availableInvite =
          await authRepository.findAvailablePrelaunchInvite(
            prelaunchInviteHash,
            { client }
          );

        if (!availableInvite) {
          throw new Error("Invitation invalide ou déjà utilisée.");
        }
      }

      sponsor = await v106Runtime.resolveRootUser({ client, lock: false });

      if (!sponsor) {
        throw new Error("ROOT_USER_NOT_CONFIGURED");
      }

      sponsorAssignment = "root";
    } else if (providedSponsorCode) {
      sponsor =
        await authRepository.findUserByInvitationCode(
          providedSponsorCode,
          { client }
        );

      if (
        !sponsor &&
        providedSponsorCode === ROOT_INVITATION_CODE
      ) {
        sponsor =
          await v106Runtime.resolveRootUser({ client, lock: false });

        if (!sponsor) {
          throw new Error("ROOT_USER_NOT_CONFIGURED");
        }

        sponsorAssignment = "root";
      }

      if (!sponsor) {
        throw new Error("Code d'invitation invalide.");
      }

      if (
        providedSponsorCode !== ROOT_INVITATION_CODE &&
        sponsor.link_active !== true
      ) {
        throw new Error(
          "Ce lien Point Focal n'est pas encore actif."
        );
      }
    } else {
      /*
        NORMAL_OPERATION : sans code, la racine reste le parrain
        structurel. Le placement global est attribué séparément
        par le FIFO après création du compte.
      */
      sponsor = await v106Runtime.resolveRootUser({ client, lock: false });

      if (!sponsor) {
        throw new Error("ROOT_USER_NOT_CONFIGURED");
      }

      sponsorAssignment = "root";
    }

    const createdUser =
      await authRepository.createUser(
        {
          email: normalizedEmail,
          whatsapp,
          countryCode: normalizedCountryCode,
          passwordHash,
          language,
          status: "pending",
          emailConfirmed: skipOtpConfirmation,
          sponsorId: sponsor.id,
          campaignId: campaign.id,
          invitationCode: null,
          isLeader,
          isPrelaunchLeader,
          linkActive
        },
        { client }
      );

    if (!createdUser) {
      throw new Error(
        "Impossible de créer le compte utilisateur."
      );
    }

    if (prelaunchInviteHash) {
      const claimedInvite =
        await authRepository.claimPrelaunchInvite(
          prelaunchInviteHash,
          createdUser.id,
          { client }
        );

      if (!claimedInvite) {
        throw new Error("Invitation invalide ou déjà utilisée.");
      }
    }

    /*
      S2 :
      Pendant LEADER_LAUNCH, un candidat rattaché à la racine
      ne consomme aucun slot structurel avant validation OTP.

      users.sponsor_id conserve immédiatement le parrain personnel.
      La relation v106_global_sponsorships sera créée atomiquement
      lors de la confirmation OTP si le candidat devient préleader.

      En NORMAL_OPERATION, le placement global est choisi séparément
      par le FIFO et ne remplace jamais le parrain structurel.
    */
    const deferRootStructuralSlot =
      runtimeState?.phase === "LEADER_LAUNCH" &&
      runtimeState?.root_user_id &&
      String(sponsor.id) === String(runtimeState.root_user_id);

    if (!deferRootStructuralSlot) {
      /*
        En NORMAL_OPERATION, le placement global est indépendant
        du parrain personnel : le FIFO choisit le membre éligible
        le plus ancien qui possède encore une place.
        En LEADER_LAUNCH, conserver le rattachement de prélancement.
      */
      globalPlacementSponsor = runtimeState.phase === "NORMAL_OPERATION"
        ? await authRepository.findOldestAvailableSponsorForGlobalPlacementFifo({ client })
        : sponsor;

      if (!globalPlacementSponsor) {
        throw new Error("Aucune place disponible dans le FIFO de placement global.");
      }

      const globalSponsorship =
        await v106Runtime.assignGlobalSponsor(
          globalPlacementSponsor.id,
          createdUser.id,
          { client }
        );

      if (!globalSponsorship) {
        throw new Error(
          "Impossible d'enregistrer le placement global V10.6."
        );
      }
    }

    return createdUser;
  });

  let assignmentMessage =
    "Votre parrain personnel a été enregistré.";

  if (sponsorAssignment === "fifo") {
    assignmentMessage =
      "Un parrain disponible vous a été attribué automatiquement.";
  }

  if (sponsorAssignment === "root") {
    assignmentMessage =
      "Votre parrain structurel est la racine Point Focal.";
  }

  // Pendant LEADER_LAUNCH, conserver l'OTP historique.
  // Après le prélancement (NORMAL_OPERATION), l'adresse est confirmée à l'inscription.
  if (!skipOtpConfirmation) {
    const otp = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await authRepository.saveEmailOtp(
      user.id,
      hashOtp(otp, process.env.JWT_SECRET),
      otpExpiresAt
    );

    let otpEmailSent = true;
    try {
      await sendEmail({
        to: user.email,
        subject: "Code de confirmation Point Focal",
        html: `
          <h2>Bienvenue sur Point Focal</h2>
          <p>Votre code de confirmation est :</p>
          <h1 style="letter-spacing:4px;">${otp}</h1>
          <p>Ce code expire dans 15 minutes.</p>
          <p>Retournez sur Point Focal et saisissez-le pour confirmer votre adresse.</p>
        `
      });
    } catch (error) {
      otpEmailSent = false;
      console.error("[auth] Brevo did not accept the confirmation email:", error.code || error.message);
    }

    try {
      await notificationsService.notifyRegistration(user.id);
    } catch (error) {
      console.error("[notifications] Notification d'inscription non bloquante :", error.message);
    }

    return {
      user,
      sponsorAssignment,
      globalPlacementSponsorId: globalPlacementSponsor?.id || null,
      emailConfirmationRequired: true,
      otpEmailSent,
      message: otpEmailSent
        ? `Inscription réussie. ${assignmentMessage} Vérifiez votre e-mail pour confirmer votre adresse.`
        : `Compte créé. ${assignmentMessage} L’e-mail OTP n’a pas pu être transmis. Utilisez « Renvoyer le code OTP ».`
    };
  }

  // En NORMAL_OPERATION, aucun OTP n'est généré ni envoyé.
  // Le compte reste pending et sans lien personnel : aucun accès au tableau de bord.
  try {
    await notificationsService.notifyRegistration(user.id);
  } catch (error) {
    console.error("[notifications] Notification d'inscription non bloquante :", error.message);
  }

  return {
    user,
    sponsorAssignment,
    globalPlacementSponsorId: globalPlacementSponsor?.id || null,
    emailConfirmationRequired: false,
    message: `Compte créé sans confirmation OTP. ${assignmentMessage} Le placement global est effectué séparément par le FIFO. Connectez-vous pour poursuivre l'activation. Le tableau de bord sera accessible après attribution de votre lien personnel Point Focal.`
  };
}
async function createPrelaunchInvite(userId) {
  const user = await authRepository.findUserById(userId);

  if (!user || user.is_root !== true) {
    const error = new Error("Seul le compte racine peut créer une invitation.");
    error.status = 403;
    throw error;
  }

  const runtimeState = await v106Runtime.getRuntimeState();

  if (!runtimeState || runtimeState.phase !== "LEADER_LAUNCH") {
    const error = new Error("Les invitations de prélancement ne sont pas actives.");
    error.status = 409;
    throw error;
  }

  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  await authRepository.createPrelaunchInvite(tokenHash, user.id);

  const frontendUrl = (
    process.env.FRONTEND_URL || "https://pointfocalapp.com"
  ).replace(/\/$/, "");

  return {
    invitationUrl: `${frontendUrl}/register.html?invite=${encodeURIComponent(token)}`,
    message: "Lien d'invitation créé. Il ne pourra servir qu'une seule fois."
  };
}

async function createPrelaunchInviteForAdmin() {
  const rootUser = await authRepository.findRootUser();

  if (!rootUser || rootUser.is_root !== true) {
    const error = new Error("Compte racine introuvable.");
    error.status = 503;
    throw error;
  }

  return createPrelaunchInvite(rootUser.id);
}

async function login(payload) {
  const totalStart = Date.now();

  const normalizedEmail =
    String(payload.email || "")
      .trim()
      .toLowerCase();

  const password = payload.password;

  if (!normalizedEmail || !password) {
    throw new Error(
      "Email et mot de passe obligatoires."
    );
  }

  const dbStart = Date.now();

  const user =
    await authRepository.findUserByEmail(
      normalizedEmail
    );

  console.log(
    `[login-timing] findUserByEmail=${Date.now() - dbStart}ms`
  );

  if (!user) {
    console.log(
      `[login-timing] total=${Date.now() - totalStart}ms`
    );

    throw new Error(
      "Identifiants invalides."
    );
  }

  const bcryptStart = Date.now();

  const validPassword =
    await bcrypt.compare(
      password,
      user.password_hash
    );

  console.log(
    `[login-timing] bcrypt.compare=${Date.now() - bcryptStart}ms`
  );

  if (!validPassword) {
    console.log(
      `[login-timing] total=${Date.now() - totalStart}ms`
    );

    throw new Error(
      "Identifiants invalides."
    );
  }

  if (!user.email_confirmed) {
    console.log(
      `[login-timing] total=${Date.now() - totalStart}ms`
    );

    throw new Error(
      "Veuillez confirmer votre email avec le code OTP avant de vous connecter."
    );
  }

  const tokenStart = Date.now();

  const token = signToken({
    id: user.id,
    email: user.email,
    campaignId: user.campaign_id,
    isRoot: user.is_root,
    isLeader: user.is_leader,
    tokenVersion: Number(user.token_version || 0)
  });

  console.log(
    `[login-timing] signToken=${Date.now() - tokenStart}ms`
  );

  console.log(
    `[login-timing] total=${Date.now() - totalStart}ms`
  );

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      whatsapp: user.whatsapp,
      language: user.language,
      status: user.status,
      campaignId:
        user.campaign_id,

      invitationCode: user.invitation_code,
isRoot:
        user.is_root,

      isLeader:
        user.is_leader,

      isPrelaunchLeader:
        user.is_prelaunch_leader,

      linkActive:
        user.link_active,

      victoryPersonalLink:
        user.victory_personal_link,

      victoryExpired:
        user.victory_expired
    }
  };
}

async function resendOtp(payload) {
  const normalizedEmail = String(payload?.email || "").trim().toLowerCase();

  if (!normalizedEmail) {
    throw new Error("Adresse e-mail obligatoire.");
  }

  const user = await authRepository.findUserByEmail(normalizedEmail);

  if (!user) {
    return { message: "Si un compte doit être confirmé, un nouveau code sera envoyé à l’adresse associée." };
  }

  if (user.email_confirmed) {
    return { message: "Si un compte doit être confirmé, un nouveau code sera envoyé à l’adresse associée." };
  }

  const otp = generateOtp();
  const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await authRepository.saveEmailOtp(user.id, hashOtp(otp, process.env.JWT_SECRET), otpExpiresAt);

  try {
    await sendEmail({
      to: user.email,
      subject: "Nouveau code de confirmation Point Focal",
    html: "<h2>Confirmation Point Focal</h2>" +
      "<p>Votre nouveau code de confirmation est :</p>" +
      "<h1>" + otp + "</h1>" +
      "<p>Ce code expire dans 15 minutes.</p>"
    });
  } catch (error) {
    console.error("[auth] OTP resend failed:", error.code || error.message);
  }

  return { message: "Si un compte doit être confirmé, un nouveau code sera envoyé à l’adresse associée." };
}

async function confirmOtp(payload) {
  const normalizedEmail =
    String(payload.email || "")
      .trim()
      .toLowerCase();

  const otp =
    String(payload.otp || "").trim();

  if (!normalizedEmail || !otp) {
    throw new Error(
      "Email et code OTP obligatoires."
    );
  }

  /*
    La transaction métier doit être totalement terminée
    avant l'envoi des notifications.

    Une panne du système de notifications ne doit jamais
    annuler une confirmation OTP ou une transition V10.6.
  */
  const result = await db.withTransaction(async (client) => {
    const user =
      await authRepository.confirmEmailByOtp(
        normalizedEmail,
        [hashOtp(otp, process.env.JWT_SECRET), otp],
        { client }
      );

    if (!user) {
      throw new Error(
        "Code OTP invalide ou expiré."
      );
    }

    /*
      S2 :
      Un slot de lancement appartient uniquement à un leader
      ayant terminé son enregistrement Point Focal.

      confirmEmailByOtp() vient de confirmer/activer le compte
      et de le promouvoir atomiquement en préleader lorsque
      les conditions LEADER_LAUNCH sont remplies.
    */
    if (
      user.is_leader === true &&
      user.is_prelaunch_leader === true
    ) {
      const runtimeState =
        await v106Runtime.getRuntimeState({ client });

      if (
        runtimeState?.phase === "LEADER_LAUNCH" &&
        runtimeState?.root_user_id
      ) {
        const globalSponsorship =
          await v106Runtime.assignGlobalSponsor(
            runtimeState.root_user_id,
            user.id,
            { client }
          );

        if (!globalSponsorship) {
          throw new Error(
            "Impossible d'attribuer le slot structurel du leader."
          );
        }
      }
    }

    const transition =
      await v106Runtime.transitionPhaseToNormalOperation({
        client
      });

    if (transition.transitioned) {
      console.log(
        `[v106] Transition automatique vers NORMAL_OPERATION : ${transition.leader_count}/${transition.leader_threshold} leaders.`
      );
    }

    const activation =
      await authRepository
        .activatePrelaunchLeadersIfLimitReached({
          client
        });

    if (activation.activated) {
      console.log(
        `[prelaunch] ${activation.activatedCount} leaders activés après atteinte du seuil de 50.`
      );
    }

    return {
      ...user,
      v106Phase: transition.phase,
      v106LeaderCount: transition.leader_count,
      v106LeaderThreshold: transition.leader_threshold,
      v106Transitioned: transition.transitioned
    };
  });

  /*
    POST-COMMIT :
    notification informative uniquement.

    Si elle échoue, le résultat métier reste valide.
  */
  if (
    result.is_leader === true &&
    result.is_prelaunch_leader === true
  ) {
    try {
      const notification =
        await notificationsService.notifyLeaderRegistration(
          result.id,
          result.v106LeaderCount
        );

      if (notification) {
        console.log(
          `[notifications] Leader ${result.v106LeaderCount}/${result.v106LeaderThreshold} notifié.`
        );
      } else {
        console.error(
          `[notifications] Échec non bloquant de la notification du leader ${result.v106LeaderCount}/${result.v106LeaderThreshold}.`
        );
      }
    } catch (error) {
      console.error(
        "[notifications] Notification leader non bloquante :",
        error.message
      );
    }
  }

  return result;
}

async function me(userId) {
  if (!userId) {
    throw new Error(
      "Utilisateur non authentifié."
    );
  }

  const user =
    await authRepository.findUserById(
      userId
    );

  if (!user) {
    throw new Error(
      "Utilisateur introuvable."
    );
  }

  const sponsor = user.sponsor_id
    ? await authRepository.findUserById(user.sponsor_id)
    : null;

  return {
    id: user.id,
    email: user.email,
    whatsapp: user.whatsapp,
    countryCode: user.country_code || null,
    sponsorWhatsapp: getSponsorWhatsappContact(sponsor),
    whatsappVisibleToDirectReferrals:
      user.whatsapp_visible_to_direct_referrals === true,
    language: user.language,
    status: user.status,
    campaignId: user.campaign_id,
    sponsorId: user.sponsor_id,
    invitationCode: user.invitation_code,
    isRoot: user.is_root,
    isLeader: user.is_leader,
    isPrelaunchLeader: user.is_prelaunch_leader,
    linkActive: user.link_active,
    emailConfirmed: user.email_confirmed,
    victoryPersonalLink: user.victory_personal_link,
    victoryExpired: user.victory_expired
  };
}

async function updateWhatsappVisibility(userId, visible) {
  if (!userId) {
    throw new Error("Utilisateur non authentifié.");
  }
  if (typeof visible !== "boolean") {
    throw new Error("La préférence de partage WhatsApp doit être booléenne.");
  }

  const updated =
    await authRepository.updateWhatsappVisibility(userId, visible);

  if (!updated) {
    throw new Error("Utilisateur introuvable.");
  }

  return {
    whatsappVisibleToDirectReferrals:
      updated.whatsapp_visible_to_direct_referrals === true
  };
}
async function forgotPassword(email) {
  const normalizedEmail = String(email || "")
    .trim()
    .toLowerCase();

  if (!normalizedEmail) {
    throw new Error("Adresse email obligatoire.");
  }

  const user = await authRepository.findUserByEmail(
    normalizedEmail
  );

  if (!user) {
    return {
      message:
        "Si cette adresse existe, un email de réinitialisation sera envoyé."
    };
  }

  const resetToken = crypto
    .randomBytes(32)
    .toString("hex");

  const resetTokenHash = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");

  const resetTokenExpiresAt = new Date(
    Date.now() + 30 * 60 * 1000
  );

  await authRepository.savePasswordResetToken(
    user.id,
    resetTokenHash,
    resetTokenExpiresAt
  );

  const frontendUrl =
    process.env.FRONTEND_URL ||
    "https://pointfocalapp.com";

 
const resetLink =
  `${frontendUrl}/reset-password.html?token=${encodeURIComponent(resetToken)}`;
  try {
    await sendEmail({
      to: user.email,
      subject: "Réinitialisation du mot de passe Point Focal",
      html: `
        <h2>Réinitialisation du mot de passe</h2>

        <p>
          Une demande de réinitialisation a été effectuée
          pour votre compte Point Focal.
        </p>

        <p>
          Cliquez sur le bouton ci-dessous pour choisir
          un nouveau mot de passe :
        </p>

        <p style="margin:25px 0;">
          <a
            href="${resetLink}"
            style="
              display:inline-block;
              background:#F0B90B;
              color:#0B0E11;
              padding:12px 20px;
              text-decoration:none;
              font-weight:bold;
              border-radius:6px;
            "
          >
            Réinitialiser mon mot de passe
          </a>
        </p>

        <p>
          Ce lien expire dans 30 minutes.
        </p>
      `
    });
  } catch (error) {
    console.error("[auth] password reset email failed:", error.code || error.message);
  }

  return {
    message:
      "Si cette adresse existe, un email de réinitialisation sera envoyé."
  };
}

async function resetPassword(payload) {
  const token = String(payload.token || "").trim();
  const password = String(payload.password || "");

  if (!token || !password) {
    throw new Error(
      "Token et nouveau mot de passe obligatoires."
    );
  }

  if (!isValidPassword(password, 12) || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error(
      "Le mot de passe doit contenir au moins 12 caractères et au maximum 72 octets UTF-8."
    );
  }

  const resetTokenHash = crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");

  const user =
    await authRepository.findUserByPasswordResetToken(
      resetTokenHash
    );

  if (!user) {
    throw new Error(
      "Lien de réinitialisation invalide ou expiré."
    );
  }

  const passwordHash = await bcrypt.hash(
    password,
    10
  );

  const updatedUser =
    await authRepository.updatePasswordAndClearResetToken(
      user.id,
      passwordHash
    );

  if (!updatedUser) {
    throw new Error(
      "Impossible de modifier le mot de passe."
    );
  }

  return {
    message:
      "Mot de passe réinitialisé avec succès."
  };
}

async function getPublicRuntimeState() {
  const runtimeState =
    await v106Runtime.getRuntimeState();

  if (!runtimeState) {
    throw new Error(
      "V106_RUNTIME_STATE_NOT_CONFIGURED"
    );
  }

  return {
    phase: runtimeState.phase,
    leaderCount:
      Number(runtimeState.leader_count || 0),
    leaderThreshold:
      Number(runtimeState.leader_threshold || 50)
  };
}

module.exports = {
  register,
  createPrelaunchInvite,
  createPrelaunchInviteForAdmin,
  login,
  confirmOtp,
  resendOtp,
  forgotPassword,
  resetPassword,
  me,
  updateWhatsappVisibility,
  getPublicRuntimeState
};
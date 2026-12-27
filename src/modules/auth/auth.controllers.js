const authService = require("./auth.service");
const response = require("../../core/response");

async function register(req, res) {
  try {
    const result = await authService.register(req.body);
    return response.success(res, result, result.message, result.otpEmailSent === false ? 202 : 201);
  } catch (err) {
    console.error("========== REGISTER ERROR ==========");
    console.error(err);
    return response.error(res, err.message || String(err), 400);
  }
}

async function createPrelaunchInvite(req, res) {
  try {
    const result = await authService.createPrelaunchInvite(req.user.id);
    return response.success(res, result, result.message, 201);
  } catch (err) {
    console.error("========== PRELAUNCH INVITE ERROR ==========");
    console.error(err);
    return response.error(
      res,
      err.message || String(err),
      err.status || 400
    );
  }
}

async function login(req, res) {
  try {
    const result = await authService.login(req.body);
    return response.success(res, result, "Connexion réussie", 200);
  } catch (err) {
    console.error("========== LOGIN ERROR ==========");
    console.error(err);
    return response.error(res, err.message || String(err), 401);
  }
}

async function resendOtp(req, res) {
  try {
    const result = await authService.resendOtp(req.body);
    return response.success(res, result, result.message, 200);
  } catch (err) {
    console.error("========== RESEND OTP ERROR ==========");
    console.error(err);
    return response.error(res, err.message || String(err), err.status || 400);
  }
}

async function confirmOtp(req, res) {
  try {
    const result = await authService.confirmOtp(req.body);
    return response.success(res, result, "Email confirmé avec succès", 200);
  } catch (err) {
    console.error("========== CONFIRM OTP ERROR ==========");
    console.error(err);
    return response.error(res, err.message || String(err), 400);
  }
}

async function updateWhatsappVisibility(req, res) {
  try {
    const visible = req.body?.whatsappVisibleToDirectReferrals;
    if (typeof visible !== "boolean") {
      return response.error(
        res,
        "La préférence de partage WhatsApp doit être booléenne.",
        400
      );
    }

    const result = await authService.updateWhatsappVisibility(
      req.user.id,
      visible
    );
    return response.success(
      res,
      result,
      "Préférence de partage mise à jour.",
      200
    );
  } catch (err) {
    console.error("[Auth] WhatsApp visibility update failed:", err);
    return response.error(
      res,
      "Impossible d’enregistrer votre préférence. Réessayez.",
      500
    );
  }
}

async function me(req, res) {
  try {
    const result = await authService.me(req.user.id, {
      includeRegisteredUserCount: req.query.includeRegisteredUserCount === "1"
    });
    return response.success(res, result, "Utilisateur connecté", 200);
  } catch (err) {
    console.error("========== ME ERROR ==========");
    console.error(err);
    return response.error(res, err.message || String(err), 401);
  }
}

async function platformIdentity(req, res) {
  const user = req.user;
  if (!user || !user.id) {
    return response.error(res, "Utilisateur non authentifié.", 401);
  }

  const invitationCode = String(user.invitation_code || "").trim().toUpperCase();
  const communityLink =
    user.link_active === true && /^[A-Z]{4}[0-9]{4}$/.test(invitationCode)
      ? `https://pointfocalapp.com/register.html?ref=${encodeURIComponent(invitationCode)}`
      : null;

  return response.success(
    res,
    {
      id: user.id,
      sponsorId: user.sponsor_id || null,
      status: String(user.status || "").toLowerCase() || null,
      emailConfirmed: user.email_confirmed === true,
      communityLink
    },
    "Identité de plateforme vérifiée",
    200
  );
}
async function forgotPassword(req, res) {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();

    if (!email) {
      return response.error(
        res,
        "Adresse e-mail obligatoire",
        400
      );
    }

    const result = await authService.forgotPassword(email);

    return response.success(
      res,
      result,
      "Email de réinitialisation envoyé",
      200
    );
  } catch (err) {
    console.error("========== FORGOT PASSWORD ERROR ==========");
    console.error(err);

    return response.error(
      res,
      err.message || String(err),
      400
    );
  }
}
async function resetPassword(req, res) {
  try {
    const result = await authService.resetPassword(req.body);

    return response.success(
      res,
      result,
      "Mot de passe réinitialisé",
      200
    );
  } catch (err) {
    console.error("========== RESET PASSWORD ERROR ==========");
    console.error(err);

    return response.error(
      res,
      err.message || String(err),
      400
    );
  }
}
async function runtimeState(req, res) {
  try {
    const result =
      await authService.getPublicRuntimeState();

    return response.success(
      res,
      result,
      "État runtime Point Focal",
      200
    );
  } catch (err) {
    console.error(
      "========== RUNTIME STATE ERROR =========="
    );
    console.error(err);

    return response.error(
      res,
      err.message || String(err),
      500
    );
  }
}

module.exports = {
  register,
  createPrelaunchInvite,
  login,
  confirmOtp,
  resendOtp,
  forgotPassword,
  resetPassword,
  me,
  platformIdentity,
  updateWhatsappVisibility,
  runtimeState
};

function emailConfigError(message, code, status = 503) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

async function sendEmail({ to, subject, html }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.SMTP_FROM;
  if (!apiKey) throw emailConfigError("Le service d’e-mail n’est pas configuré (BREVO_API_KEY).", "EMAIL_PROVIDER_NOT_CONFIGURED");
  if (!senderEmail) throw emailConfigError("L’adresse expéditrice n’est pas configurée (SMTP_FROM).", "EMAIL_SENDER_NOT_CONFIGURED");

  let response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { accept: "application/json", "api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { email: senderEmail, name: "Point Focal" },
        to: [{ email: to }],
        subject,
        htmlContent: html
      })
    });
  } catch (error) {
    console.error("[email] Brevo request failed:", error.message);
    throw emailConfigError("Le service d’e-mail est momentanément indisponible.", "EMAIL_PROVIDER_UNREACHABLE", 502);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("[email] Brevo rejected a message:", {
      status: response.status,
      code: data.code || null,
      message: data.message || null
    });
    throw emailConfigError(data.message || "Brevo a refusé l’envoi de l’e-mail.", "EMAIL_PROVIDER_REJECTED", 502);
  }

  // A successful API response means accepted by Brevo, not guaranteed inbox delivery.
  console.info("[email] Brevo accepted a message.", data.messageId ? { messageId: data.messageId } : {});
  return { messageId: data.messageId || null, accepted: true };
}

module.exports = { sendEmail };

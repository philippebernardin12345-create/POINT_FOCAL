async function confirmMatrixLinkHandoff(userId, businessSlug) {
  const matrixSlug = String(process.env.MATRIX_ENTRY_BUSINESS_SLUG || "").trim().toLowerCase();
  if (!matrixSlug || businessSlug !== matrixSlug) return;

  const baseUrl = String(process.env.MATRIX_PLATFORM_LINK_API_URL || "").trim();
  const secret = String(process.env.POINT_FOCAL_LINK_HANDOFF_SECRET || "").trim();
  if (!baseUrl || secret.length < 32) {
    throw new Error("La liaison du business Matrix doit être configurée avant l’activation.");
  }

  const endpoint = new URL(baseUrl.replace(/\/$/, "") + "/prepare-app-link");
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
    throw new Error("L’URL de liaison Matrix est invalide.");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ pointFocalUserId: userId })
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true || result.ordinaryMatrixLinkRevoked !== true) {
    throw new Error("Matrix doit confirmer la désactivation du lien ordinaire avant l’activation.");
  }
}

module.exports = { confirmMatrixLinkHandoff };

const db = require("../../config/db");

async function listProvisionSettings(req, res) {
  try {
    const result = await db.query(
      `
      SELECT
        b.slug,
        b.nom,
        b.montant_provision,
        b.actif,
        n.nom AS reseau,
        o.generates_link
      FROM pf_businesses b
      JOIN pf_networks n ON n.id = b.network_id
      LEFT JOIN opportunities o ON o.slug = b.slug
      ORDER BY b.id
      `
    );

    return res.status(200).json({
      success: true,
      settings: result.rows
    });
  } catch (error) {
    console.error("[Admin Provision] Liste impossible:", error);

    return res.status(500).json({
      success: false,
      message: "Impossible de charger les réglages de provision."
    });
  }
}

async function updateProvisionSettings(req, res) {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();

    if (!/^[a-z0-9-]+$/.test(slug)) {
      return res.status(400).json({
        success: false,
        message: "Business invalide."
      });
    }

    const montant = Number(req.body?.montant);

    if (!Number.isFinite(montant) || montant <= 0 || montant > 100000) {
      return res.status(400).json({
        success: false,
        message: "Montant invalide."
      });
    }

    const actif =
      typeof req.body?.actif === "boolean" ? req.body.actif : null;

    let result = await db.query(
      `
      UPDATE pf_businesses
      SET
        montant_provision = $2,
        actif = COALESCE($3, actif)
      WHERE slug = $1
      RETURNING slug, nom, montant_provision, actif
      `,
      [slug, montant, actif]
    );

    if (!result.rows[0]) {
      const nom = String(req.body?.nom || "").trim().slice(0, 120);

      if (!nom) {
        return res.status(404).json({
          success: false,
          message: "Business introuvable."
        });
      }

      result = await db.query(
        `
        INSERT INTO pf_businesses
          (nom, montant_provision, network_id, genere_lien_pf, actif, slug)
        VALUES (
          $2,
          $3,
          (SELECT id FROM pf_networks ORDER BY id LIMIT 1),
          COALESCE(
            (SELECT generates_link FROM opportunities WHERE slug = $1 LIMIT 1),
            false
          ),
          COALESCE($4, true),
          $1
        )
        RETURNING slug, nom, montant_provision, actif
        `,
        [slug, nom, montant, actif]
      );
    }

    return res.status(200).json({
      success: true,
      setting: result.rows[0]
    });
  } catch (error) {
    console.error("[Admin Provision] Modification impossible:", error);

    return res.status(500).json({
      success: false,
      message: "Impossible de modifier les réglages de provision."
    });
  }
}

module.exports = {
  listProvisionSettings,
  updateProvisionSettings
};
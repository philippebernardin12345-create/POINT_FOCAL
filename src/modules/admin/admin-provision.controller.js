const db = require("../../config/db");
const { compileBusinessLinkFormat } = require("../payments/business-link-format");

const TYPES = ["adresse_hash", "smart_contract", "dapp"];
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const TOPIC_RE = /^0x[a-fA-F0-9]{64}$/;

const COLUMNS = `
  slug, nom, montant_provision, actif, type_verification,
  adresse_contrat, evenement_attendu, confirmations_min,
  adresse_fixe_optionnelle, format_lien
`;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function has(body, key) {
  return Boolean(body) && Object.prototype.hasOwnProperty.call(body, key);
}

function cleanText(value) {
  return String(value ?? "").trim();
}

function parseFields(body) {
  const fields = {};

  if (has(body, "nom")) {
    const name = cleanText(body.nom);
    if (!name || name.length > 120) {
      throw badRequest("Le nom du business doit contenir entre 1 et 120 caractères.");
    }
    fields.nom = name;
  }

  if (has(body, "montant")) {
    const montant = Number(body.montant);
    if (!Number.isFinite(montant) || montant <= 0 || montant > 100000) {
      throw badRequest("Montant invalide.");
    }
    fields.montant_provision = montant;
  }

  if (typeof body?.actif === "boolean") {
    fields.actif = body.actif;
  }

  if (has(body, "type_verification")) {
    const type = cleanText(body.type_verification);
    if (!TYPES.includes(type)) {
      throw badRequest("Type de vérification invalide.");
    }
    fields.type_verification = type;
  }

  if (has(body, "adresse_contrat")) {
    const value = cleanText(body.adresse_contrat);
    if (value && !ADDRESS_RE.test(value)) {
      throw badRequest("Adresse du contrat invalide (0x + 40 caractères).");
    }
    fields.adresse_contrat = value ? value.toLowerCase() : null;
  }

  if (has(body, "adresse_fixe_optionnelle")) {
    const value = cleanText(body.adresse_fixe_optionnelle);
    if (value && !ADDRESS_RE.test(value)) {
      throw badRequest("Adresse de réception invalide (0x + 40 caractères).");
    }
    fields.adresse_fixe_optionnelle = value ? value.toLowerCase() : null;
  }

  if (has(body, "evenement_attendu")) {
    const value = cleanText(body.evenement_attendu);
    if (value && !TOPIC_RE.test(value)) {
      throw badRequest("Événement attendu invalide (0x + 64 caractères).");
    }
    fields.evenement_attendu = value ? value.toLowerCase() : null;
  }

  if (has(body, "confirmations_min")) {
    const raw = cleanText(body.confirmations_min);
    if (raw === "") {
      fields.confirmations_min = null;
    } else {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 200) {
        throw badRequest("Confirmations invalides (entier de 1 à 200).");
      }
      fields.confirmations_min = n;
    }
  }

  if (has(body, "format_lien")) {
    const value = cleanText(body.format_lien);
    if (value) {
      try {
        compileBusinessLinkFormat(value);
      } catch (error) {
        throw badRequest(error.message);
      }
    }
    fields.format_lien = value || null;
  }

  return fields;
}

function checkConsistency(business) {
  if (!business.actif) return;

  if (
    business.type_verification === "smart_contract" &&
    (!business.adresse_contrat || !business.evenement_attendu)
  ) {
    throw badRequest(
      "Smart contract : l'adresse du contrat et l'événement attendu sont obligatoires."
    );
  }

  if (
    business.type_verification === "dapp" &&
    !business.adresse_fixe_optionnelle
  ) {
    throw badRequest("Dapp : l'adresse de réception est obligatoire.");
  }
}

async function listProvisionSettings(req, res) {
  try {
    const result = await db.query(
      `
      SELECT
        b.slug,
        b.nom,
        b.montant_provision,
        b.actif,
        b.type_verification,
        b.adresse_contrat,
        b.evenement_attendu,
        b.confirmations_min,
        b.adresse_fixe_optionnelle,
        b.format_lien,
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

    const fields = parseFields(req.body);

    const existing = (
      await db.query(
        `SELECT ${COLUMNS} FROM pf_businesses WHERE slug = $1 LIMIT 1`,
        [slug]
      )
    ).rows[0];

    let saved;

    if (existing) {
      checkConsistency({ ...existing, ...fields });

      const columns = Object.keys(fields);

      if (columns.length === 0) {
        return res.status(200).json({ success: true, setting: existing });
      }

      const sets = columns.map((col, i) => `${col} = $${i + 2}`);
      const values = columns.map((col) => fields[col]);

      saved = (
        await db.query(
          `UPDATE pf_businesses SET ${sets.join(", ")}
           WHERE slug = $1 RETURNING ${COLUMNS}`,
          [slug, ...values]
        )
      ).rows[0];
    } else {
      const nom = cleanText(req.body?.nom).slice(0, 120);

      if (!nom) {
        return res.status(404).json({
          success: false,
          message: "Business introuvable."
        });
      }

      if (fields.montant_provision === undefined) {
        throw badRequest("Le montant de provision est obligatoire.");
      }

      if (fields.actif === undefined) fields.actif = true;

      checkConsistency({
        type_verification: "adresse_hash",
        ...fields
      });

      const columns = ["slug", "network_id", "genere_lien_pf"];
      const expressions = [
        "$1",
        "(SELECT id FROM pf_networks ORDER BY id LIMIT 1)",
        "COALESCE((SELECT generates_link FROM opportunities WHERE slug = $1 LIMIT 1), false)"
      ];
      const values = [slug];

      for (const col of Object.keys(fields)) {
        values.push(fields[col]);
        columns.push(col);
        expressions.push(`$${values.length}`);
      }

      saved = (
        await db.query(
          `INSERT INTO pf_businesses (${columns.join(", ")})
           VALUES (${expressions.join(", ")})
           RETURNING ${COLUMNS}`,
          values
        )
      ).rows[0];
    }

    return res.status(200).json({
      success: true,
      setting: saved
    });
  } catch (error) {
    if (error.status === 400) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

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
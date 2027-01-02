const db = require("../../config/db");

async function getWallet(req, res) {
  try {
    const result = await db.query(
      "SELECT wallet_address FROM users WHERE id = $1",
      [req.user.id]
    );
    return res.status(200).json({
      success: true,
      wallet: result.rows[0]?.wallet_address || null
    });
  } catch (err) {
    console.error("getWallet:", err);
    return res.status(500).json({
      success: false,
      message: "Impossible de charger le wallet."
    });
  }
}

async function saveWallet(req, res) {
  try {
    const wallet = String(req.body?.wallet || "").trim().toLowerCase();

    if (!/^0x[a-f0-9]{40}$/.test(wallet)) {
      return res.status(400).json({ success: false, message: "Adresse invalide." });
    }

    const result = await db.query(
      `UPDATE users
       SET wallet_address = $2, wallet_declared_at = NOW()
       WHERE id = $1
         AND wallet_address IS NULL
         AND NOT EXISTS (SELECT 1 FROM users WHERE wallet_address = $2)
       RETURNING id`,
      [req.user.id, wallet]
    );

    if (!result.rows[0]) {
      return res.status(409).json({
        success: false,
        message: "Wallet déjà utilisé, ou un wallet est déjà enregistré sur ce compte."
      });
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("saveWallet:", err);
    return res.status(500).json({
      success: false,
      message: "Impossible d’enregistrer le wallet."
    });
  }
}

module.exports = { getWallet, saveWallet };
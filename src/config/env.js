require("dotenv").config();

const jwtSecret = String(process.env.JWT_SECRET || "").trim();
if (
  !jwtSecret ||
  jwtSecret === "CHANGE_ME_SECRET" ||
  jwtSecret === "CHANGE_ME_SECRET_KEY_AT_LEAST_32_CHARACTERS"
) {
  throw new Error(
    "JWT_SECRET doit être défini dans l'environnement avec une vraie valeur secrète."
  );
}

module.exports = {
  port: process.env.PORT || 5000,

  databaseUrl: process.env.DATABASE_URL,

  jwtSecret,

  jwtExpiresIn:
    process.env.JWT_EXPIRES_IN || "7d",

  bscRpcUrl:
    process.env.BSC_RPC_URL,

  usdtBep20Contract:
    process.env.USDT_BEP20_CONTRACT
};

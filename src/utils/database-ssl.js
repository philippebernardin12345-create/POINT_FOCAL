function buildDatabaseSslOptions(env = process.env) {
  const allowUnverifiedTestDatabaseTls =
    env.CI_ALLOW_UNVERIFIED_TEST_DB_TLS === "true" &&
    env.NODE_ENV !== "production" &&
    Boolean(env.TEST_DATABASE_URL);

  const sslOptions = {
    rejectUnauthorized: !allowUnverifiedTestDatabaseTls
  };

  const ca = String(env.DATABASE_SSL_CA || "")
    .trim()
    .replace(/\\n/g, "\n");

  if (ca) {
    sslOptions.ca = ca;
  }

  return sslOptions;
}

module.exports = { buildDatabaseSslOptions };

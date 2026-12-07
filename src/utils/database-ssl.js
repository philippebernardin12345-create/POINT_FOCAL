const DATABASE_SSL_URL_PARAMETERS = [
  "ssl",
  "sslmode",
  "sslrootcert",
  "sslcert",
  "sslkey",
  "uselibpqcompat"
];

function stripDatabaseSslUrlParameters(connectionString) {
  if (!connectionString) {
    return connectionString;
  }

  const databaseUrl = new URL(connectionString);

  for (const parameter of DATABASE_SSL_URL_PARAMETERS) {
    databaseUrl.searchParams.delete(parameter);
  }

  return databaseUrl.toString();
}

function buildDatabaseSslOptions(env = process.env) {
  const testDatabaseUrl = String(env.TEST_DATABASE_URL || "").trim();
  if (testDatabaseUrl) {
    const hostname = new URL(testDatabaseUrl).hostname;
    if (["localhost", "127.0.0.1", "postgres"].includes(hostname)) {
      return false;
    }
  }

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

module.exports = {
  buildDatabaseSslOptions,
  stripDatabaseSslUrlParameters
};

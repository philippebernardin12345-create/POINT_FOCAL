const CODE_MARKER = "{code}";
const PROBE = "pfReferralCodeMarker";

function readHttpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("Le lien doit être une URL HTTPS sans identifiants ni fragment.");
  }
  return url;
}

function compileBusinessLinkFormat(format) {
  const template = String(format || "").trim();
  const [prefix, suffix, ...extra] = template.split(CODE_MARKER);
  if (suffix === undefined || extra.length || template.includes(PROBE)) {
    throw new Error("Le format doit contenir une seule fois {code}.");
  }
  const example = readHttpsUrl(prefix + PROBE + suffix);
  if (!example.pathname.includes(PROBE) && !example.search.includes(PROBE)) {
    throw new Error("Le code doit se trouver dans le chemin ou les paramètres du lien.");
  }

  return example.href.split(PROBE);
}

function parseBusinessReferralLink(format, value) {
  const [prefix, suffix] = compileBusinessLinkFormat(format);
  const actual = readHttpsUrl(String(value || "").trim()).href;
  if (!actual.startsWith(prefix) || !actual.endsWith(suffix)) {
    throw new Error("Le lien ne correspond pas au format configuré pour ce business.");
  }
  const code = actual.slice(prefix.length, actual.length - suffix.length);
  if (!/^[a-zA-Z0-9._-]+$/.test(code) || code === "." || code === "..") {
    throw new Error("Le code de parrainage est invalide.");
  }
  return { code, url: actual };
}

module.exports = { compileBusinessLinkFormat, parseBusinessReferralLink };

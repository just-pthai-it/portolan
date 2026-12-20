// hooks/lib/secret-paths.mjs
// Pure policy: is this path a protected secret file? (decision D3)
// Matching is lexical, on the (already normalized) path text: a renamed or symlinked
// secret file is not detected. *.pem also matches public certificates, by design.
// Separators follow the flavor: win32 splits on "\" and "/", posix only on "/".
import { hostFlavor, pathSegments } from "./platform.mjs";

const ENV_TEMPLATES = new Set([".env.example", ".env.sample", ".env.template", ".env.dist"]);
const SSH_KEYS = new Set(["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"]);
const KEY_EXTENSIONS = [".pem", ".key", ".p12", ".pfx"];
const CREDENTIAL_FILES = new Set([".netrc", ".npmrc", ".pypirc", "credentials.json"]);

export function isProtectedPath(path, flavor = hostFlavor()) {
  if (typeof path !== "string" || path === "") return false;
  const parts = pathSegments(path.toLowerCase(), flavor);
  const base = parts.at(-1);
  if (!base) return false;

  if (base === ".env") return true;
  if (base.startsWith(".env.")) return !ENV_TEMPLATES.has(base);
  if (base.endsWith(".env") && base.length > ".env".length) return true;
  if (SSH_KEYS.has(base)) return true;
  if (KEY_EXTENSIONS.some((ext) => base.endsWith(ext))) return true;
  if (CREDENTIAL_FILES.has(base)) return true;
  if (base === "credentials" && parts.at(-2) === ".aws") return true;
  return false;
}

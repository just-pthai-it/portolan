// hooks/lib/secret-paths.mjs
// Pure policy: is this path a protected secret file? (decision D3)
// Matching is lexical, on the (already normalized) path text: a renamed or symlinked
// secret file is not detected. *.pem also matches public certificates, by design.
// Separators follow the flavor: win32 splits on "\" and "/", posix only on "/".
// win32 only, on the last segment: a drive prefix ("C:id_rsa", drive-relative) is removed, then
// an NTFS alternate data stream suffix (".env::$DATA", ".env:stream") is removed. On posix a
// colon is an ordinary character and nothing is removed.
import { win32 } from "node:path";
import { hostFlavor, pathSegments } from "./platform.mjs";

const ENV_TEMPLATES = new Set([".env.example", ".env.sample", ".env.template", ".env.dist"]);
// SSH private keys, including suffixed names (id_rsa_work, id_ed25519_sk); never their .pub.
const SSH_KEY = /^id_(rsa|dsa|ecdsa|ed25519)(_[^.]*)?$/;
const KEY_EXTENSIONS = [".pem", ".key", ".p12", ".pfx"];
const CREDENTIAL_FILES = new Set([
  ".netrc", ".npmrc", ".pypirc", ".git-credentials", ".pgpass", "credentials.json",
]);

export function isProtectedPath(path, flavor = hostFlavor()) {
  if (typeof path !== "string" || path === "") return false;
  const parts = pathSegments(path.toLowerCase(), flavor);
  let base = parts.at(-1);
  if (base && flavor === win32) base = base.replace(/^[a-z]:/i, "").replace(/:.*$/, "");
  if (!base) return false;

  if (base === ".env") return true;
  if (base.startsWith(".env.")) return !ENV_TEMPLATES.has(base);
  if (base.endsWith(".env") && base.length > ".env".length) return true;
  if (SSH_KEY.test(base)) return true;
  if (KEY_EXTENSIONS.some((ext) => base.endsWith(ext))) return true;
  if (CREDENTIAL_FILES.has(base)) return true;
  if (base === "credentials" && parts.at(-2) === ".aws") return true;
  return false;
}

// Does a Grep glob name a protected file? Only the last segment is checked, as a bare file name
// (split on "/" and "\" for this check only, whatever the flavor). A last segment containing a
// wildcard character (* ? [ ] { }) is not analysed: "*.env" or "{.env,x}" is a documented gap.
// A parent-directory rule (.aws/credentials) does not apply to a bare name.
const GLOB_WILDCARD = /[*?[\]{}]/;

export function isProtectedGlob(glob, flavor = hostFlavor()) {
  if (typeof glob !== "string" || glob === "") return false;
  const last = glob.split(/[\\/]/).at(-1);
  if (last === "" || GLOB_WILDCARD.test(last)) return false;
  return isProtectedPath(last, flavor);
}

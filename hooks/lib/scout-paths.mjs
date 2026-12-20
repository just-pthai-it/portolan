// hooks/lib/scout-paths.mjs
// Pure, lexical heuristic: does a path or glob pattern name a heavy, generated or vendored directory?
// Limits (by design): a pattern starting with "!" is an exclusion and is skipped; globs are not
// parsed (a segment such as "{dist,src}" is not expanded); a search with no explicit path whose
// cwd is already inside a heavy directory is not detected.
// When CLAUDE_PROJECT_DIR is unset and the cwd itself is inside a heavy directory, reads below that
// cwd get no heads-up (the cwd becomes the project root).
// Project root: when `root` is given and the path is the root or lies under it, only the
// segments after the root are scanned, so a project that itself lives under a directory named
// "build" (or similar) is not flagged. The prefix match is case-insensitive on win32 (either
// separator) and exact on posix. Paths outside the root, relative paths and globs are scanned whole.
// Separators follow the flavor: win32 splits on "\" and "/", posix only on "/".
// Letter case follows the flavor too: segments match case-insensitively on win32 and exactly on
// posix (so "Build/" is not flagged there). The canonical name is returned.
import { win32 } from "node:path";
import { hostFlavor, pathSegments } from "./platform.mjs";

const HEAVY = [
  "node_modules", "dist", "build", "out", ".next", ".nuxt", "coverage", "target",
  "vendor", ".venv", "venv", "__pycache__", ".git", ".gradle", "Pods",
];
const EXACT = new Map(HEAVY.map((name) => [name, name]));
const FOLDED = new Map(HEAVY.map((name) => [name.toLowerCase(), name]));

export function heavyDirIn(path, root, flavor = hostFlavor()) {
  if (typeof path !== "string" || path === "" || path.startsWith("!")) return null;
  const isWin = flavor === win32;
  const names = isWin ? FOLDED : EXACT;
  for (const seg of pathSegments(afterRoot(path, root, flavor), flavor)) {
    const name = names.get(isWin ? seg.toLowerCase() : seg);
    if (name) return name;
  }
  return null;
}

// The part of `path` after `root` when `path` equals `root` or starts with root + separator;
// otherwise `path` unchanged.
function afterRoot(path, root, flavor) {
  if (typeof root !== "string" || root === "") return path;
  const isWin = flavor === win32;
  const prefix = root.replace(isWin ? /[\\/]+$/ : /\/+$/, "");
  const fold = isWin ? (s) => s.replace(/\//g, "\\").toLowerCase() : (s) => s;
  if (fold(path.slice(0, prefix.length)) !== fold(prefix)) return path;
  const rest = path.slice(prefix.length);
  if (rest === "") return "";
  return (isWin ? /^[\\/]/ : /^\//).test(rest) ? rest : path;
}

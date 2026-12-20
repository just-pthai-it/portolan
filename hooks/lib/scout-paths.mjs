// hooks/lib/scout-paths.mjs
// Pure, lexical heuristic: does a path or glob pattern name a heavy, generated or vendored directory?
// Limits (by design): a pattern starting with "!" is an exclusion and is skipped; globs are not
// parsed (a segment such as "{dist,src}" is not expanded); a search with no explicit path whose
// cwd is already inside a heavy directory is not detected.

const HEAVY = new Set([
  "node_modules", "dist", "build", "out", ".next", ".nuxt", "coverage", "target",
  "vendor", ".venv", "venv", "__pycache__", ".git", ".gradle", "pods",
]);

export function heavyDirIn(path) {
  if (typeof path !== "string" || path === "" || path.startsWith("!")) return null;
  for (const seg of path.toLowerCase().split(/[\\/]+/)) {
    if (HEAVY.has(seg)) return seg;
  }
  return null;
}

// hooks/lib/config.mjs
// Per-hook on/off (decision D4). User-level file only; project config is ignored.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { hostFlavor, isFullyQualified } from "./platform.mjs";

// CLAUDE_CONFIG_DIR is honored only when it is fully qualified for the host flavor
// (posix: starts with "/"; win32: drive letter + separator, or UNC). Anything else
// (unset, empty, relative, or a drive-less "/x" on Windows) falls back to <home>/.claude.
export function configPath(env = process.env, home = homedir(), flavor = hostFlavor()) {
  const override = env.CLAUDE_CONFIG_DIR;
  const dir = isFullyQualified(override, flavor) ? override : flavor.join(home, ".claude");
  return flavor.join(dir, "portolan.json");
}

export function isEnabled(name, { path = configPath() } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return true; // missing, unreadable or malformed: every hook stays on
  }
  const hooks = parsed && typeof parsed === "object" ? parsed.hooks : undefined;
  if (!hooks || typeof hooks !== "object" || Array.isArray(hooks)) return true;
  return hooks[name] !== false;
}

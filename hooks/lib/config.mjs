// hooks/lib/config.mjs
// Per-hook on/off (decision D4). User-level file only; project config is ignored.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { hostFlavor, isFullyQualified } from "./platform.mjs";
import { stripBom } from "./io.mjs";

// homedir() can throw in rare environments; a failure counts as a missing home ("").
export function safeHomedir(provider = homedir) {
  try {
    return provider();
  } catch {
    return "";
  }
}

// CLAUDE_CONFIG_DIR is honored only when it is fully qualified for the host flavor
// (posix: starts with "/"; win32: drive letter + separator, or UNC). Anything else
// (unset, empty, relative, or a drive-less "/x" on Windows) falls back to <home>/.claude.
// If the home directory is not fully qualified either, there is no config path: null.
export function configPath(env = process.env, home = safeHomedir(), flavor = hostFlavor()) {
  const override = env.CLAUDE_CONFIG_DIR;
  if (isFullyQualified(override, flavor)) return flavor.join(override, "portolan.json");
  if (!isFullyQualified(home, flavor)) return null;
  return flavor.join(home, ".claude", "portolan.json");
}

export function isEnabled(name, { path = configPath() } = {}) {
  if (path === null) return true; // no config path: every hook stays on
  let parsed;
  try {
    parsed = JSON.parse(stripBom(readFileSync(path, "utf8")));
  } catch {
    return true; // missing, unreadable or malformed: every hook stays on
  }
  const hooks = parsed && typeof parsed === "object" ? parsed.hooks : undefined;
  if (!hooks || typeof hooks !== "object" || Array.isArray(hooks)) return true;
  return hooks[name] !== false;
}

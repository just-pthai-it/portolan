// hooks/lib/core.mjs
// Reads the core texts relative to this file, so it works from any CWD and any plugin path.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const CEILINGS = Object.freeze({ lead: 5500, worker: 2500 });

const pluginRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Added after a core in feedback mode; the ceilings are for the cores alone.
const FEEDBACK = ["feedback-lead", "feedback-worker"];

export function corePath(name) {
  if (!Object.hasOwn(CEILINGS, name) && !FEEDBACK.includes(name)) throw new Error(`unknown core: ${name}`);
  return join(pluginRoot, "core", `${name}.md`);
}

export function readCore(name) {
  return readFileSync(corePath(name), "utf8").replace(/\r\n/g, "\n").trim();
}

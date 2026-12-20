// scripts/check-plugin.mjs
// Runner for the custom static checks. Always checks the repository this file lives in.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPlugin } from "./lib/check-plugin.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = checkPlugin(root);
for (const e of errors) console.error(`check-plugin: ${e}`);
console.log(errors.length === 0 ? "check-plugin: OK" : `check-plugin: ${errors.length} problem(s)`);
process.exitCode = errors.length === 0 ? 0 : 1;

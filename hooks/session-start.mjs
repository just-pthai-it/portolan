#!/usr/bin/env node
// SessionStart: inject the lead core (decision D7). stdin is read but not required.
import { readStdin, writeOutput, diag } from "./lib/io.mjs";
import { isEnabled } from "./lib/config.mjs";
import { readCore } from "./lib/core.mjs";

async function main() {
  try {
    await readStdin();
  } catch {
    // stdin is not needed by this hook; ignore read errors.
  }
  if (!isEnabled("session-start")) return 0;
  let text;
  try {
    text = readCore("lead");
  } catch {
    diag("session-start: could not read the lead core");
    return 1;
  }
  writeOutput({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } });
  return 0;
}

process.exitCode = await main();

#!/usr/bin/env node
// SessionStart: inject the lead core (decision D7). stdin is not required (see readStdinIfPiped).
import { readStdinIfPiped, writeOutput, diag } from "./lib/io.mjs";
import { isEnabled } from "./lib/config.mjs";
import { readCore } from "./lib/core.mjs";

async function main() {
  try {
    // Not needed: a terminal is skipped; piped input is drained (the 10 s timeout bounds it).
    await readStdinIfPiped();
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
  if (isEnabled("feedback-mode")) {
    try {
      text += `\n\n${readCore("feedback-lead")}`;
    } catch {
      diag("session-start: could not read the feedback text");
    }
  }
  writeOutput({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } });
  return 0;
}

process.exitCode = await main();

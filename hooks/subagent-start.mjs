#!/usr/bin/env node
// SubagentStart (matcher ^portolan:): inject the worker core (decision D7).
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
  if (!isEnabled("subagent-start")) return 0;
  let text;
  try {
    text = readCore("worker");
  } catch {
    diag("subagent-start: could not read the worker core");
    return 1;
  }
  if (isEnabled("feedback-mode")) {
    try {
      text += `\n\n${readCore("feedback-worker")}`;
    } catch {
      diag("subagent-start: could not read the feedback text");
    }
  }
  writeOutput({ hookSpecificOutput: { hookEventName: "SubagentStart", additionalContext: text } });
  return 0;
}

process.exitCode = await main();

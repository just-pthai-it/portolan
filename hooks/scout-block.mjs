#!/usr/bin/env node
// PreToolUse (Grep|Glob): heads-up when a scan goes into a heavy directory. Never blocks.
// A single-file Read is deliberate and is not registered (decision D3).
// Lexical heuristic only (see hooks/lib/scout-paths.mjs): "!" exclusion patterns are skipped,
// globs are not parsed, and a search with no explicit path inside a heavy cwd is not detected.
// Only the part of a path below the project root (CLAUDE_PROJECT_DIR, else the payload cwd) is
// scanned, so a project that lives under a "build" (or similar) directory is not flagged.
// Any malformed input: exit 0 with a fixed diagnostic on stderr (onFailure: "continue").
// Exit codes are set through process.exitCode; process.exit() is never used.
import { readStdin, parseInput, isPlainObject, writeOutput, diag } from "./lib/io.mjs";
import { isEnabled } from "./lib/config.mjs";
import { heavyDirIn } from "./lib/scout-paths.mjs";

async function main() {
  let raw;
  try {
    raw = await readStdin();
  } catch {
    diag("scout-block: could not read stdin");
    return 0;
  }
  if (!isEnabled("scout-block")) return 0;

  const parsed = parseInput(raw);
  if (!parsed.ok) {
    diag(`scout-block: ${parsed.error}`);
    return 0;
  }
  const { tool_name: tool, tool_input: args, cwd } = parsed.value;
  if (typeof tool !== "string" || !isPlainObject(args)) {
    diag("scout-block: input has no string tool_name or no tool_input object");
    return 0;
  }

  const candidates =
    tool === "Grep" ? [args.path, args.glob] :
    tool === "Glob" ? [args.path, args.pattern] : [];

  const root = process.env.CLAUDE_PROJECT_DIR || (typeof cwd === "string" ? cwd : undefined);
  const dir = candidates.map((candidate) => heavyDirIn(candidate, root)).find(Boolean);
  if (dir) {
    writeOutput({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        additionalContext:
          `Portolan scout-block: this ${tool} call goes into "${dir}", which is usually generated or vendored. ` +
          `Narrow the search to source directories unless you need this one on purpose.`,
      },
    });
  }
  return 0;
}

process.exitCode = await main();

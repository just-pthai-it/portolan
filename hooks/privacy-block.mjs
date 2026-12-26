#!/usr/bin/env node
// PreToolUse (Read|Grep): ask before reading a protected secret file (decision D3).
// Always "ask", in every permission mode (owner's decision). Registered with onFailure: "block".
//
// Order of checks (documented in docs/hooks.md):
//   1. The switch first. Unless the user turned privacy-block on, exit 0 with no output, even when
//      the input is malformed. stdin is still drained so the writer never sees a broken pipe.
//   2. Read and parse stdin. Unreadable or malformed stdin: exit 1 (fail closed).
//   3. Validate the fields this hook needs. Envelope: a JSON object with a string tool_name.
//      Read: tool_input must be an object with a non-empty string file_path.
//      Grep: tool_input must be an object; path and glob are optional but, if present, must be
//      strings. Any violation: exit 1 with a fixed stderr reason (fail closed). Other tools: exit 0.
//   4. Grep glob: ask when its last segment is a literal protected file name (isProtectedGlob;
//      a last segment with a wildcard character is not analysed, a documented gap).
//   5. Grep without a path: exit 0 (directory-wide search, a documented gap; never resolved).
//   6. Resolve the explicit path against cwd (lexically, host path flavor) and classify it.
//      Windows drive-less (\x, /x) and drive-relative (C:x) paths are not resolved against a
//      drive; they are normalized lexically and then checked.
// Exit codes are set through process.exitCode so stderr is flushed; process.exit() is never used.
// Diagnostics are fixed strings: no path, file content or command text is ever printed.
import { readStdin, parseInput, isPlainObject, writeOutput, diag } from "./lib/io.mjs";
import { isEnabled } from "./lib/config.mjs";
import { isProtectedPath, isProtectedGlob } from "./lib/secret-paths.mjs";
import { resolveTarget } from "./lib/target-path.mjs";

const REASON = "Portolan privacy-block: this looks like a secret file. Allow reading it?";

async function main() {
  if (!isEnabled("privacy-block")) {
    try {
      await readStdin();
    } catch {
      // Turned off: input does not matter.
    }
    return 0;
  }

  let raw;
  try {
    raw = await readStdin();
  } catch {
    diag("privacy-block: could not read stdin");
    return 1;
  }
  const parsed = parseInput(raw);
  if (!parsed.ok) {
    diag(`privacy-block: ${parsed.error}`);
    return 1;
  }

  const { tool_name: tool, tool_input: args, cwd } = parsed.value;
  if (typeof tool !== "string") {
    diag("privacy-block: input has no string tool_name");
    return 1;
  }

  let target;
  if (tool === "Read") {
    if (!isPlainObject(args) || typeof args.file_path !== "string" || args.file_path === "") {
      diag("privacy-block: Read input has no usable file_path");
      return 1;
    }
    target = args.file_path;
  } else if (tool === "Grep") {
    if (!isPlainObject(args) || (args.path !== undefined && typeof args.path !== "string")) {
      diag("privacy-block: Grep input has an invalid path");
      return 1;
    }
    if (args.glob !== undefined && typeof args.glob !== "string") {
      diag("privacy-block: Grep input has an invalid glob");
      return 1;
    }
    if (isProtectedGlob(args.glob)) return ask();
    if (args.path === undefined) return 0;
    target = args.path;
  } else {
    return 0;
  }

  if (isProtectedPath(resolveTarget(target, cwd))) return ask();
  return 0;
}

function ask() {
  writeOutput({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: REASON,
    },
  });
  return 0;
}

process.exitCode = await main();

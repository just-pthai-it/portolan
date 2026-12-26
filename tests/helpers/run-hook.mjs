// tests/helpers/run-hook.mjs
// Runs a hook script as Claude Code would: exec form, stdin JSON.
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const TIMEOUT_MS = 10_000;

// A hook payload with the common fields Claude Code sends, plus event-specific fields.
// A field set to undefined is dropped by JSON.stringify, which lets a test remove a common field.
export function hookInput(hook_event_name, fields = {}) {
  return JSON.stringify({
    session_id: "test-session",
    transcript_path: join(tmpdir(), "portolan-test-transcript.jsonl"),
    cwd: tmpdir(),
    hook_event_name,
    permission_mode: "default",
    ...fields,
  });
}

// The caller's own project dir and saved plugin options must not reach the hook.
function cleanEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^CLAUDE_(PROJECT_DIR$|PLUGIN_OPTION_)/i.test(key)),
  );
}

export function runHook(scriptPath, { stdin = "", cwd, env = {} } = {}) {
  const result = spawnSync(process.execPath, [scriptPath], {
    input: stdin,
    cwd: cwd ?? tmpdir(),
    env: { ...cleanEnv(), ...env },
    encoding: "utf8",
    timeout: TIMEOUT_MS,
  });
  const name = basename(scriptPath);
  if (result.error) {
    const why = result.error.code === "ETIMEDOUT" ? `timed out after ${TIMEOUT_MS} ms` : result.error.message;
    throw new Error(`runHook: ${name} did not complete: ${why} (signal: ${result.signal ?? "none"})`);
  }
  if (result.signal) {
    throw new Error(`runHook: ${name} was terminated by signal ${result.signal}`);
  }
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  let json = null;
  if (stdout.trim() !== "") {
    try {
      json = JSON.parse(stdout);
    } catch {
      // Never echo raw stdout: it could carry content the hook should not have printed.
      throw new Error(`runHook: ${name} stdout was not valid JSON (${Buffer.byteLength(stdout)} bytes)`);
    }
  }
  return { code: result.status, stdout, stderr, json };
}

// tests/hooks/privacy-block.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runHook, hookInput } from "../helpers/run-hook.mjs";

const hook = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "hooks", "privacy-block.mjs");
const REASON = "Portolan privacy-block: this looks like a secret file. Allow reading it?";

// The hook uses the host's path flavor, so fixtures build fully qualified paths for the host.
const WINDOWS = process.platform === "win32";
const abs = (...parts) => (WINDOWS ? `C:\\${parts.join("\\")}` : `/${parts.join("/")}`);
const windowsOnly = { skip: WINDOWS ? false : "Windows path semantics; runs on the Windows CI job" };

function input(tool_name, tool_input, fields = {}) {
  return hookInput("PreToolUse", { tool_name, tool_input, tool_use_id: "toolu_test", ...fields });
}

function assertAsk(r) {
  assert.equal(r.code, 0);
  assert.equal(r.json?.hookSpecificOutput?.hookEventName, "PreToolUse");
  assert.equal(r.json.hookSpecificOutput.permissionDecision, "ask");
  assert.equal(r.json.hookSpecificOutput.permissionDecisionReason, REASON);
}

function assertPass(r) {
  assert.equal(r.code, 0);
  assert.equal(r.stdout, "");
}

function assertFailClosed(r) {
  assert.equal(r.code, 1);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /^portolan: privacy-block: /);
}

test("Read of .env asks with the fixed reason", () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: abs("repo", ".env") }) }));
});

test("no part of the path appears in stdout or stderr", () => {
  const r = runHook(hook, { stdin: input("Read", { file_path: abs("secret-project-name", "sub-dir", ".env.production") }) });
  assertAsk(r);
  for (const part of ["secret-project-name", "sub-dir", ".env", "production"]) {
    assert.equal(r.stdout.includes(part), false, `stdout contains ${part}`);
    assert.equal(r.stderr.includes(part), false, `stderr contains ${part}`);
  }
});

test("Read of .env asks even under bypassPermissions", () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: abs("repo", ".env.local") }, { permission_mode: "bypassPermissions" }) }));
});

test("Grep targeting a key file asks", () => {
  assertAsk(runHook(hook, { stdin: input("Grep", { pattern: "KEY", path: abs("repo", "certs", "server.pem") }) }));
});

test("Grep over a directory passes (documented gap)", () => {
  assertPass(runHook(hook, { stdin: input("Grep", { pattern: "KEY", path: abs("repo") }) }));
});

test("Grep without a path passes and is never resolved against cwd", () => {
  assertPass(runHook(hook, { stdin: input("Grep", { pattern: "KEY" }, { cwd: abs("repo", ".env") }) }));
});

test("Grep with a glob naming .env asks", () => {
  assertAsk(runHook(hook, { stdin: input("Grep", { pattern: "KEY", glob: ".env" }) }));
});

test("Grep with a glob **/.env asks, even over a directory", () => {
  assertAsk(runHook(hook, { stdin: input("Grep", { pattern: "KEY", path: abs("repo"), glob: "**/.env" }) }));
});

test("Grep with a wildcard glob passes", () => {
  assertPass(runHook(hook, { stdin: input("Grep", { pattern: "KEY", glob: "*.ts" }) }));
});

test("Grep with a non-string glob fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: input("Grep", { pattern: "KEY", glob: 5 }) }));
});

test("normal Read passes with no output", () => {
  assertPass(runHook(hook, { stdin: input("Read", { file_path: abs("repo", "src", "app.ts") }) }));
});

test(".env.example passes", () => {
  assertPass(runHook(hook, { stdin: input("Read", { file_path: abs("repo", ".env.example") }) }));
});

test("other tools pass", () => {
  assertPass(runHook(hook, { stdin: input("Edit", { file_path: abs("repo", ".env") }) }));
});

test("relative credentials under a .aws cwd asks", () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: "credentials" }, { cwd: abs("home", "u", ".aws") }) }));
});

test("./.env relative to cwd asks", () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: "./.env" }, { cwd: abs("repo") }) }));
});

test("sub/../.env relative to cwd asks", () => {
  assertAsk(runHook(hook, { stdin: input("Grep", { pattern: "x", path: "sub/../.env" }, { cwd: abs("repo") }) }));
});

test("a backslash inside a POSIX-style path still asks", () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: "/home/u/a\\b/.env" }) }));
});

test("Windows cwd with .\\.env asks", windowsOnly, () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: ".\\.env" }, { cwd: "C:\\repo" }) }));
});

test("Windows drive-less and drive-relative paths are normalized and checked", windowsOnly, () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: "\\x\\.env" }, { cwd: "C:\\repo" }) }));
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: "C:x\\.env" }, { cwd: "C:\\repo" }) }));
  assertPass(runHook(hook, { stdin: input("Read", { file_path: "C:credentials" }, { cwd: "C:\\Users\\u\\.aws" }) }));
});

test("without a fully qualified cwd a relative path is checked as given", () => {
  assertPass(runHook(hook, { stdin: input("Read", { file_path: "credentials" }, { cwd: 42 }) }));
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: ".env" }, { cwd: undefined }) }));
});

test("malformed stdin fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: "{bad" }));
});

test("empty object fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: "{}" }));
});

test("Read with tool_input null fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: input("Read", null) }));
});

test("Read without a string file_path fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: input("Read", { offset: 1 }) }));
  assertFailClosed(runHook(hook, { stdin: input("Read", { file_path: 42 }) }));
});

test("Read with an empty file_path fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: input("Read", { file_path: "" }) }));
});

test("Grep with a non-string path fails closed", () => {
  assertFailClosed(runHook(hook, { stdin: input("Grep", { pattern: "x", path: 42 }) }));
});

test("disabled by exact false passes", () => {
  assertPass(runHook(hook, { stdin: input("Read", { file_path: abs("repo", ".env") }), config: '{"hooks":{"privacy-block":false}}' }));
});

test("disabled passes even on malformed input", () => {
  const config = '{"hooks":{"privacy-block":false}}';
  assertPass(runHook(hook, { stdin: "{bad", config }));
  assertPass(runHook(hook, { stdin: input("Read", null), config }));
});

test('string "false" does not disable', () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: abs("repo", ".env") }), config: '{"hooks":{"privacy-block":"false"}}' }));
});

test("malformed config keeps it on", () => {
  assertAsk(runHook(hook, { stdin: input("Read", { file_path: abs("repo", ".env") }), config: "{oops" }));
});

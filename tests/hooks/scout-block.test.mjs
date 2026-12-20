// tests/hooks/scout-block.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runHook, hookInput } from "../helpers/run-hook.mjs";

const hook = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "hooks", "scout-block.mjs");

function input(tool_name, tool_input, extra = {}) {
  return hookInput("PreToolUse", { tool_name, tool_input, tool_use_id: "toolu_test", ...extra });
}

function assertNoOutput(r) {
  assert.equal(r.code, 0);
  assert.equal(r.stdout, "");
}

test("Glob into node_modules gets a heads-up and no decision", () => {
  const r = runHook(hook, { stdin: input("Glob", { pattern: "node_modules/**/*.js" }) });
  assert.equal(r.code, 0);
  const out = r.json?.hookSpecificOutput;
  assert.equal(out?.hookEventName, "PreToolUse");
  assert.match(out.additionalContext, /node_modules/);
  assert.equal(out.permissionDecision, undefined);
});

test("Grep with path in dist gets a heads-up", () => {
  const r = runHook(hook, { stdin: input("Grep", { pattern: "x", path: "/repo/dist" }) });
  assert.equal(r.code, 0);
  assert.match(r.json?.hookSpecificOutput?.additionalContext ?? "", /dist/);
});

test("Read inside .venv gets a heads-up", () => {
  const r = runHook(hook, { stdin: input("Read", { file_path: "/repo/.venv/x.py" }) });
  assert.equal(r.code, 0);
  assert.match(r.json?.hookSpecificOutput?.additionalContext ?? "", /\.venv/);
});

test("normal path: no output", () => {
  assertNoOutput(runHook(hook, { stdin: input("Grep", { pattern: "x", path: "/repo/src" }) }));
});

test("project under a build ancestor: no output for its source, heads-up for its own dist (root from cwd)", () => {
  const cwd = { cwd: "/x/build/myrepo" };
  assertNoOutput(runHook(hook, { stdin: input("Read", { file_path: "/x/build/myrepo/src/a.ts" }, cwd) }));
  const r = runHook(hook, { stdin: input("Read", { file_path: "/x/build/myrepo/dist/a.js" }, cwd) });
  assert.equal(r.code, 0);
  assert.match(r.json?.hookSpecificOutput?.additionalContext ?? "", /"dist"/);
});

test("CLAUDE_PROJECT_DIR is the project root when set", () => {
  const r = runHook(hook, {
    stdin: input("Read", { file_path: "/x/build/myrepo/src/a.ts" }),
    env: { CLAUDE_PROJECT_DIR: "/x/build/myrepo" },
  });
  assertNoOutput(r);
});

test("exclusion pattern !dist/** gets no heads-up", () => {
  assertNoOutput(runHook(hook, { stdin: input("Glob", { pattern: "!dist/**" }) }));
});

test("malformed stdin: exit 0, no stdout, fixed diagnostic", () => {
  const r = runHook(hook, { stdin: "{bad" });
  assertNoOutput(r);
  assert.equal(r.stderr, "portolan: scout-block: stdin is not valid JSON\n");
});

test("empty object: exit 0, no stdout", () => {
  const r = runHook(hook, { stdin: "{}" });
  assertNoOutput(r);
  assert.match(r.stderr, /^portolan: scout-block: /);
});

test("tool_input null: exit 0, no stdout", () => {
  assertNoOutput(runHook(hook, { stdin: input("Glob", null) }));
});

test("disabled: no output", () => {
  assertNoOutput(runHook(hook, { stdin: input("Glob", { pattern: "node_modules/**" }), config: '{"hooks":{"scout-block":false}}' }));
});

test("disabled with malformed input: exit 0, no output", () => {
  assertNoOutput(runHook(hook, { stdin: "{bad", config: '{"hooks":{"scout-block":false}}' }));
});

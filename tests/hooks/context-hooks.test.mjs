// tests/hooks/context-hooks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runHook, hookInput } from "../helpers/run-hook.mjs";
import { readCore, CEILINGS } from "../../hooks/lib/core.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sessionStart = join(root, "hooks", "session-start.mjs");
const subagentStart = join(root, "hooks", "subagent-start.mjs");

const sessionInput = hookInput("SessionStart", { source: "startup" });
const subagentInput = hookInput("SubagentStart", { agent_id: "a", agent_type: "portolan:builder" });

test("session-start emits the lead core within its ceiling", () => {
  const r = runHook(sessionStart, { stdin: sessionInput });
  assert.equal(r.code, 0);
  assert.equal(r.json?.hookSpecificOutput?.hookEventName, "SessionStart");
  const context = r.json.hookSpecificOutput.additionalContext;
  assert.equal(context, readCore("lead"));
  assert.ok(context.length <= CEILINGS.lead, `${context.length} > ${CEILINGS.lead}`);
});

test("session-start still emits the core on malformed stdin", () => {
  const r = runHook(sessionStart, { stdin: "{bad" });
  assert.equal(r.code, 0);
  assert.equal(r.json?.hookSpecificOutput?.additionalContext, readCore("lead"));
});

test("session-start turned off emits nothing", () => {
  const r = runHook(sessionStart, { stdin: sessionInput, env: { CLAUDE_PLUGIN_OPTION_SESSION_START: "false" } });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, "");
});

test("subagent-start emits the worker core within its ceiling", () => {
  const r = runHook(subagentStart, { stdin: subagentInput });
  assert.equal(r.code, 0);
  assert.equal(r.json?.hookSpecificOutput?.hookEventName, "SubagentStart");
  const context = r.json.hookSpecificOutput.additionalContext;
  assert.equal(context, readCore("worker"));
  assert.ok(context.length <= CEILINGS.worker, `${context.length} > ${CEILINGS.worker}`);
});

test("subagent-start turned off emits nothing", () => {
  const r = runHook(subagentStart, { stdin: subagentInput, env: { CLAUDE_PLUGIN_OPTION_SUBAGENT_START: "false" } });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, "");
});

test("session-start runs as a script copied to a path with spaces (no ${CLAUDE_PLUGIN_ROOT} substitution involved)", (t) => {
  const base = mkdtempSync(join(tmpdir(), "portolan copy "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const copy = join(base, "plugin with spaces");
  cpSync(join(root, "hooks"), join(copy, "hooks"), { recursive: true });
  cpSync(join(root, "core"), join(copy, "core"), { recursive: true });
  const r = runHook(join(copy, "hooks", "session-start.mjs"), { stdin: sessionInput });
  assert.equal(r.code, 0);
  assert.equal(r.json?.hookSpecificOutput?.additionalContext, readCore("lead"));
});

const feedbackOn = { CLAUDE_PLUGIN_OPTION_FEEDBACK_MODE: "true" };

for (const { hook, script, stdin, core, ownSwitch } of [
  { hook: "session-start", script: sessionStart, stdin: sessionInput, core: "lead", ownSwitch: "CLAUDE_PLUGIN_OPTION_SESSION_START" },
  { hook: "subagent-start", script: subagentStart, stdin: subagentInput, core: "worker", ownSwitch: "CLAUDE_PLUGIN_OPTION_SUBAGENT_START" },
]) {
  test(`${hook} with feedback mode on emits the core, a blank line and the feedback text`, () => {
    const r = runHook(script, { stdin, env: feedbackOn });
    assert.equal(r.code, 0);
    assert.equal(r.json?.hookSpecificOutput?.additionalContext, `${readCore(core)}\n\n${readCore(`feedback-${core}`)}`);
    assert.equal(r.stderr, "");
  });

  test(`${hook} turned off emits nothing, also with feedback mode on`, () => {
    const r = runHook(script, { stdin, env: { ...feedbackOn, [ownSwitch]: "false" } });
    assert.equal(r.code, 0);
    assert.equal(r.stdout, "");
  });

  test(`${hook} still emits the core when the feedback text cannot be read`, (t) => {
    const copy = mkdtempSync(join(tmpdir(), "portolan-feedback-"));
    t.after(() => rmSync(copy, { recursive: true, force: true }));
    cpSync(join(root, "hooks"), join(copy, "hooks"), { recursive: true });
    cpSync(join(root, "core"), join(copy, "core"), { recursive: true });
    rmSync(join(copy, "core", `feedback-${core}.md`), { force: true });
    const r = runHook(join(copy, "hooks", `${hook}.mjs`), { stdin, env: feedbackOn });
    assert.equal(r.code, 0);
    assert.equal(r.json?.hookSpecificOutput?.additionalContext, readCore(core));
    assert.equal(r.stderr, `portolan: ${hook}: could not read the feedback text\n`);
  });
}

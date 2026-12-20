// tests/scripts/check-plugin.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPlugin } from "../../scripts/lib/check-plugin.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function copyRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const p of [".claude-plugin", "hooks", "core"]) cpSync(join(root, p), join(dir, p), { recursive: true });
  return dir;
}

function addSkill(dir, name) {
  mkdirSync(join(dir, "skills", name), { recursive: true });
  writeFileSync(join(dir, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: test skill\n---\nbody\n`);
}

function addAgent(dir, skillsLines) {
  mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "agents", "x.md"), `---\nname: x\ndescription: y\n${skillsLines}\n---\nbody\n`);
}

function editHooks(dir, from, to) {
  const file = join(dir, "hooks", "hooks.json");
  writeFileSync(file, readFileSync(file, "utf8").replace(from, to));
}

function hasError(errors, text) {
  return errors.some((e) => e.includes(text));
}

test("the real repo passes", () => {
  assert.deepEqual(checkPlugin(root), []);
});

test("valid agent preloading an existing skill passes", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addAgent(dir, "skills: [portolan:plan]");
  assert.deepEqual(checkPlugin(dir), []);
});

test("quoted inline list passes", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addSkill(dir, "test");
  addAgent(dir, `skills: ["portolan:plan", 'portolan:test']`);
  assert.deepEqual(checkPlugin(dir), []);
});

test("block list passes", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addSkill(dir, "test");
  addAgent(dir, "skills:\n  - portolan:plan\n  - \"portolan:test\"");
  assert.deepEqual(checkPlugin(dir), []);
});

test("skill directory without SKILL.md is reported", (t) => {
  const dir = copyRepo(t);
  mkdirSync(join(dir, "skills", "plan"), { recursive: true });
  addAgent(dir, "skills: [portolan:plan]");
  assert.ok(hasError(checkPlugin(dir), "skills/plan/SKILL.md"));
});

test("unsupported skills syntax is reported", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addAgent(dir, "skills: portolan:plan");
  assert.ok(hasError(checkPlugin(dir), "unsupported skills: syntax"));
});

test("missing hook target file is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, "hooks/scout-block.mjs", "hooks/missing.mjs");
  assert.ok(hasError(checkPlugin(dir), "hooks/missing.mjs is missing"));
});

test("hook target that is a directory is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, "hooks/scout-block.mjs", "hooks/lib");
  assert.ok(hasError(checkPlugin(dir), "hooks/lib is not a regular file"));
});

test("hook target outside the root is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, "hooks/scout-block.mjs", "../outside.mjs");
  assert.ok(hasError(checkPlugin(dir), "../outside.mjs points outside the plugin root"));
});

test("missing hooks.json is reported", (t) => {
  const dir = copyRepo(t);
  rmSync(join(dir, "hooks", "hooks.json"));
  assert.ok(hasError(checkPlugin(dir), "hooks/hooks.json is missing"));
});

test("hooks.json containing null is reported, not thrown", (t) => {
  const dir = copyRepo(t);
  writeFileSync(join(dir, "hooks", "hooks.json"), "null");
  assert.ok(hasError(checkPlugin(dir), 'hooks/hooks.json: no "hooks" object'));
});

test("hook target behind a symlinked parent directory is reported", (t) => {
  const dir = copyRepo(t);
  const outside = mkdtempSync(join(tmpdir(), "portolan-outside-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  writeFileSync(join(outside, "script.mjs"), "// outside the plugin root\n");
  try {
    // A junction needs no privilege on Windows and is reported as a symlink by lstat.
    symlinkSync(outside, join(dir, "hooks", "link"), process.platform === "win32" ? "junction" : "dir");
  } catch (err) {
    t.skip(`cannot create a symlink here (${err.code})`);
    return;
  }
  editHooks(dir, "hooks/scout-block.mjs", "hooks/link/script.mjs");
  assert.ok(hasError(checkPlugin(dir), "hooks/link/script.mjs goes through a symlink"));
});

test("missing required registration is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, '"onFailure": "block"', '"onFailure": "continue"');
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, 'missing registration PreToolUse "Read|Grep" -> hooks/privacy-block.mjs with onFailure "block"'));
});

test("name mismatch is reported", (t) => {
  const dir = copyRepo(t);
  const file = join(dir, ".claude-plugin", "plugin.json");
  const json = JSON.parse(readFileSync(file, "utf8"));
  json.name = "other";
  writeFileSync(file, JSON.stringify(json));
  assert.ok(hasError(checkPlugin(dir), "name mismatch"));
});

test("broken CLAUDE_PLUGIN_ROOT reference in core is reported", (t) => {
  const dir = copyRepo(t);
  writeFileSync(join(dir, "core", "extra.md"), "Read ${CLAUDE_PLUGIN_ROOT}/references/nope.md first.\n");
  assert.ok(hasError(checkPlugin(dir), "core/extra.md: references/nope.md is missing"));
});

test("files outside runtime directories are not scanned", (t) => {
  const dir = copyRepo(t);
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "docs", "notes.md"), "Example: ${CLAUDE_PLUGIN_ROOT}/hooks/<name>.mjs\n");
  assert.deepEqual(checkPlugin(dir), []);
});

test("a required hook without a numeric timeout is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, '"timeout": 10', '"timeout": "10"');
  assert.ok(hasError(checkPlugin(dir), 'SessionStart "startup|resume|clear|compact" -> hooks/session-start.mjs needs a numeric timeout of at most 30 seconds'));
});

test("a required hook with a timeout above 30 seconds is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, '"timeout": 10', '"timeout": 60');
  assert.ok(hasError(checkPlugin(dir), "hooks/session-start.mjs needs a numeric timeout of at most 30 seconds"));
});

test("an async privacy-block registration is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, '"onFailure": "block"', '"onFailure": "block", "async": true');
  assert.ok(hasError(checkPlugin(dir), "hooks/privacy-block.mjs must not set async or asyncRewake"));
});

test("a reference with the wrong letter case is reported", (t) => {
  const dir = copyRepo(t);
  writeFileSync(join(dir, "core", "extra.md"), "Read ${CLAUDE_PLUGIN_ROOT}/CORE/Lead.md first.\n");
  assert.ok(hasError(checkPlugin(dir), "core/extra.md: CORE/Lead.md differs in letter case from the file on disk"));
});

test("trailing sentence punctuation after a reference is ignored", (t) => {
  const dir = copyRepo(t);
  writeFileSync(join(dir, "core", "extra.md"), "Read ${CLAUDE_PLUGIN_ROOT}/core/lead.md.\n");
  assert.deepEqual(checkPlugin(dir), []);
});

test("Markdown emphasis around a reference is ignored", (t) => {
  const dir = copyRepo(t);
  writeFileSync(join(dir, "core", "extra.md"), "Read **${CLAUDE_PLUGIN_ROOT}/core/lead.md** first.\n");
  assert.deepEqual(checkPlugin(dir), []);
});

test("a missing reference in a shell-form command is reported", (t) => {
  const dir = copyRepo(t);
  editHooks(dir, '"PreToolUse": [', '"PreToolUse": [\n      { "matcher": "Edit", "hooks": [{ "type": "command", "command": "node \\"${CLAUDE_PLUGIN_ROOT}/hooks/nope.mjs\\"" }] },');
  assert.ok(hasError(checkPlugin(dir), "command: hooks/nope.mjs is missing"));
});

test("a directory that cannot be listed is reported, not thrown", (t) => {
  const dir = copyRepo(t);
  const readdir = (p) => {
    if (basename(p) === "core") throw Object.assign(new Error("permission denied"), { code: "EACCES" });
    return readdirSync(p);
  };
  assert.ok(hasError(checkPlugin(dir, { readdir }), "core: directory cannot be read"));
});

test("agent frontmatter after a UTF-8 BOM is parsed", (t) => {
  const dir = copyRepo(t);
  mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "agents", "x.md"), "\uFEFF---\nname: x\ndescription: y\nskills: [portolan:nope]\n---\nbody\n");
  assert.ok(hasError(checkPlugin(dir), "preloaded skill portolan:nope does not exist"));
});

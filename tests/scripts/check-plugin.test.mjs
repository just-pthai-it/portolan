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
  for (const p of [".claude-plugin", "hooks", "core", "agents", "skills", "references"]) {
    cpSync(join(root, p), join(dir, p), { recursive: true });
  }
  return dir;
}

function addSkill(dir, name) {
  mkdirSync(join(dir, "skills", name), { recursive: true });
  writeFileSync(join(dir, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: test skill\n---\nbody\n`);
}

function addAgent(dir, skillsLines) {
  mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "agents", "x.md"), `---\nname: x\ndescription: Test agent dispatched by the Portolan lead.\n${skillsLines}\n---\nbody\n`);
}

function writeFile(dir, rel, text) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
}

// Replaces one exact substring in a copied file; throws if it is absent, so a stale fixture fails loudly.
function editFile(dir, rel, from, to) {
  const file = join(dir, rel);
  const text = readFileSync(file, "utf8");
  if (!text.includes(from)) throw new Error(`${rel} does not contain ${from}`);
  writeFileSync(file, text.replace(from, to));
}

function editHooks(dir, from, to) {
  const file = join(dir, "hooks", "hooks.json");
  writeFileSync(file, readFileSync(file, "utf8").replace(from, to));
}

function hasError(errors, text) {
  return errors.some((e) => e.includes(text));
}

// For fixtures that add or replace files only to test something else: drops the unlinked-reference
// errors those files cause, and nothing else.
function ignoringOrphans(errors) {
  return errors.filter((e) => !e.endsWith("no core, agent, skill or other reference links this file"));
}

test("the real repo passes", () => {
  assert.deepEqual(checkPlugin(root), []);
});

test("valid agent preloading an existing skill passes", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addAgent(dir, "skills: [portolan:plan]");
  assert.deepEqual(ignoringOrphans(checkPlugin(dir)), []);
});

test("quoted inline list passes", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addSkill(dir, "test");
  addAgent(dir, `skills: ["portolan:plan", 'portolan:test']`);
  assert.deepEqual(ignoringOrphans(checkPlugin(dir)), []);
});

test("block list passes", (t) => {
  const dir = copyRepo(t);
  addSkill(dir, "plan");
  addSkill(dir, "test");
  addAgent(dir, "skills:\n  - portolan:plan\n  - \"portolan:test\"");
  assert.deepEqual(ignoringOrphans(checkPlugin(dir)), []);
});

test("skill directory without SKILL.md is reported", (t) => {
  const dir = copyRepo(t);
  mkdirSync(join(dir, "skills", "nope"), { recursive: true });
  addAgent(dir, "skills: [portolan:nope]");
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, "skills/nope has no SKILL.md"));
  assert.ok(hasError(errors, "preloaded skill portolan:nope does not exist (no skills/nope/SKILL.md)"));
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

// --- Slice 2: skills, agents and links ---

test("an agent name with a colon is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/tester.md", "name: tester", "name: portolan:tester");
  assert.ok(hasError(checkPlugin(dir), 'agents/tester.md: name "portolan:tester" is not a valid agent name'));
});

test("an agent name that differs from its file name is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/tester.md", "name: tester", "name: checker");
  assert.ok(hasError(checkPlugin(dir), 'agents/tester.md: name "checker" does not match the file name "tester"'));
});

test("an agent description that does not name the Portolan lead is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/builder.md", "Dispatched by the Portolan lead", "Used by anyone");
  assert.ok(hasError(checkPlugin(dir), "agents/builder.md: description must say the agent is dispatched by the Portolan lead"));
});

test("an agent with isolation is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/builder.md", "name: builder", "name: builder\nisolation: worktree");
  assert.ok(hasError(checkPlugin(dir), "agents/builder.md: isolation must not be set"));
});

test("an agent field that plugin agents ignore is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/tester.md", "name: tester", "name: tester\npermissionMode: acceptEdits");
  assert.ok(hasError(checkPlugin(dir), "agents/tester.md: plugin agents ignore permissionMode"));
});

for (const agent of ["code-reviewer", "spec-reviewer"]) {
  test(`a ${agent} with an extra tool is reported`, (t) => {
    const dir = copyRepo(t);
    editFile(dir, `agents/${agent}.md`, "tools: Read, Grep, Glob", "tools: Read, Grep, Glob, Bash");
    assert.ok(hasError(checkPlugin(dir), `agents/${agent}.md: tools must be exactly Read, Grep, Glob`));
  });

  test(`a ${agent} without a tools field is reported`, (t) => {
    const dir = copyRepo(t);
    editFile(dir, `agents/${agent}.md`, "tools: Read, Grep, Glob\n", "");
    assert.ok(hasError(checkPlugin(dir), `agents/${agent}.md: tools must be exactly Read, Grep, Glob`));
  });
}

test("code-reviewer tools as a YAML list in another order pass", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/code-reviewer.md", "tools: Read, Grep, Glob", "tools:\n  - Glob\n  - Read\n  - Grep");
  assert.deepEqual(checkPlugin(dir), []);
});

test("unsupported tools syntax is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/code-reviewer.md", "tools: Read, Grep, Glob", "tools: Read Grep Glob");
  assert.ok(hasError(checkPlugin(dir), "agents/code-reviewer.md: unsupported tools: syntax"));
});

for (const agent of ["builder", "tester", "debugger", "designer"]) test(`a ${agent} that can start agents, or that loses another tool, is reported`, (t) => {
  const set = (lines) => {
    const dir = copyRepo(t);
    const file = join(dir, "agents", `${agent}.md`);
    const kept = readFileSync(file, "utf8").split("\n").filter((l) => !l.startsWith("disallowedTools:"));
    writeFileSync(file, [kept[0], ...lines, ...kept.slice(1)].join("\n"));
    return checkPlugin(dir);
  };
  for (const lines of [[], ["disallowedTools: Agent, Bash"], ["disallowedTools: Bash"]]) {
    assert.ok(hasError(set(lines), `agents/${agent}.md: disallowedTools must be exactly Agent`), JSON.stringify(lines));
  }
  assert.ok(hasError(set(["disallowedTools: Agent", "tools: Read, Edit"]), `agents/${agent}.md: tools must not be set`));
  assert.ok(hasError(set(["disallowedTools: Agent Bash"]), `agents/${agent}.md: unsupported disallowedTools: syntax`));
  assert.deepEqual(set(["disallowedTools: Agent"]), []);
});

test("a missing required agent is reported", (t) => {
  const dir = copyRepo(t);
  rmSync(join(dir, "agents", "tester.md"));
  assert.ok(hasError(checkPlugin(dir), "missing agent agents/tester.md"));
});

test("a preload without the plugin prefix is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/planner.md", "skills: [portolan:plan]", "skills: [plan]");
  assert.ok(hasError(checkPlugin(dir), "agents/planner.md: preloaded skill plan is not a full portolan:<name> skill name"));
});

test("a required agent preloading the wrong skill is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/planner.md", "skills: [portolan:plan]", "skills: [portolan:test]");
  assert.ok(hasError(checkPlugin(dir), "agents/planner.md: must preload exactly [portolan:plan]"));
});

test("preloading a user-only skill is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/debugger.md", "skills: [portolan:debug]", "skills: [portolan:debug, portolan:cook]");
  assert.ok(hasError(checkPlugin(dir), "agents/debugger.md: preloaded skill portolan:cook sets disable-model-invocation and cannot be preloaded"));
});

test("a skill name that differs from its directory is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/fix/SKILL.md", "name: fix", "name: repair");
  assert.ok(hasError(checkPlugin(dir), 'skills/fix/SKILL.md: name "repair" does not match its directory "fix"'));
});

test("a skill without a description is reported", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "skills/extra/SKILL.md", "---\nname: extra\n---\nbody\n");
  assert.ok(hasError(checkPlugin(dir), "skills/extra/SKILL.md: description is missing"));
});

test("a SKILL.md without frontmatter is reported", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "skills/extra/SKILL.md", "# Extra\n");
  assert.ok(hasError(checkPlugin(dir), "skills/extra/SKILL.md: no frontmatter block"));
});

test("cook without disable-model-invocation is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/cook/SKILL.md", "disable-model-invocation: true\n", "");
  assert.ok(hasError(checkPlugin(dir), 'skills/cook/SKILL.md: disable-model-invocation must be "true"'));
});

test("a build-loop skill made user-only is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/plan/SKILL.md", "name: plan", "name: plan\ndisable-model-invocation: true");
  assert.ok(hasError(checkPlugin(dir), "skills/plan/SKILL.md: must stay model-invocable"));
});

test("a build-loop skill hidden from the user is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/test/SKILL.md", "name: test", "name: test\nuser-invocable: false");
  assert.ok(hasError(checkPlugin(dir), "skills/test/SKILL.md: must stay user-invocable"));
});

test("scout without context fork is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/scout/SKILL.md", "context: fork\n", "");
  assert.ok(hasError(checkPlugin(dir), 'skills/scout/SKILL.md: context must be "fork"'));
});

test("scout on another agent is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/scout/SKILL.md", "agent: Explore", "agent: general-purpose");
  assert.ok(hasError(checkPlugin(dir), 'skills/scout/SKILL.md: agent must be "Explore"'));
});

test("research without context fork is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/research/SKILL.md", "context: fork\n", "");
  assert.ok(hasError(checkPlugin(dir), 'skills/research/SKILL.md: context must be "fork"'));
});

test("research on another agent is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/research/SKILL.md", "agent: general-purpose", "agent: Explore");
  assert.ok(hasError(checkPlugin(dir), 'skills/research/SKILL.md: agent must be "general-purpose"'));
});

test("a missing slice-3 skill is reported", (t) => {
  const dir = copyRepo(t);
  rmSync(join(dir, "skills", "git"), { recursive: true, force: true });
  assert.ok(hasError(checkPlugin(dir), "missing skill skills/git/SKILL.md"));
});

test("a slice-3 skill made user-only is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/git/SKILL.md", "name: git", "name: git\ndisable-model-invocation: true");
  assert.ok(hasError(checkPlugin(dir), "skills/git/SKILL.md: must stay model-invocable"));
});

test("a slice-3 skill hidden from the user is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/brainstorm/SKILL.md", "name: brainstorm", "name: brainstorm\nuser-invocable: false");
  assert.ok(hasError(checkPlugin(dir), "skills/brainstorm/SKILL.md: must stay user-invocable"));
});

test("a missing required skill is reported", (t) => {
  const dir = copyRepo(t);
  rmSync(join(dir, "skills", "fix"), { recursive: true, force: true });
  assert.ok(hasError(checkPlugin(dir), "missing skill skills/fix/SKILL.md"));
});

test("a plain frontmatter value with a colon and space is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/fix/SKILL.md", "description: Apply", "description: Fixes: apply");
  assert.ok(hasError(checkPlugin(dir), "skills/fix/SKILL.md: description: plain value needs quoting"));
});

test("a quoted frontmatter value with a colon and space passes", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "skills/extra/SKILL.md", '---\nname: extra\ndescription: "Extra: a test skill"\nargument-hint: "[x]"\n---\nbody\n');
  assert.deepEqual(checkPlugin(dir), []);
});

test("a broken relative link in a SKILL.md is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/fix/SKILL.md", "## Inputs\n", "## Inputs\n\nSee the [notes](references/notes.md).\n");
  assert.ok(hasError(checkPlugin(dir), "skills/fix/SKILL.md: link references/notes.md is missing"));
});

test("a missing skill-local reference that a preloaded skill links through the plugin root is reported", (t) => {
  const dir = copyRepo(t);
  rmSync(join(dir, "skills", "plan", "references", "plan-template.md"));
  assert.ok(hasError(checkPlugin(dir), "skills/plan/SKILL.md: skills/plan/references/plan-template.md is missing"));
});

test("a broken reference-style link definition is reported, and a valid one passes", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "See [the gates][g] and [the rounds][r].\n\n[g]: gates.md#output-gates\n  [r]: <nope.md> \"Rounds\"\n");
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, "references/extra.md: link nope.md is missing"));
  assert.ok(!hasError(errors, "gates.md"));
});

test("reference-style definitions inside code, footnotes and URLs are not checked", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "Text[^1].\n\n[^1]: nope.md\n[docs]: https://code.claude.com/docs\n\n```text\n[x]: nope.md\n```\n");
  assert.deepEqual(ignoringOrphans(checkPlugin(dir)), []);
});

test("a link inside a fenced block indented in a list item is not checked", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "1. Step one:\n\n   ```markdown\n   [y](nope.md)\n   ```\n\n2. Step two.\n");
  assert.deepEqual(ignoringOrphans(checkPlugin(dir)), []);
});

test("a fence closes only with a fence at least as long as the one that opened it", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "````markdown\n```text\n[y](inner.md)\n```\n[z](still-inside.md)\n````\n\nSee [after](after.md).\n");
  const errors = checkPlugin(dir);
  assert.ok(!hasError(errors, "inner.md"));
  assert.ok(!hasError(errors, "still-inside.md"));
  assert.ok(hasError(errors, "references/extra.md: link after.md is missing"));
});

test("a broken relative link in an agent file is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "agents/tester.md", "Follow the preloaded", "See [notes](notes.md). Follow the preloaded");
  assert.ok(hasError(checkPlugin(dir), "agents/tester.md: link notes.md is missing"));
});

test("a broken link in a reference file is reported, with its anchor ignored", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "See [gates](gates.md#output-gates) and [nope](nope.md#top).\n");
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, "references/extra.md: link nope.md#top is missing"));
  assert.ok(!hasError(errors, "gates.md#output-gates"));
});

test("a link that leaves the plugin root is reported", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "See [outside](../../outside.md).\n");
  assert.ok(hasError(checkPlugin(dir), "references/extra.md: link ../../outside.md points outside the plugin root"));
});

test("an absolute link is reported", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/extra.md", "See [root](/references/gates.md).\n");
  assert.ok(hasError(checkPlugin(dir), "references/extra.md: link /references/gates.md must be relative"));
});

test("URLs, anchors and links inside code are not checked", (t) => {
  const dir = copyRepo(t);
  writeFile(
    dir,
    "references/extra.md",
    "See [docs](https://code.claude.com/docs/en/skills), [top](#top) and `[x](nope.md)`.\n\n```markdown\n[y](nope.md)\n```\n",
  );
  assert.deepEqual(ignoringOrphans(checkPlugin(dir)), []);
});

test("CLAUDE_PLUGIN_ROOT inside a reference file is reported", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "skills/plan/references/extra.md", "Read ${CLAUDE_PLUGIN_ROOT}/references/gates.md first.\n");
  assert.ok(hasError(checkPlugin(dir), "skills/plan/references/extra.md: ${CLAUDE_PLUGIN_ROOT} is not expanded in reference files"));
});

test("a quoted true does not make cook user-only", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/cook/SKILL.md", "disable-model-invocation: true", 'disable-model-invocation: "true"');
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, "skills/cook/SKILL.md: disable-model-invocation must be an unquoted true or false"));
  assert.ok(hasError(errors, 'skills/cook/SKILL.md: disable-model-invocation must be "true"'));
});

test("scout without background false is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/scout/SKILL.md", "background: false\n", "");
  assert.ok(hasError(checkPlugin(dir), 'skills/scout/SKILL.md: background must be "false"'));
});

test("a quoted background value is reported", (t) => {
  const dir = copyRepo(t);
  editFile(dir, "skills/scout/SKILL.md", "background: false", "background: 'false'");
  assert.ok(hasError(checkPlugin(dir), "skills/scout/SKILL.md: background must be an unquoted true or false"));
});

test("a nested agent file is reported even when its name is unique", (t) => {
  const dir = copyRepo(t);
  mkdirSync(join(dir, "agents", "team"));
  cpSync(join(dir, "agents", "planner.md"), join(dir, "agents", "team", "planner.md"));
  rmSync(join(dir, "agents", "planner.md"));
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, "agents/team/planner.md: agents must be flat (agents/<name>.md)"));
  assert.ok(hasError(errors, "missing agent agents/planner.md"));
});

test("a shared reference that nothing links is reported", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/orphan.md", "# Orphan\n");
  assert.ok(hasError(checkPlugin(dir), "references/orphan.md: no core, agent, skill or other reference links this file"));
});

test("a skill-local reference that nothing links is reported, and linking it from its skill passes", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "skills/plan/references/unused.md", "# Unused\n");
  assert.ok(hasError(checkPlugin(dir), "skills/plan/references/unused.md: no core, agent, skill or other reference links this file"));
  editFile(dir, "skills/plan/SKILL.md", "# Plan\n", "# Plan\n\nSee `${CLAUDE_PLUGIN_ROOT}/skills/plan/references/unused.md`.\n");
  assert.deepEqual(checkPlugin(dir), []);
});

test("the skill index is the declared exception, and its own links never count", (t) => {
  const dir = copyRepo(t);
  writeFile(dir, "references/only-in-index.md", "# Only in the index\n");
  editFile(dir, "references/skill-index.md", "## Shared references\n", "## Shared references\n\n- [only-in-index.md](only-in-index.md)\n");
  const errors = checkPlugin(dir);
  assert.ok(hasError(errors, "references/only-in-index.md: no core, agent, skill or other reference links this file"));
  assert.ok(!hasError(errors, "references/skill-index.md:"));
});

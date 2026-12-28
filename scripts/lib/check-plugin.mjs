// scripts/lib/check-plugin.mjs
// Custom checks that `claude plugin validate` does not do (decisions D10, D13 and D14).
// Reference files must be linked from somewhere that loads them (the maintainer rule in the
// decision record's Next step); references/skill-index.md is the declared exception.
// Only runtime directories are scanned; symlinks are skipped (lstat, never followed), and a
// directory that cannot be listed is reported.
// Hook targets, ${CLAUDE_PLUGIN_ROOT} references and relative Markdown links must be regular
// files inside the root, no path component beneath the root may be a symlink (each component is
// lstat-ed), and each component must appear in its parent's listing with the exact letter case,
// so a wrong-case reference fails on case-insensitive file systems too.
// Markdown links are inline links (`[text](path)`) and reference-style link definitions
// (`[label]: path`) outside fenced code and inline code. Paths written only in inline code
// (`references/x.md` in backticks) and HTML (`<a href>`, `<img src>`) are NOT checked.
// Frontmatter is read by a small subset reader, not a YAML parser (no dependency): one-line
// scalars (plain, or wrapped in single or double quotes) and the list forms described at
// parseListField. Anything outside the subset is reported, never ignored. These are static
// checks of files and fields; they do not test how Claude Code behaves.
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { stripBom } from "../../hooks/lib/io.mjs";

const RUNTIME_DIRS = ["hooks", "core", "agents", "skills", "references", ".claude-plugin"];
const ROOT_REF = /\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"'`)\]]+)/g;
const ROOT_ARG = /^\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)$/;
// Prose punctuation and Markdown emphasis after a reference are not part of the path.
const TRAILING_PUNCTUATION = /[.,;:!?*>)]+$/;
const SCAN_EXT = /\.(md|json)$/;
const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const BARE_ITEM = /^[A-Za-z0-9_.:-]+$/;
const TOOL_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
const MAX_TIMEOUT_SECONDS = 30;
// Markdown link: [text](target) or [text](target "title"). Images use the same syntax.
const MD_LINK = /\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
// Reference-style link definition: [label]: target, or [label]: <target>, with an optional title.
// A label starting with "^" is a footnote, not a link.
const MD_LINK_DEF = /^ {0,3}\[(?!\^)[^\]]+\]:[ \t]*(?:<([^>\s]+)>|(\S+))(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gm;
const URL_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const AGENT_PHRASE = /dispatched by the Portolan lead/i;
// Keys whose value must be a raw (unquoted) YAML boolean: a quoted "true" is a string.
const BOOLEAN_KEYS = ["disable-model-invocation", "user-invocable", "background"];
// Plugin subagents ignore these fields (code.claude.com/docs/en/sub-agents); setting one misleads.
const IGNORED_AGENT_FIELDS = ["hooks", "mcpServers", "permissionMode"];

// The registrations slice 1 must ship (decision D3). Each also needs a numeric timeout of at
// most MAX_TIMEOUT_SECONDS; privacy-block must not run asynchronously.
const REQUIRED_HOOKS = [
  { event: "SessionStart", matcher: "startup|resume|clear|compact", script: "hooks/session-start.mjs" },
  { event: "SubagentStart", matcher: "^portolan:", script: "hooks/subagent-start.mjs" },
  { event: "PreToolUse", matcher: "Read|Grep", script: "hooks/privacy-block.mjs", onFailure: "block", sync: true },
  { event: "PreToolUse", matcher: "Grep|Glob", script: "hooks/scout-block.mjs", onFailure: "continue" },
];

// The skills v0.1 must ship (decisions D6, D13 and D14). `fields` are exact frontmatter
// values. Every skill except cook must stay invocable by both the model and the user.
const REQUIRED_SKILLS = {
  plan: {},
  scout: { fields: { context: "fork", agent: "Explore", background: "false" } },
  cook: { fields: { "disable-model-invocation": "true" }, userOnly: true },
  test: {},
  "code-review": {},
  build: {},
  fix: {},
  debug: {},
  git: {},
  docs: {},
  research: { fields: { context: "fork", agent: "general-purpose" } },
  brainstorm: {},
  spec: {},
  design: {},
  note: {},
};

// The agents slice 2 must ship (decision D6). `skills` are short names, preloaded by full
// name (`<plugin>:<name>`), exactly this set; `tools`, when given, is the exact tool set;
// `disallowedTools`, when given, is the exact set removed from the inherited tools, with no `tools`.
const REQUIRED_AGENTS = {
  planner: { skills: ["plan"] },
  builder: { skills: ["build"], disallowedTools: ["Agent"] },
  tester: { skills: ["test"], disallowedTools: ["Agent"] },
  "code-reviewer": { skills: ["code-review"], tools: ["Read", "Grep", "Glob"] },
  debugger: { skills: ["debug"], disallowedTools: ["Agent"] },
  designer: { skills: [], disallowedTools: ["Agent"] },
};

function lstatOrNull(p) {
  try {
    return lstatSync(p);
  } catch {
    return null;
  }
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function toRel(root, p) {
  return relative(root, p).split(sep).join("/");
}

function insideRoot(root, rel) {
  const r = relative(root, resolve(root, rel));
  return r !== "" && r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r);
}

function listOrNull(ctx, dir) {
  try {
    return ctx.readdir(dir);
  } catch {
    return null;
  }
}

function walk(ctx, dir, out = []) {
  const st = lstatOrNull(dir);
  if (!st || !st.isDirectory()) return out;
  const names = listOrNull(ctx, dir);
  if (names === null) {
    ctx.errors.push(`${toRel(ctx.root, dir)}: directory cannot be read`);
    return out;
  }
  for (const name of names) {
    const p = join(dir, name);
    const s = lstatOrNull(p);
    if (!s || s.isSymbolicLink()) continue;
    if (s.isDirectory()) walk(ctx, p, out);
    else if (s.isFile()) out.push(p);
  }
  return out;
}

// The frontmatter block of a Markdown file, or null when the file has none.
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(stripBom(text));
  return m ? m[1] : null;
}

function unquote(item) {
  const m = /^"([^"]*)"$/.exec(item) ?? /^'([^']*)'$/.exec(item);
  if (m) return m[1];
  return BARE_ITEM.test(item) ? item : null;
}

function keyLines(lines, key) {
  const re = new RegExp(`^${key}\\s*:`);
  return lines.map((l, i) => (re.test(l) ? i : -1)).filter((i) => i !== -1);
}

// Supported scalar syntax (one line, top level):
//   key: plain value       must not start with a YAML indicator ([ { & * ! | > % @ ` " ')
//                          and must not contain ": " or " #", which YAML would misread
//   key: "quoted value"    or 'quoted value'; the same quote may not appear inside
// Returns { value, quoted } (value null when the key is absent) or { error }.
export function parseScalarField(fm, key) {
  const lines = fm.split(/\r?\n/);
  const at = keyLines(lines, key);
  if (at.length === 0) return { value: null, quoted: false };
  if (at.length > 1) return { error: `${key}: appears more than once` };
  const rest = lines[at[0]].replace(new RegExp(`^${key}\\s*:`), "").trim();
  if (rest === "") return { error: `${key}: empty or multi-line values are not supported` };
  const quoted = /^"([^"]*)"$/.exec(rest) ?? /^'([^']*)'$/.exec(rest);
  if (quoted) return { value: quoted[1], quoted: true };
  if (/^[[{&*!|>%@`"']/.test(rest) || rest.includes(": ") || rest.includes(" #")) {
    return { error: `${key}: plain value needs quoting (YAML would misread it)` };
  }
  return { value: rest, quoted: false };
}

// Supported list syntax (the documented project subset):
//   key: [a, b]        inline list; items may be wrapped in single or double quotes
//   key:               block list; one "- item" per line (indented or not)
//     - a
//   key: A, B          comma-separated string, only where commaString is true (agent tools)
// Anything else under the key is unsupported and reported, never ignored.
// Returns { items } (null when the key is absent) or { error }.
export function parseListField(fm, key, { commaString = false } = {}) {
  const lines = fm.split(/\r?\n/);
  const at = keyLines(lines, key);
  if (at.length === 0) return { items: null };
  const unsupported = { error: `unsupported ${key}: syntax (use [a, b] or a block list of - a)` };
  if (at.length > 1) return unsupported;
  const i0 = at[0];
  const rest = lines[i0].replace(new RegExp(`^${key}\\s*:`), "").trim();
  const nextIndented = i0 + 1 < lines.length && /^\s+\S/.test(lines[i0 + 1]);

  if (rest !== "") {
    const m = /^\[(.*)\]$/.exec(rest);
    let raw;
    if (m) raw = m[1].trim() === "" ? [] : m[1].split(",");
    else if (commaString) raw = rest.split(",");
    else return unsupported;
    const items = [];
    for (const r of raw) {
      const value = m ? unquote(r.trim()) : r.trim();
      if (value === null || value === "" || (!m && !TOOL_NAME.test(value))) return unsupported;
      items.push(value);
    }
    if (nextIndented) return unsupported;
    return { items };
  }

  const items = [];
  for (let i = i0 + 1; i < lines.length; i++) {
    const line = lines[i];
    const item = /^\s*-\s+(.*?)\s*$/.exec(line);
    if (item) {
      const value = unquote(item[1]);
      if (value === null) return unsupported;
      items.push(value);
      continue;
    }
    if (/^\S/.test(line)) break; // next top-level key
    return unsupported; // blank or indented non-item line
  }
  if (items.length === 0) return unsupported;
  return { items };
}

// Kept for callers of the slice-1 API: the `skills:` field as { skills } or { error }.
export function parseSkillsField(fm) {
  const r = parseListField(fm, "skills");
  return r.error ? r : { skills: r.items ?? [] };
}

// Every ${CLAUDE_PLUGIN_ROOT}/... reference in a text, without trailing punctuation.
function rootRefs(text) {
  return [...text.matchAll(ROOT_REF)].map((m) => m[1].replace(TRAILING_PUNCTUATION, "")).filter(Boolean);
}

// Returns null when rel names a regular file inside root, reached without any symlink and with
// the exact letter case at every component; otherwise a short problem description.
function fileProblem(ctx, rel) {
  const { root } = ctx;
  if (!insideRoot(root, rel)) return "points outside the plugin root";
  const parts = relative(root, resolve(root, rel)).split(sep);
  let current = root;
  for (let i = 0; i < parts.length; i++) {
    const names = listOrNull(ctx, current);
    if (names === null) return "cannot be checked (a directory on the way cannot be read)";
    if (!names.includes(parts[i])) {
      const lower = parts[i].toLowerCase();
      return names.some((n) => n.toLowerCase() === lower) ? "differs in letter case from the file on disk" : "is missing";
    }
    current = join(current, parts[i]);
    const st = lstatOrNull(current);
    if (!st) return "is missing";
    if (st.isSymbolicLink()) return "goes through a symlink";
    const last = i === parts.length - 1;
    if (!last && !st.isDirectory()) return "is missing";
    if (last && !st.isFile()) return "is not a regular file";
  }
  return null;
}

function validTimeout(t) {
  return typeof t === "number" && Number.isFinite(t) && t > 0 && t <= MAX_TIMEOUT_SECONDS;
}

function checkHooks(ctx) {
  const { root, errors } = ctx;
  const problem = fileProblem(ctx, "hooks/hooks.json");
  if (problem) {
    errors.push(`hooks/hooks.json ${problem}`);
    return;
  }
  let config;
  try {
    config = JSON.parse(readFileSync(join(root, "hooks", "hooks.json"), "utf8"));
  } catch {
    errors.push("hooks/hooks.json: not valid JSON");
    return;
  }
  if (!isObject(config?.hooks)) {
    errors.push('hooks/hooks.json: no "hooks" object');
    return;
  }
  const registered = [];
  for (const [event, groups] of Object.entries(config.hooks)) {
    if (!Array.isArray(groups)) {
      errors.push(`hooks/hooks.json: ${event} is not a list`);
      continue;
    }
    groups.forEach((group, gi) => {
      if (!Array.isArray(group?.hooks)) {
        errors.push(`hooks/hooks.json: ${event}[${gi}].hooks is not a list`);
        return;
      }
      group.hooks.forEach((hook, hi) => {
        if (hook?.type !== "command") return;
        const where = `hooks/hooks.json ${event}[${gi}].hooks[${hi}]`;
        // Shell form: references inside the command string must exist too.
        if (typeof hook.command === "string") {
          for (const rel of rootRefs(hook.command)) {
            const problem = fileProblem(ctx, rel);
            if (problem) errors.push(`${where}: command: ${rel} ${problem}`);
          }
        }
        if (hook.args === undefined) return;
        if (!Array.isArray(hook.args)) {
          errors.push(`${where}: args is not a list`);
          return;
        }
        const targets = hook.args
          .filter((a) => typeof a === "string")
          .map((a) => ROOT_ARG.exec(a)?.[1])
          .filter(Boolean);
        if (targets.length === 0) errors.push(`${where}: no \${CLAUDE_PLUGIN_ROOT}/... target in args`);
        for (const rel of targets) {
          const problem = fileProblem(ctx, rel);
          if (problem) errors.push(`${where}: ${rel} ${problem}`);
          registered.push({ event, matcher: group.matcher, rel, hook });
        }
      });
    });
  }
  for (const req of REQUIRED_HOOKS) {
    const name = `${req.event} "${req.matcher}" -> ${req.script}`;
    const found = registered.find(
      (r) =>
        r.event === req.event &&
        r.matcher === req.matcher &&
        r.hook.command === "node" &&
        r.rel === req.script &&
        (req.onFailure === undefined || r.hook.onFailure === req.onFailure),
    );
    if (!found) {
      const extra = req.onFailure ? ` with onFailure "${req.onFailure}"` : "";
      errors.push(`hooks/hooks.json: missing registration ${name}${extra}`);
      continue;
    }
    if (!validTimeout(found.hook.timeout)) {
      errors.push(`hooks/hooks.json: ${name} needs a numeric timeout of at most ${MAX_TIMEOUT_SECONDS} seconds`);
    }
    if (req.sync && (found.hook.async !== undefined || found.hook.asyncRewake !== undefined)) {
      errors.push(`hooks/hooks.json: ${name} must not set async or asyncRewake`);
    }
  }
}

function checkRootRefs(ctx) {
  const { root, errors } = ctx;
  for (const dir of RUNTIME_DIRS) {
    for (const file of walk(ctx, join(root, dir))) {
      const rel = toRel(root, file);
      if (rel === "hooks/hooks.json" || !SCAN_EXT.test(file)) continue;
      for (const ref of rootRefs(readFileSync(file, "utf8"))) {
        const problem = fileProblem(ctx, ref);
        if (problem) errors.push(`${rel}: ${ref} ${problem}`);
      }
    }
  }
}

// Reads a component's frontmatter; reports a missing block and returns null.
function readFrontmatter(ctx, file) {
  const fm = frontmatter(readFileSync(file, "utf8"));
  if (fm === null) ctx.errors.push(`${toRel(ctx.root, file)}: no frontmatter block`);
  return fm;
}

// Reads a scalar; reports a syntax problem and returns undefined so callers skip dependent checks.
// A boolean key must hold a raw true or false: a quoted value is a string and is reported.
function scalar(ctx, rel, fm, key) {
  const r = parseScalarField(fm, key);
  if (r.error) {
    ctx.errors.push(`${rel}: ${r.error}`);
    return undefined;
  }
  if (BOOLEAN_KEYS.includes(key) && r.value !== null && (r.quoted || !["true", "false"].includes(r.value))) {
    ctx.errors.push(`${rel}: ${key} must be an unquoted true or false`);
    return undefined;
  }
  return r.value;
}

function sameSet(a, b) {
  return a.length === b.length && new Set(a).size === a.length && a.every((x) => b.includes(x));
}

// Skills: every skills/<dir>/ holds SKILL.md whose name matches the directory and which has a
// description; the skills in REQUIRED_SKILLS exist with their required fields (D13, D14).
// Returns a map of skill name -> parsed facts, used by the agent checks.
function checkSkills(ctx) {
  const { root, errors } = ctx;
  const skills = new Map();
  const dir = join(root, "skills");
  const st = lstatOrNull(dir);
  const names = st && st.isDirectory() ? listOrNull(ctx, dir) : [];
  if (names === null) {
    errors.push("skills: directory cannot be read");
    return skills;
  }
  for (const name of names) {
    const s = lstatOrNull(join(dir, name));
    if (!s || s.isSymbolicLink() || !s.isDirectory()) continue;
    const rel = `skills/${name}/SKILL.md`;
    if (fileProblem(ctx, rel)) {
      errors.push(`skills/${name} has no SKILL.md`);
      continue;
    }
    const fm = readFrontmatter(ctx, join(root, rel));
    if (fm === null) continue;
    if (!SKILL_NAME.test(name)) errors.push(`skills/${name}: directory name is not a valid skill name`);
    const declared = scalar(ctx, rel, fm, "name");
    if (declared === null) errors.push(`${rel}: name is missing`);
    else if (declared !== undefined && declared !== name) {
      errors.push(`${rel}: name "${declared}" does not match its directory "${name}"`);
    }
    const description = scalar(ctx, rel, fm, "description");
    if (description === null || description?.trim() === "") errors.push(`${rel}: description is missing`);
    const fields = {};
    for (const key of ["disable-model-invocation", "user-invocable", "context", "agent", "background"]) {
      fields[key] = scalar(ctx, rel, fm, key);
    }
    skills.set(name, fields);
  }
  for (const [name, req] of Object.entries(REQUIRED_SKILLS)) {
    const rel = `skills/${name}/SKILL.md`;
    const fields = skills.get(name);
    if (!fields) {
      if (!errors.includes(`skills/${name} has no SKILL.md`)) errors.push(`missing skill ${rel}`);
      continue;
    }
    for (const [key, want] of Object.entries(req.fields ?? {})) {
      if (fields[key] !== want) errors.push(`${rel}: ${key} must be "${want}"`);
    }
    if (!req.userOnly && fields["disable-model-invocation"] === "true") {
      errors.push(`${rel}: must stay model-invocable (no disable-model-invocation: true)`);
    }
    if (fields["user-invocable"] === "false") errors.push(`${rel}: must stay user-invocable (no user-invocable: false)`);
  }
  return skills;
}

// Agents: flat files, valid frontmatter, narrow description, no isolation (D13), no fields plugin agents
// ignore, preloads by full name that resolve to model-invocable skills, and the slice-2 roster
// with its exact preloads and tool limits (D6).
function checkAgents(ctx, pluginName, skills) {
  const { root, errors } = ctx;
  const prefix = `${pluginName}:`;
  const found = new Map();
  for (const file of walk(ctx, join(root, "agents")).filter((f) => f.endsWith(".md"))) {
    const rel = toRel(root, file);
    if (rel.split("/").length !== 2) {
      errors.push(`${rel}: agents must be flat (agents/<name>.md); a nested file gets a scoped id such as ${prefix}<dir>:<name>`);
      continue;
    }
    const fm = readFrontmatter(ctx, file);
    if (fm === null) continue;
    const name = scalar(ctx, rel, fm, "name");
    const fileName = basename(file, ".md");
    if (name === null) errors.push(`${rel}: name is missing`);
    else if (name !== undefined) {
      if (!SKILL_NAME.test(name)) errors.push(`${rel}: name "${name}" is not a valid agent name (lowercase, digits, hyphens; no ":")`);
      else if (name !== fileName) errors.push(`${rel}: name "${name}" does not match the file name "${fileName}"`);
      else if (found.has(name)) errors.push(`${rel}: duplicate agent name "${name}"`);
    }
    const description = scalar(ctx, rel, fm, "description");
    if (description === null || description?.trim() === "") errors.push(`${rel}: description is missing`);
    else if (description !== undefined && !AGENT_PHRASE.test(description)) {
      errors.push(`${rel}: description must say the agent is dispatched by the Portolan lead`);
    }
    if (keyLines(fm.split(/\r?\n/), "isolation").length > 0) {
      errors.push(`${rel}: isolation must not be set (cook owns the worktree, D13)`);
    }
    for (const key of IGNORED_AGENT_FIELDS) {
      if (keyLines(fm.split(/\r?\n/), key).length > 0) errors.push(`${rel}: plugin agents ignore ${key}; remove it`);
    }
    const parsedSkills = parseListField(fm, "skills");
    if (parsedSkills.error) errors.push(`${rel}: ${parsedSkills.error}`);
    const preloads = parsedSkills.items ?? [];
    for (const full of preloads) {
      const short = full.startsWith(prefix) ? full.slice(prefix.length) : null;
      if (short === null || !SKILL_NAME.test(short)) {
        errors.push(`${rel}: preloaded skill ${full} is not a full ${prefix}<name> skill name`);
      } else if (fileProblem(ctx, `skills/${short}/SKILL.md`)) {
        errors.push(`${rel}: preloaded skill ${full} does not exist (no skills/${short}/SKILL.md)`);
      } else if (skills.get(short)?.["disable-model-invocation"] === "true") {
        errors.push(`${rel}: preloaded skill ${full} sets disable-model-invocation and cannot be preloaded`);
      }
    }
    const parsedTools = parseListField(fm, "tools", { commaString: true });
    if (parsedTools.error) errors.push(`${rel}: ${parsedTools.error}`);
    const parsedDenied = parseListField(fm, "disallowedTools", { commaString: true });
    if (parsedDenied.error) errors.push(`${rel}: ${parsedDenied.error}`);
    if (name && SKILL_NAME.test(name) && name === fileName && !found.has(name)) {
      found.set(name, { rel, skills: parsedSkills.error ? null : preloads, tools: parsedTools.error ? undefined : parsedTools.items, denied: parsedDenied.error ? undefined : parsedDenied.items });
    }
  }
  for (const [name, req] of Object.entries(REQUIRED_AGENTS)) {
    const agent = found.get(name);
    if (!agent) {
      errors.push(`missing agent agents/${name}.md`);
      continue;
    }
    const want = req.skills.map((s) => `${prefix}${s}`);
    if (agent.skills !== null && !sameSet(agent.skills, want)) {
      errors.push(`${agent.rel}: must preload exactly [${want.join(", ")}]`);
    }
    if (req.tools && agent.tools !== undefined && !(agent.tools && sameSet(agent.tools, req.tools))) {
      errors.push(`${agent.rel}: tools must be exactly ${req.tools.join(", ")}`);
    }
    if (req.disallowedTools) {
      if (agent.denied !== undefined && !(agent.denied && sameSet(agent.denied, req.disallowedTools))) {
        errors.push(`${agent.rel}: disallowedTools must be exactly ${req.disallowedTools.join(", ")}`);
      }
      if (agent.tools) errors.push(`${agent.rel}: tools must not be set (it would drop every tool it does not name)`);
    }
  }
}

// Markdown text without fenced code blocks and inline code spans, where links are examples. A fence
// may be indented (inside a list item) and is closed only by a fence of the same character that is
// at least as long, with nothing after it; an unclosed fence runs to the end of the file.
function proseOnly(text) {
  const kept = [];
  let open = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (open) {
      if (m && m[1][0] === open[0] && m[1].length >= open.length && m[2].trim() === "") open = null;
      continue;
    }
    if (m && !(m[1][0] === "`" && m[2].includes("`"))) {
      open = m[1];
      continue;
    }
    kept.push(line);
  }
  return kept.join("\n").replace(/`[^`\n]*`/g, "");
}

// The targets of inline links and reference-style link definitions in prose.
function linkTargets(text) {
  const prose = proseOnly(text);
  return [...prose.matchAll(MD_LINK)].map((m) => m[1]).concat([...prose.matchAll(MD_LINK_DEF)].map((m) => m[1] ?? m[2]));
}

// Every relative Markdown link (inline or reference-style) in agents, skills and references names a
// regular file inside the root (exact case, no symlink). URLs, in-page anchors and ${...}
// references are skipped; ${CLAUDE_PLUGIN_ROOT} references are checked by checkRootRefs. Paths in
// inline code and HTML are not checked.
function checkLinks(ctx) {
  const { root, errors } = ctx;
  for (const dir of ["agents", "skills", "references"]) {
    for (const file of walk(ctx, join(root, dir)).filter((f) => f.endsWith(".md"))) {
      const rel = toRel(root, file);
      for (const target of linkTargets(readFileSync(file, "utf8"))) {
        if (URL_SCHEME.test(target) || target.startsWith("#") || target.startsWith("$")) continue;
        const path = target.split("#")[0];
        if (path.startsWith("/") || path.startsWith("\\")) {
          errors.push(`${rel}: link ${target} must be relative`);
          continue;
        }
        let decoded;
        try {
          decoded = decodeURIComponent(path);
        } catch {
          errors.push(`${rel}: link ${target} is not a valid path`);
          continue;
        }
        const problem = fileProblem(ctx, toRel(root, resolve(dirname(file), decoded)));
        if (problem) errors.push(`${rel}: link ${target} ${problem}`);
      }
    }
  }
}

// ${CLAUDE_PLUGIN_ROOT} is not expanded inside reference files (D7, D12): they must link
// relatively instead.
function checkReferenceFiles(ctx) {
  const { root, errors } = ctx;
  const files = walk(ctx, join(root, "references")).concat(
    walk(ctx, join(root, "skills")).filter((f) => toRel(root, f).split("/")[2] === "references"),
  );
  for (const file of files.filter((f) => f.endsWith(".md"))) {
    if (readFileSync(file, "utf8").includes("${CLAUDE_PLUGIN_ROOT}")) {
      errors.push(`${toRel(root, file)}: \${CLAUDE_PLUGIN_ROOT} is not expanded in reference files; use a relative link`);
    }
  }
}

// A reference file that nothing links is never read, so it is dead text or a hidden second source of
// truth. Every .md under references/ and skills/<name>/references/ must be named by a
// ${CLAUDE_PLUGIN_ROOT} path or a relative Markdown link in core, agents, skills or another
// reference file (a self-link does not count). The skill index is the declared exception: a
// maintainer lookup that nothing loads. Its own links do not count either, so listing a file in
// the index never hides an orphan. Only direct links are counted: two references that link only
// each other both pass.
const UNLINKED_REFERENCE_EXCEPTIONS = ["references/skill-index.md"];

function checkOrphanReferences(ctx) {
  const { root, errors } = ctx;
  const referenceFiles = walk(ctx, join(root, "references"))
    .concat(walk(ctx, join(root, "skills")).filter((f) => toRel(root, f).split("/")[2] === "references"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => toRel(root, f));
  const linked = new Set();
  for (const dir of ["core", "agents", "skills", "references"]) {
    for (const file of walk(ctx, join(root, dir)).filter((f) => f.endsWith(".md"))) {
      const rel = toRel(root, file);
      if (UNLINKED_REFERENCE_EXCEPTIONS.includes(rel)) continue;
      const text = readFileSync(file, "utf8");
      const targets = rootRefs(text);
      for (const target of linkTargets(text)) {
        if (URL_SCHEME.test(target) || target.startsWith("#") || target.startsWith("$")) continue;
        try {
          targets.push(toRel(root, resolve(dirname(file), decodeURIComponent(target.split("#")[0]))));
        } catch {
          // An undecodable link is reported by checkLinks.
        }
      }
      for (const target of targets) if (target !== rel) linked.add(target);
    }
  }
  for (const rel of referenceFiles) {
    if (!UNLINKED_REFERENCE_EXCEPTIONS.includes(rel) && !linked.has(rel)) {
      errors.push(`${rel}: no core, agent, skill or other reference links this file`);
    }
  }
}

// `readdir` is injectable so tests can simulate a directory that cannot be listed.
export function checkPlugin(root, { readdir = readdirSync } = {}) {
  const errors = [];
  const ctx = { root, errors, readdir };
  const readJson = (rel) => {
    try {
      return JSON.parse(readFileSync(join(root, rel), "utf8"));
    } catch {
      errors.push(`${rel}: missing or not valid JSON`);
      return null;
    }
  };

  // 1. Marketplace, entry and manifest names agree.
  const plugin = readJson(".claude-plugin/plugin.json");
  const market = readJson(".claude-plugin/marketplace.json");
  if (plugin && market) {
    const entry = (Array.isArray(market.plugins) ? market.plugins : []).find((p) => p?.source === "./");
    if (!entry) errors.push('marketplace.json: no plugin entry with source "./"');
    else if (entry.name !== plugin.name) errors.push(`name mismatch: entry "${entry.name}" vs plugin.json "${plugin.name}"`);
    if (market.name !== plugin.name) errors.push(`name mismatch: marketplace "${market.name}" vs plugin.json "${plugin.name}"`);
  }

  // 2. hooks.json exists, registers the four slice-1 hooks (with timeouts), and every target is
  //    a regular file inside the plugin root, exact case, with no symlink on the way.
  checkHooks(ctx);

  // 3. Every ${CLAUDE_PLUGIN_ROOT}/path in runtime Markdown and JSON is a regular file
  //    inside the root, exact case, with no symlink on the way.
  checkRootRefs(ctx);

  // 4. Skill frontmatter and the v0.1 skill set.
  const skills = checkSkills(ctx);

  // 5. Agent frontmatter, preloads and the slice-2 roster.
  if (plugin) checkAgents(ctx, plugin.name, skills);

  // 6. Relative Markdown links resolve; reference files do not use ${CLAUDE_PLUGIN_ROOT}.
  checkLinks(ctx);
  checkReferenceFiles(ctx);

  // 7. Every reference file is linked from somewhere that loads it, except the skill index.
  checkOrphanReferences(ctx);

  return errors;
}

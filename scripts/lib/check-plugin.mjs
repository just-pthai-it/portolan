// scripts/lib/check-plugin.mjs
// Custom checks that `claude plugin validate` does not do (decision D10).
// Only runtime directories are scanned; symlinks are skipped (lstat, never followed), and a
// directory that cannot be listed is reported.
// Hook targets and ${CLAUDE_PLUGIN_ROOT} references must be regular files inside the root,
// no path component beneath the root may be a symlink (each component is lstat-ed), and each
// component must appear in its parent's listing with the exact letter case, so a wrong-case
// reference fails on case-insensitive file systems too.
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { stripBom } from "../../hooks/lib/io.mjs";

const RUNTIME_DIRS = ["hooks", "core", "agents", "skills", "references", ".claude-plugin"];
const ROOT_REF = /\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"'`)\]]+)/g;
const ROOT_ARG = /^\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)$/;
// Prose punctuation and Markdown emphasis after a reference are not part of the path.
const TRAILING_PUNCTUATION = /[.,;:!?*>)]+$/;
const SCAN_EXT = /\.(md|json)$/;
const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const BARE_ITEM = /^[A-Za-z0-9_.:-]+$/;
const MAX_TIMEOUT_SECONDS = 30;

// The registrations slice 1 must ship (decision D3). Each also needs a numeric timeout of at
// most MAX_TIMEOUT_SECONDS; privacy-block must not run asynchronously.
const REQUIRED_HOOKS = [
  { event: "SessionStart", matcher: "startup|resume|clear|compact", script: "hooks/session-start.mjs" },
  { event: "SubagentStart", matcher: "^portolan:", script: "hooks/subagent-start.mjs" },
  { event: "PreToolUse", matcher: "Read|Grep", script: "hooks/privacy-block.mjs", onFailure: "block", sync: true },
  { event: "PreToolUse", matcher: "Grep|Glob", script: "hooks/scout-block.mjs", onFailure: "continue" },
];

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

function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(stripBom(text));
  return m ? m[1] : "";
}

function unquote(item) {
  const m = /^"([^"]*)"$/.exec(item) ?? /^'([^']*)'$/.exec(item);
  if (m) return m[1];
  return BARE_ITEM.test(item) ? item : null;
}

// Supported `skills:` syntax (the documented project subset):
//   skills: [a, b]        inline list; items may be wrapped in single or double quotes
//   skills:               block list; one "- item" per line (indented or not)
//     - a
// Anything else under `skills:` is unsupported and reported, never ignored.
export function parseSkillsField(fm) {
  const lines = fm.split(/\r?\n/);
  const at = lines.findIndex((l) => /^skills\s*:/.test(l));
  if (at === -1) return { skills: [] };
  const rest = lines[at].replace(/^skills\s*:/, "").trim();
  const unsupported = { error: "unsupported skills: syntax (use [a, b] or a block list of - a)" };

  if (rest !== "") {
    const m = /^\[(.*)\]$/.exec(rest);
    if (!m) return unsupported;
    if (m[1].trim() === "") return { skills: [] };
    const skills = [];
    for (const raw of m[1].split(",")) {
      const value = unquote(raw.trim());
      if (value === null) return unsupported;
      skills.push(value);
    }
    if (at + 1 < lines.length && /^\s+\S/.test(lines[at + 1])) return unsupported;
    return { skills };
  }

  const skills = [];
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i];
    const item = /^\s*-\s+(.*?)\s*$/.exec(line);
    if (item) {
      const value = unquote(item[1]);
      if (value === null) return unsupported;
      skills.push(value);
      continue;
    }
    if (/^\S/.test(line)) break; // next top-level key
    return unsupported; // blank or indented non-item line
  }
  if (skills.length === 0) return unsupported;
  return { skills };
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

function checkAgents(ctx, pluginName) {
  const { root, errors } = ctx;
  for (const file of walk(ctx, join(root, "agents")).filter((f) => f.endsWith(".md"))) {
    const rel = toRel(root, file);
    const parsed = parseSkillsField(frontmatter(readFileSync(file, "utf8")));
    if (parsed.error) {
      errors.push(`${rel}: ${parsed.error}`);
      continue;
    }
    for (const full of parsed.skills) {
      const prefix = `${pluginName}:`;
      const short = full.startsWith(prefix) ? full.slice(prefix.length) : null;
      if (short === null || !SKILL_NAME.test(short)) {
        errors.push(`${rel}: preloaded skill ${full} is not a full ${prefix}<name> skill name`);
      } else if (fileProblem(ctx, `skills/${short}/SKILL.md`)) {
        errors.push(`${rel}: preloaded skill ${full} does not exist (no skills/${short}/SKILL.md)`);
      }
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

  // 4. Every preloaded skill exists as skills/<name>/SKILL.md.
  if (plugin) checkAgents(ctx, plugin.name);

  return errors;
}

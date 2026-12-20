// scripts/lib/check-plugin.mjs
// Custom checks that `claude plugin validate` does not do (decision D10).
// Only runtime directories are scanned; symlinks are skipped (lstat, never followed).
// Hook targets and ${CLAUDE_PLUGIN_ROOT} references must be regular files inside the root,
// and no path component beneath the root may be a symlink (each component is lstat-ed).
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

const RUNTIME_DIRS = ["hooks", "core", "agents", "skills", "references", ".claude-plugin"];
const ROOT_REF = /\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"'`)\]]+)/g;
const ROOT_ARG = /^\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)$/;
const SCAN_EXT = /\.(md|json)$/;
const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const BARE_ITEM = /^[A-Za-z0-9_.:-]+$/;

// The registrations slice 1 must ship (decision D3).
const REQUIRED_HOOKS = [
  { event: "SessionStart", matcher: "startup|resume|clear|compact", script: "hooks/session-start.mjs" },
  { event: "SubagentStart", matcher: "^portolan:", script: "hooks/subagent-start.mjs" },
  { event: "PreToolUse", matcher: "Read|Grep", script: "hooks/privacy-block.mjs", onFailure: "block" },
  { event: "PreToolUse", matcher: "Read|Grep|Glob", script: "hooks/scout-block.mjs", onFailure: "continue" },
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

function insideRoot(root, rel) {
  const r = relative(root, resolve(root, rel));
  return r !== "" && r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r);
}

function walk(dir, out = []) {
  const st = lstatOrNull(dir);
  if (!st || !st.isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = lstatOrNull(p);
    if (!s || s.isSymbolicLink()) continue;
    if (s.isDirectory()) walk(p, out);
    else if (s.isFile()) out.push(p);
  }
  return out;
}

function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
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

// Returns null when rel names a regular file inside root reached without any symlink,
// otherwise a short problem description.
function fileProblem(root, rel) {
  if (!insideRoot(root, rel)) return "points outside the plugin root";
  const parts = relative(root, resolve(root, rel)).split(sep);
  let current = root;
  for (let i = 0; i < parts.length; i++) {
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

function checkHooks(root, errors) {
  const problem = fileProblem(root, "hooks/hooks.json");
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
        if (hook?.type !== "command" || hook.args === undefined) return;
        const where = `hooks/hooks.json ${event}[${gi}].hooks[${hi}]`;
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
          const problem = fileProblem(root, rel);
          if (problem) errors.push(`${where}: ${rel} ${problem}`);
          registered.push({ event, matcher: group.matcher, command: hook.command, onFailure: hook.onFailure, rel });
        }
      });
    });
  }
  for (const req of REQUIRED_HOOKS) {
    const found = registered.some(
      (r) =>
        r.event === req.event &&
        r.matcher === req.matcher &&
        r.command === "node" &&
        r.rel === req.script &&
        (req.onFailure === undefined || r.onFailure === req.onFailure),
    );
    if (!found) {
      const extra = req.onFailure ? ` with onFailure "${req.onFailure}"` : "";
      errors.push(`hooks/hooks.json: missing registration ${req.event} "${req.matcher}" -> ${req.script}${extra}`);
    }
  }
}

function checkRootRefs(root, errors) {
  for (const dir of RUNTIME_DIRS) {
    for (const file of walk(join(root, dir))) {
      const rel = relative(root, file).split(sep).join("/");
      if (rel === "hooks/hooks.json" || !SCAN_EXT.test(file)) continue;
      for (const m of readFileSync(file, "utf8").matchAll(ROOT_REF)) {
        const problem = fileProblem(root, m[1]);
        if (problem) errors.push(`${rel}: ${m[1]} ${problem}`);
      }
    }
  }
}

function checkAgents(root, pluginName, errors) {
  const agentsDir = join(root, "agents");
  for (const file of walk(agentsDir).filter((f) => f.endsWith(".md"))) {
    const rel = relative(root, file).split(sep).join("/");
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
      } else if (fileProblem(root, `skills/${short}/SKILL.md`)) {
        errors.push(`${rel}: preloaded skill ${full} does not exist (no skills/${short}/SKILL.md)`);
      }
    }
  }
}

export function checkPlugin(root) {
  const errors = [];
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

  // 2. hooks.json exists, registers the four slice-1 hooks, and every target is a regular
  //    file inside the plugin root with no symlink on the way.
  checkHooks(root, errors);

  // 3. Every ${CLAUDE_PLUGIN_ROOT}/path in runtime Markdown and JSON is a regular file
  //    inside the root with no symlink on the way.
  checkRootRefs(root, errors);

  // 4. Every preloaded skill exists as skills/<name>/SKILL.md.
  if (plugin) checkAgents(root, plugin.name, errors);

  return errors;
}

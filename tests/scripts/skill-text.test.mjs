// tests/scripts/skill-text.test.mjs
// Claude Code substitutes skill arguments into a skill's text before the model reads it: `$N`
// is the N-th argument (0-based). A single backslash before the token (`\$1`) is the documented
// escape; a doubled backslash still expands. No skill needs a numbered token today; any that is added
// must carry exactly one escaping backslash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Returns the numbered tokens that skill-argument substitution would still expand: `$<digit>`
// or `${<digit>` not preceded by exactly one backslash, each as "line:column".
function unescapedTokens(text) {
  const hits = [];
  text.split(/\r?\n/).forEach((line, i) => {
    for (const m of line.matchAll(/\$\{?\d/g)) {
      let slashes = 0;
      while (m.index - slashes - 1 >= 0 && line[m.index - slashes - 1] === "\\") slashes++;
      if (slashes !== 1) hits.push(`${i + 1}:${m.index + 1}`);
    }
  });
  return hits;
}

test("the substitution check accepts only a single escaping backslash", () => {
  assert.deepEqual(unescapedTokens("'\\$1***@'"), []);
  assert.deepEqual(unescapedTokens("'$1***@'"), ["1:2"]);
  assert.deepEqual(unescapedTokens("'${1}***@'"), ["1:2"]);
  assert.deepEqual(unescapedTokens("'\\\\$1***@'"), ["1:4"]);
  assert.deepEqual(unescapedTokens("'$+***@'"), []);
  assert.deepEqual(unescapedTokens("$ARGUMENTS, $u, $LASTEXITCODE and ${CLAUDE_PLUGIN_ROOT}"), []);
});

test("no skill holds a numbered token that skill arguments would replace", () => {
  for (const name of readdirSync(join(root, "skills"))) {
    const hits = unescapedTokens(readFileSync(join(root, "skills", name, "SKILL.md"), "utf8"));
    assert.deepEqual(hits, [], `skills/${name}/SKILL.md: escape each $N as \\$N`);
  }
});

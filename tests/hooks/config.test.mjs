// tests/hooks/config.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isEnabled } from "../../hooks/lib/config.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const readJson = (...parts) => JSON.parse(readFileSync(join(root, ...parts), "utf8"));

const VARIABLES = {
  "session-start": "CLAUDE_PLUGIN_OPTION_SESSION_START",
  "subagent-start": "CLAUDE_PLUGIN_OPTION_SUBAGENT_START",
  "scout-block": "CLAUDE_PLUGIN_OPTION_SCOUT_BLOCK",
  "privacy-block": "CLAUDE_PLUGIN_OPTION_PRIVACY_BLOCK",
  "feedback-mode": "CLAUDE_PLUGIN_OPTION_FEEDBACK_MODE",
};
const OFF_BY_DEFAULT = ["privacy-block", "feedback-mode"];
const OTHER_VALUES = ["", "0", "1", "TRUE", "True", "FALSE", "False", " true", "false ", "null"];

for (const [name, variable] of Object.entries(VARIABLES)) {
  const byDefault = !OFF_BY_DEFAULT.includes(name);

  test(`${name}: ${byDefault ? "on" : "off"} when the option was never saved`, () => {
    assert.equal(isEnabled(name, {}), byDefault);
  });

  test(`${name}: exactly "true" is on, exactly "false" is off`, () => {
    assert.equal(isEnabled(name, { [variable]: "true" }), true);
    assert.equal(isEnabled(name, { [variable]: "false" }), false);
  });

  test(`${name}: any other value keeps the default`, () => {
    for (const value of OTHER_VALUES) {
      assert.equal(isEnabled(name, { [variable]: value }), byDefault, JSON.stringify(value));
    }
  });

  test(`${name}: another switch's option changes nothing`, () => {
    const others = Object.values(VARIABLES).filter((v) => v !== variable);
    const env = Object.fromEntries(others.map((v) => [v, String(!byDefault)]));
    assert.equal(isEnabled(name, env), byDefault);
  });
}

test("the manifest offers one boolean option per registered hook and for feedback mode, with the code's default", () => {
  const { userConfig } = readJson(".claude-plugin", "plugin.json");
  const { hooks } = readJson("hooks", "hooks.json");
  const names = Object.values(hooks)
    .flat()
    .flatMap((group) => group.hooks)
    .map((hook) => basename(hook.args[0], ".mjs"))
    .concat("feedback-mode");
  assert.deepEqual(Object.keys(userConfig).sort(), names.map((name) => name.replaceAll("-", "_")).sort());
  for (const name of names) {
    const option = userConfig[name.replaceAll("-", "_")];
    assert.equal(option.type, "boolean", name);
    assert.notEqual(option.required, true, name);
    assert.equal(option.default, isEnabled(name, {}), name);
  }
});

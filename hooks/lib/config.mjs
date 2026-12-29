// hooks/lib/config.mjs
// Per-hook on/off and feedback mode (decision D4): the plugin's options, declared as userConfig in plugin.json.
// Claude Code passes an option the user saved as CLAUDE_PLUGIN_OPTION_<KEY>, "true" or "false", and
// passes nothing for one never saved, whatever the manifest's default is. So the defaults live here
// too; a test keeps both the same, so a version that did pass the default would change nothing.
// Only privacy-block and feedback-mode are off by default.
const OFF_BY_DEFAULT = ["privacy-block", "feedback-mode"];

export function isEnabled(name, env = process.env) {
  const value = env[`CLAUDE_PLUGIN_OPTION_${name.replaceAll("-", "_").toUpperCase()}`];
  return OFF_BY_DEFAULT.includes(name) ? value === "true" : value !== "false";
}

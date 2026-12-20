// tests/hooks/config.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix, win32 } from "node:path";
import { configPath, isEnabled, safeHomedir } from "../../hooks/lib/config.mjs";

const dirs = [];
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "portolan-config-"));
  dirs.push(dir);
  return dir;
}

function withConfig(content) {
  const file = join(tempDir(), "portolan.json");
  if (content !== undefined) writeFileSync(file, content);
  return file;
}

test("configPath prefers an absolute CLAUDE_CONFIG_DIR (posix)", () => {
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "/x/cfg" }, "/home/u", posix), "/x/cfg/portolan.json");
});

test("configPath falls back to <home>/.claude (posix)", () => {
  assert.equal(configPath({}, "/home/u", posix), "/home/u/.claude/portolan.json");
});

test("configPath ignores a relative CLAUDE_CONFIG_DIR (posix)", () => {
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "relative/cfg" }, "/home/u", posix), "/home/u/.claude/portolan.json");
});

test("configPath ignores an empty CLAUDE_CONFIG_DIR (posix)", () => {
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "" }, "/home/u", posix), "/home/u/.claude/portolan.json");
});

test("configPath honors a fully qualified Windows CLAUDE_CONFIG_DIR (win32)", () => {
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "D:\\cfg" }, "C:\\Users\\u", win32), "D:\\cfg\\portolan.json");
  assert.equal(
    configPath({ CLAUDE_CONFIG_DIR: "\\\\server\\share\\cfg" }, "C:\\Users\\u", win32),
    "\\\\server\\share\\cfg\\portolan.json",
  );
});

test("configPath ignores a drive-less CLAUDE_CONFIG_DIR (win32)", () => {
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "/x/cfg" }, "C:\\Users\\u", win32), "C:\\Users\\u\\.claude\\portolan.json");
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "C:cfg" }, "C:\\Users\\u", win32), "C:\\Users\\u\\.claude\\portolan.json");
});

test("configPath is null when home is not fully qualified and no override applies", () => {
  assert.equal(configPath({}, "", posix), null);
  assert.equal(configPath({}, "rel", posix), null);
  assert.equal(configPath({}, "", win32), null);
  assert.equal(configPath({}, "\\Users\\u", win32), null);
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "/x/cfg" }, "", posix), "/x/cfg/portolan.json");
});

test("a throwing home provider counts as a missing home", () => {
  const throwing = () => {
    throw new Error("no home");
  };
  assert.equal(safeHomedir(throwing), "");
  assert.equal(configPath({}, safeHomedir(throwing), posix), null);
  assert.equal(configPath({ CLAUDE_CONFIG_DIR: "/x/cfg" }, safeHomedir(throwing), posix), "/x/cfg/portolan.json");
});

test("null config path: enabled", () => {
  assert.equal(isEnabled("scout-block", { path: null }), true);
});

test("missing file: enabled", () => {
  assert.equal(isEnabled("scout-block", { path: withConfig(undefined) }), true);
});

test("malformed file: enabled", () => {
  assert.equal(isEnabled("privacy-block", { path: withConfig("{oops") }), true);
});

test("unreadable path (a directory): enabled", () => {
  const asDir = join(tempDir(), "portolan.json");
  mkdirSync(asDir);
  assert.equal(isEnabled("privacy-block", { path: asDir }), true);
});

test("exact false: disabled", () => {
  const path = withConfig('{"hooks":{"scout-block":false}}');
  assert.equal(isEnabled("scout-block", { path }), false);
});

test("other hooks stay enabled when one is disabled", () => {
  const path = withConfig('{"hooks":{"scout-block":false}}');
  assert.equal(isEnabled("privacy-block", { path }), true);
});

test('string "false", null, 0: enabled', () => {
  for (const v of ['"false"', "null", "0"]) {
    const path = withConfig(`{"hooks":{"scout-block":${v}}}`);
    assert.equal(isEnabled("scout-block", { path }), true, v);
  }
});

test("true and unknown keys: enabled", () => {
  const path = withConfig('{"hooks":{"scout-block":true},"other":1}');
  assert.equal(isEnabled("scout-block", { path }), true);
});

test("hooks not an object: enabled", () => {
  const path = withConfig('{"hooks":false}');
  assert.equal(isEnabled("scout-block", { path }), true);
});

test('top-level null, top-level [] and "hooks": []: enabled', () => {
  for (const v of ["null", "[]", '{"hooks":[]}']) {
    assert.equal(isEnabled("scout-block", { path: withConfig(v) }), true, v);
  }
});

test("a leading UTF-8 BOM is ignored", () => {
  const path = withConfig('\uFEFF{"hooks":{"scout-block":false}}');
  assert.equal(isEnabled("scout-block", { path }), false);
});

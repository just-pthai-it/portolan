// tests/hooks/io.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { parseInput, formatOutput, isPlainObject, readStdinIfPiped } from "../../hooks/lib/io.mjs";

test("parseInput parses a JSON object", () => {
  assert.deepEqual(parseInput('{"a":1}'), { ok: true, value: { a: 1 } });
});

test("parseInput rejects empty input", () => {
  assert.equal(parseInput("").ok, false);
  assert.equal(parseInput("  \n").ok, false);
});

test("parseInput rejects invalid JSON", () => {
  assert.equal(parseInput("{not json").ok, false);
});

test("parseInput rejects non-object JSON", () => {
  assert.equal(parseInput("[1,2]").ok, false);
  assert.equal(parseInput("42").ok, false);
  assert.equal(parseInput("null").ok, false);
});

test("isPlainObject accepts objects only", () => {
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject("x"), false);
});

test("parseInput strips a leading UTF-8 BOM", () => {
  assert.deepEqual(parseInput('\uFEFF{"a":1}'), { ok: true, value: { a: 1 } });
});

test("formatOutput returns one line of JSON", () => {
  const out = formatOutput({ x: "é" });
  assert.equal(out, '{"x":"é"}\n');
});

test("formatOutput rejects anything but a plain object", () => {
  for (const v of [undefined, null, [], "x", 42, true]) {
    assert.throws(() => formatOutput(v), TypeError, String(v));
  }
});

test("readStdinIfPiped never reads an interactive terminal", async () => {
  const tty = {
    isTTY: true,
    [Symbol.asyncIterator]() {
      throw new Error("a terminal must not be read");
    },
  };
  assert.equal(await readStdinIfPiped(tty), "");
});

test("readStdinIfPiped drains piped input", async () => {
  assert.equal(await readStdinIfPiped(Readable.from([Buffer.from('{"a":'), Buffer.from("1}")])), '{"a":1}');
});

// hooks/lib/io.mjs
// Claude Code hook I/O: stdin carries one JSON object; stdout must carry only valid JSON.

export function parseInput(text) {
  if (typeof text !== "string" || text.trim() === "") {
    return { ok: false, error: "empty stdin" };
  }
  try {
    const value = JSON.parse(stripBom(text));
    if (!isPlainObject(value)) {
      return { ok: false, error: "stdin is not a JSON object" };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, error: "stdin is not valid JSON" };
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// A leading UTF-8 byte order mark is not valid JSON; some Windows tools write one.
export function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function formatOutput(obj) {
  if (!isPlainObject(obj)) throw new TypeError("formatOutput expects a plain object");
  return JSON.stringify(obj) + "\n";
}

export async function readStdin(stream = process.stdin) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

// For hooks that do not need their input. An interactive terminal is never read (it would wait
// for a person); piped stdin is drained, and the hook's timeout in hooks.json bounds a stalled writer.
export async function readStdinIfPiped(stream = process.stdin) {
  return stream.isTTY ? "" : readStdin(stream);
}

export function writeOutput(obj) {
  process.stdout.write(formatOutput(obj));
}

// Diagnostics go to stderr only. Pass fixed messages; never file contents, paths or command text.
export function diag(message) {
  process.stderr.write(`portolan: ${message}\n`);
}

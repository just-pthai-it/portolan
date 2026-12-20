// hooks/lib/io.mjs
// Claude Code hook I/O: stdin carries one JSON object; stdout must carry only valid JSON.

export function parseInput(text) {
  if (typeof text !== "string" || text.trim() === "") {
    return { ok: false, error: "empty stdin" };
  }
  try {
    const value = JSON.parse(text);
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

export function formatOutput(obj) {
  return JSON.stringify(obj) + "\n";
}

export async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export function writeOutput(obj) {
  process.stdout.write(formatOutput(obj));
}

// Diagnostics go to stderr only. Pass fixed messages; never file contents, paths or command text.
export function diag(message) {
  process.stderr.write(`portolan: ${message}\n`);
}

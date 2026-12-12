// LLM provider layer. Every AI step (Analyze, AI write) goes through generate(), which picks one of:
//
//   claude-code   the user's installed Claude Code CLI (`claude -p`), signed in with their own
//                 Claude plan. Images and JSON Schema are passed natively (stream-json + --json-schema).
//   cursor-agent  the user's installed Cursor Agent CLI (`cursor-agent -p`). It has no schema flag, so
//                 the schema goes in the prompt, images are written to a temp folder for it to read,
//                 and the reply is validated with zod (one retry with the errors).
//   api-key       the Anthropic API with the key from the OS keychain / ANTHROPIC_API_KEY.
//
// "auto" (the default) tries them in that order, skipping ones that are not installed or not signed in,
// and falls through to the next one if a call fails. The API key is the last resort.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const MODEL = process.env.STUDIO_MODEL || "claude-opus-5-5";
export const ORDER = ["claude-code", "cursor-agent", "api-key"];
export const LABELS = { "claude-code": "Claude Code", "cursor-agent": "Cursor Agent", "api-key": "Anthropic API key" };
const TIMEOUT_MS = Number(process.env.STUDIO_LLM_TIMEOUT_MS || 15 * 60_000);
const isWin = process.platform === "win32";

// ---- process helpers ---------------------------------------------------------------------

/** Run a command, feed `input` on stdin, collect stdout/stderr. Never throws on non-zero exit. */
export function run(cmd, args, { input, cwd, env, timeout = 20_000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { cwd, env: env ?? process.env, stdio: ["pipe", "pipe", "pipe"], shell: isWin && /\.(cmd|bat)$/i.test(cmd) });
    } catch (e) {
      return resolve({ code: -1, stdout: "", stderr: String(e?.message ?? e) });
    }
    let stdout = "", stderr = "", done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    const timer = setTimeout(() => { child.kill(); finish({ code: -1, stdout, stderr: stderr + `\ntimed out after ${timeout} ms` }); }, timeout);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => finish({ code: -1, stdout, stderr: String(e?.message ?? e) }));
    child.on("close", (code) => finish({ code, stdout, stderr }));
    child.stdin.on("error", () => {});
    if (input != null) child.stdin.end(input); else child.stdin.end();
  });
}

/**
 * Apps launched from the Dock/Finder do not get the shell PATH, so `claude` installed in
 * ~/.local/bin or Homebrew is invisible. Look in PATH, the usual install folders, then ask the login shell.
 */
const binCache = new Map();
export async function findBin(names, envOverride) {
  if (envOverride && process.env[envOverride]) return existsSync(process.env[envOverride]) ? process.env[envOverride] : null;
  const key = names.join(",");
  if (binCache.has(key)) return binCache.get(key);
  const home = os.homedir();
  const dirs = [
    ...(process.env.PATH || "").split(path.delimiter),
    path.join(home, ".local", "bin"), path.join(home, ".claude", "local"), path.join(home, ".cursor", "bin"),
    path.join(home, ".npm-global", "bin"), path.join(home, ".bun", "bin"), path.join(home, ".volta", "bin"),
    "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin",
    ...(isWin ? [path.join(process.env.APPDATA || "", "npm"), path.join(process.env.LOCALAPPDATA || "", "Programs", "cursor-agent")] : []),
  ].filter(Boolean);
  const exts = isWin ? [".exe", ".cmd", ".bat", ""] : [""];
  let found = null;
  outer: for (const n of names) for (const d of dirs) for (const e of exts) {
    const p = path.join(d, n + e);
    if (existsSync(p)) { found = p; break outer; }
  }
  if (!found && !isWin) {
    const shell = process.env.SHELL || "/bin/zsh";
    for (const n of names) {
      const r = await run(shell, ["-lic", `command -v ${n}`], { timeout: 6000 });
      const line = r.stdout.split("\n").map((s) => s.trim()).reverse().find((s) => s.startsWith("/"));
      if (line && existsSync(line)) { found = line; break; }
    }
  }
  binCache.set(key, found);
  return found;
}

// ---- detection ---------------------------------------------------------------------------

async function detectClaudeCode() {
  const bin = await findBin(["claude"], "STUDIO_CLAUDE_BIN");
  if (!bin) return { id: "claude-code", installed: false, available: false, detail: "Chưa cài Claude Code (claude)" };
  const v = await run(bin, ["--version"]);
  const version = v.stdout.trim().split("\n")[0] || null;
  const st = await run(bin, ["auth", "status"]);
  let signedIn = null, method = null;
  try { const j = JSON.parse(st.stdout); signedIn = !!j.loggedIn; method = j.authMethod ?? null; } catch { signedIn = st.code === 0 ? true : null; }
  // signedIn === null: old CLI without `auth status`; let generate() find out.
  return {
    id: "claude-code", installed: true, path: bin, version, signedIn, authMethod: method,
    available: signedIn !== false,
    detail: signedIn === false ? "Đã cài nhưng chưa đăng nhập: chạy `claude` rồi /login" : `Đã đăng nhập${method ? ` (${method})` : ""}`,
  };
}

async function detectCursor() {
  let bin = await findBin(["cursor-agent"], "STUDIO_CURSOR_BIN");
  if (!bin) {
    // Newer installers also ship it as `agent`; only accept that if it says it is Cursor's.
    const alt = await findBin(["agent"]);
    if (alt) { const h = await run(alt, ["--help"]); if (/cursor/i.test(h.stdout + h.stderr)) bin = alt; }
  }
  if (!bin) return { id: "cursor-agent", installed: false, available: false, detail: "Chưa cài Cursor Agent (cursor-agent)" };
  const v = await run(bin, ["--version"]);
  const st = await run(bin, ["status"]);
  const text = (st.stdout + st.stderr).replace(/\x1b\[[0-9;]*m/g, "");
  let signedIn = null;
  if (/not (logged|signed) in|login required|please log ?in|unauthenticated/i.test(text)) signedIn = false;
  else if (st.code === 0 && /logged in|signed in|authenticated|@/i.test(text)) signedIn = true;
  if (process.env.CURSOR_API_KEY) signedIn = true;
  return {
    id: "cursor-agent", installed: true, path: bin, version: v.stdout.trim().split("\n")[0] || null, signedIn,
    available: signedIn !== false,
    detail: signedIn === false ? "Đã cài nhưng chưa đăng nhập: chạy `cursor-agent login`" : "Đã cài" + (signedIn ? ", đã đăng nhập" : ""),
  };
}

function detectApiKey(apiKey) {
  const has = !!(apiKey || process.env.ANTHROPIC_API_KEY);
  return { id: "api-key", installed: true, signedIn: has, available: has, detail: has ? "Có API key" : "Chưa có API key" };
}

let detectCache = null; // { at, cli: [claude, cursor] }

/** Forget detected binaries and sign-in state (tests, or after the user installs/signs in). */
export function resetDetection() { detectCache = null; binCache.clear(); }

/** What is usable on this machine, and which provider a call would use right now. */
export async function detect({ apiKey, provider = "auto", refresh = false } = {}) {
  if (refresh) binCache.clear();
  if (refresh || !detectCache || Date.now() - detectCache.at > 60_000) {
    detectCache = { at: Date.now(), cli: await Promise.all([detectClaudeCode(), detectCursor()]) };
  }
  const providers = [...detectCache.cli, detectApiKey(apiKey)].map((p) => ({ ...p, label: LABELS[p.id] }));
  const candidates = candidatesFor(provider, providers);
  return { preference: provider, order: ORDER, providers, active: candidates[0] ?? null };
}

function candidatesFor(provider, providers) {
  if (provider && provider !== "auto") {
    if (!ORDER.includes(provider)) throw new Error(`unknown LLM provider "${provider}"`);
    return [provider];
  }
  return ORDER.filter((id) => providers.find((p) => p.id === id)?.available);
}

// ---- generate ------------------------------------------------------------------------------

/**
 * One structured call. `content` is Anthropic-style user content (text + base64 image blocks),
 * `schema` a zod schema. Returns { data, usage, model, provider, attempts }.
 */
export async function generate({ provider = "auto", apiKey, system, content, schema, effort = "medium", maxTokens = 16000 }) {
  const { providers } = await detect({ apiKey, provider });
  const ids = candidatesFor(provider, providers);
  if (!ids.length) {
    throw new Error("Không có LLM nào dùng được: cài và đăng nhập Claude Code (`claude`) hoặc Cursor Agent (`cursor-agent`), hoặc nhập Anthropic API key.");
  }
  const errors = [];
  for (const id of ids) {
    try {
      const r = await IMPL[id]({ apiKey, system, content, schema, effort, maxTokens, bin: providers.find((p) => p.id === id)?.path });
      return { ...r, provider: id, attempts: errors };
    } catch (e) {
      errors.push({ provider: id, error: String(e?.message ?? e).slice(0, 2000) });
      if (detectCache && id !== "api-key") detectCache.at = 0; // re-check sign-in next time
    }
  }
  throw new Error(errors.map((e) => `${LABELS[e.provider]}: ${e.error}`).join("\n"));
}

/** zod schema -> the JSON Schema the API would get (same transform as the SDK helper). */
export function jsonSchemaOf(schema) {
  return betaZodOutputFormat(schema).schema;
}

function validate(schema, value) {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issues = r.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
  const err = new Error(`output does not match the schema: ${issues}`);
  err.issues = issues;
  throw err;
}

async function tempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), `studio-${prefix}-`));
}

// api-key: the original code path, unchanged in behaviour.
async function viaApiKey({ apiKey, system, content, schema, effort, maxTokens }) {
  const client = new Anthropic(apiKey ? { apiKey } : {});
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    thinking: { type: "adaptive" },
    output_config: { effort, format: betaZodOutputFormat(schema) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal") throw new Error(`Claude declined: ${JSON.stringify(response.stop_details)}`);
  if (response.stop_reason === "max_tokens") throw new Error("Output hit max_tokens; raise it or shrink the schema");
  if (!response.parsed_output) throw new Error("Claude returned no parseable JSON");
  return { data: response.parsed_output, usage: response.usage, model: response.model };
}

/** Parse NDJSON / JSON CLI output and return the last `type: "result"` object (or the single object). */
export function resultEvent(stdout) {
  const t = stdout.trim();
  try { const j = JSON.parse(t); if (j && !Array.isArray(j)) return { result: j, events: [j] }; if (Array.isArray(j)) return { result: [...j].reverse().find((e) => e?.type === "result"), events: j }; } catch {}
  const events = t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return { result: [...events].reverse().find((e) => e.type === "result"), events };
}

// claude-code: `claude -p` with stream-json input, so the exact same content blocks (images included)
// reach Claude, and --json-schema so the CLI validates the output.
async function viaClaudeCode({ system, content, schema, effort, bin }) {
  if (!bin) throw new Error("claude CLI not found");
  const cwd = await tempDir("claude");
  try {
    await fs.writeFile(path.join(cwd, "system.md"), system);
    const args = [
      "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
      "--json-schema", JSON.stringify(jsonSchemaOf(schema)),
      "--system-prompt-file", path.join(cwd, "system.md"),
      "--tools", "",                 // pure generation: no file, shell or web tools
      "--strict-mcp-config",         // skip the user's MCP servers (faster start, no side effects)
      "--no-session-persistence",
      "--model", process.env.STUDIO_CLAUDE_CODE_MODEL || MODEL,
      "--effort", effort,
    ];
    const input = JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
    const r = await run(bin, args, { input, cwd, timeout: TIMEOUT_MS });
    const { result, events } = resultEvent(r.stdout);
    if (!result) throw new Error(`claude exited ${r.code}: ${(r.stderr || r.stdout).trim().slice(-1500)}`);
    if (result.is_error || result.subtype !== "success") throw new Error(`claude: ${result.result || result.subtype || "error"}`);
    if (result.structured_output == null) throw new Error(`claude returned no structured output: ${String(result.result ?? "").slice(0, 500)}`);
    const init = events.find((e) => e.type === "system" && e.subtype === "init");
    return { data: validate(schema, result.structured_output), usage: result.usage ?? null, model: init?.model ?? null, cost_usd: result.total_cost_usd ?? null };
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

/** Pull the first JSON object out of a model's text reply (handles ```json fences and chatter). */
export function extractJson(text) {
  const s = String(text ?? "");
  const fence = s.match(/```(?:json)?\s*\n([\s\S]*?)```/);
  const body = fence ? fence[1] : s;
  const a = body.indexOf("{"), b = body.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error(`no JSON object in reply: ${s.slice(0, 300)}`);
  return JSON.parse(body.slice(a, b + 1));
}

// cursor-agent: no schema or image flags, so write a PROMPT.md + image files into a temp workspace,
// ask the agent to read them and answer with JSON only, then validate. One retry with the errors.
async function viaCursor({ system, content, schema, bin }) {
  if (!bin) throw new Error("cursor-agent not found");
  const cwd = await tempDir("cursor");
  try {
    const parts = [`# Instructions\n\n${system}\n\n# Input\n`];
    let n = 0;
    for (const block of content) {
      if (block.type === "text") parts.push(block.text);
      else if (block.type === "image" && block.source?.type === "base64") {
        const ext = block.source.media_type === "image/png" ? "png" : "jpg";
        const file = `image-${String(++n).padStart(2, "0")}.${ext}`;
        await fs.writeFile(path.join(cwd, file), Buffer.from(block.source.data, "base64"));
        parts.push(`[Image: ./${file} — open and look at this image file]`);
      }
    }
    parts.push(`\n# Output format\n\nReply with ONE JSON object and nothing else (no prose, no markdown fences). It must validate against this JSON Schema:\n\n${JSON.stringify(jsonSchemaOf(schema))}`);
    await fs.writeFile(path.join(cwd, "PROMPT.md"), parts.join("\n\n"));

    const extra = (process.env.STUDIO_CURSOR_ARGS || "").split(" ").filter(Boolean);
    const model = process.env.STUDIO_CURSOR_MODEL ? ["--model", process.env.STUDIO_CURSOR_MODEL] : [];
    let ask = `Read ./PROMPT.md in the current folder${n ? ` and the ${n} image file(s) it references` : ""}, then do exactly what it says. Do not create or edit any files. Your final reply must be only the JSON object.`;
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await run(bin, ["-p", "--output-format", "json", ...model, ...extra, ask], { cwd, timeout: TIMEOUT_MS });
      const { result } = resultEvent(r.stdout);
      if (!result) throw new Error(`cursor-agent exited ${r.code}: ${(r.stderr || r.stdout).trim().slice(-1500)}`);
      if (result.is_error) throw new Error(`cursor-agent: ${result.result || result.subtype || "error"}`);
      try {
        return { data: validate(schema, extractJson(result.result)), usage: result.usage ?? null, model: process.env.STUDIO_CURSOR_MODEL || null };
      } catch (e) {
        lastErr = e;
        ask = `Your previous reply was not valid: ${e.message}. Read ./PROMPT.md again and reply with only a corrected JSON object that validates against the schema in it.`;
      }
    }
    throw lastErr;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

const IMPL = { "claude-code": viaClaudeCode, "cursor-agent": viaCursor, "api-key": viaApiKey };

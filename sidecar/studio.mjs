// Project runtime for the MVP: 1 URL -> landing page, edit, preview, export.
//
// One shared "runtime" copy of templates/nextjs-base (with node_modules installed once, ~600 MB)
// is used for every project. A project only stores its generated files
// (site.json, tokens.css, theme.json) plus its ir.json; opening a project copies them into
// the runtime, and the preview server (next dev) hot-reloads.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { createWriteStream, existsSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/** Generated files that make up a project's content, relative to the template root. */
export const PROJECT_FILES = {
  "site.json": "src/content/site.json",
  "tokens.css": "src/theme/tokens.css",
  "theme.json": "src/theme/theme.json",
};

const SKIP = new Set(["node_modules", ".next", ".studio-export", "out"]);

async function copyTree(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  for (const e of await fs.readdir(src, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) await copyTree(s, d);
    else await fs.copyFile(s, d);
  }
}

async function treeHash(dir) {
  const h = crypto.createHash("sha256");
  const walk = async (d) => {
    for (const e of (await fs.readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (SKIP.has(e.name)) continue;
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p);
      // Generated content changes per project; it must not force a reinstall.
      if (Object.values(PROJECT_FILES).includes(rel)) continue;
      if (e.isDirectory()) await walk(p);
      else { h.update(rel); h.update(await fs.readFile(p)); }
    }
  };
  await walk(dir);
  return h.digest("hex").slice(0, 16);
}

function run(cmd, args, { cwd, env, log } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const onData = (d) => { out += d; if (out.length > 200_000) out = out.slice(-100_000); log?.write(d); };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(" ")} failed (${code}):\n${out.slice(-3000)}`))));
  });
}

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

/** Copy the template into the runtime dir and install dependencies when the template changed. */
export async function ensureRuntime({ templateDir, runtimeDir }) {
  const hash = await treeHash(templateDir);
  const stamp = path.join(runtimeDir, ".studio-template-hash");
  const current = existsSync(stamp) ? (await fs.readFile(stamp, "utf8")).trim() : null;
  const hasModules = existsSync(path.join(runtimeDir, "node_modules", "next"));
  if (current === hash && hasModules) return { runtimeDir, installed: false, hash };

  // Keep node_modules if present; refresh every other template file.
  await fs.mkdir(runtimeDir, { recursive: true });
  for (const e of await fs.readdir(runtimeDir)) {
    if (e === "node_modules") continue;
    await fs.rm(path.join(runtimeDir, e), { recursive: true, force: true });
  }
  await copyTree(templateDir, runtimeDir);
  const log = createWriteStream(path.join(runtimeDir, ".studio-install.log"));
  const lock = existsSync(path.join(runtimeDir, "package-lock.json"));
  await run(npmCmd, [lock ? "ci" : "install", "--no-audit", "--no-fund"], { cwd: runtimeDir, log });
  await fs.writeFile(stamp, hash);
  return { runtimeDir, installed: true, hash };
}

async function copyProjectFiles(fromRoot, toRoot, direction) {
  for (const [name, rel] of Object.entries(PROJECT_FILES)) {
    const [src, dst] = direction === "toProject" ? [path.join(fromRoot, rel), path.join(toRoot, name)] : [path.join(fromRoot, name), path.join(toRoot, rel)];
    if (existsSync(src)) await fs.copyFile(src, dst);
  }
}

/** Run the template's apply-ir on projectDir/ir.json and store the generated files in the project. */
export async function applyIr({ runtimeDir, projectDir, name, tokensOnly = false }) {
  const args = ["scripts/apply-ir.ts", path.join(projectDir, "ir.json")];
  if (name) args.push("--name", name);
  if (tokensOnly) {
    args.push("--tokens-only");
    await copyProjectFiles(projectDir, runtimeDir, "toRuntime"); // keep this project's site.json in the runtime
  }
  const out = await run(process.execPath, args, { cwd: runtimeDir });
  await copyProjectFiles(runtimeDir, projectDir, "toProject");
  return { log: out.trim() };
}

/** Make the runtime show this project (preview hot-reloads). */
export async function openProject({ runtimeDir, projectDir }) {
  await copyProjectFiles(projectDir, runtimeDir, "toRuntime");
  return { ok: true };
}

/** Validate a site with the template's own check, then save it to the project and the runtime. */
export async function saveSite({ runtimeDir, projectDir, site }) {
  const tmp = path.join(runtimeDir, ".studio-site-candidate.json");
  await fs.writeFile(tmp, JSON.stringify(site, null, 2) + "\n");
  try {
    await run(process.execPath, ["scripts/check-site.ts", tmp], { cwd: runtimeDir });
  } catch (e) {
    throw new Error("site.json is invalid: " + String(e.message).split("\n").slice(1).join(" ").trim());
  } finally {
    await fs.rm(tmp, { force: true });
  }
  const text = JSON.stringify(site, null, 2) + "\n";
  await fs.writeFile(path.join(projectDir, "site.json"), text);
  await fs.writeFile(path.join(runtimeDir, PROJECT_FILES["site.json"]), text);
  return { ok: true };
}

// ---- preview server -------------------------------------------------------------------------

let preview = null; // { child, port, url, runtimeDir }

async function waitForHttp(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (r.status < 500) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

/** Only public build-time vars may reach the site (they end up in the browser bundle). */
function siteEnv(env) {
  return Object.fromEntries(Object.entries(env ?? {}).filter(([k, v]) => k.startsWith("NEXT_PUBLIC_") && typeof v === "string"));
}

export async function startPreview({ runtimeDir, port = 4377, env }) {
  const extra = siteEnv(env);
  const key = JSON.stringify(extra);
  // NEXT_PUBLIC_* are inlined when Next compiles, so a different value needs a restart.
  if (preview && preview.runtimeDir === runtimeDir && preview.envKey === key && preview.child.exitCode === null) return { url: preview.url, reused: true };
  await stopPreview();
  const log = createWriteStream(path.join(runtimeDir, ".studio-preview.log"));
  const nextBin = path.join(runtimeDir, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "dev", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: runtimeDir,
    // NEXT_PUBLIC_STUDIO_EDIT turns on the click-to-edit bridge (preview only, never in exports).
    env: { ...process.env, ...extra, NEXT_PUBLIC_STUDIO_EDIT: "1", NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  const url = `http://127.0.0.1:${port}/`;
  preview = { child, port, url, runtimeDir, envKey: key };
  // First request compiles the page; give it time.
  if (!(await waitForHttp(url, 90_000))) throw new Error(`preview server did not start, see ${path.join(runtimeDir, ".studio-preview.log")}`);
  return { url, reused: false };
}

export async function stopPreview() {
  if (preview && preview.child.exitCode === null) preview.child.kill();
  preview = null;
  return { ok: true };
}

process.on("exit", () => preview?.child.kill());

/** next build with static export; returns the folder holding index.html etc. */
export async function buildStatic({ runtimeDir, env }) {
  const distRel = ".studio-export";
  await fs.rm(path.join(runtimeDir, distRel), { recursive: true, force: true });
  const nextBin = path.join(runtimeDir, "node_modules", "next", "dist", "bin", "next");
  await run(process.execPath, [nextBin, "build"], {
    cwd: runtimeDir,
    env: { ...siteEnv(env), NEXT_PUBLIC_STUDIO_EDIT: "", STUDIO_EXPORT: "static", STUDIO_DIST_DIR: distRel, NEXT_TELEMETRY_DISABLED: "1" },
  });
  return { dir: path.join(runtimeDir, distRel) };
}

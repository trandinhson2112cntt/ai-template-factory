#!/usr/bin/env node
// Sidecar entry point.
//   node main.mjs serve                       JSON-lines RPC on stdin/stdout (used by Rust/Tauri)
//   node main.mjs crawl <url> <outDir>        one-shot crawl
//   node main.mjs shoot <url> <out.png>      full-page screenshot (similarity score)
//   node main.mjs analyze <payload.json>      one-shot analysis (key from ANTHROPIC_API_KEY)
//   node main.mjs schema                      print the JSON Schema sent to Claude
//   node main.mjs llm                         which LLM providers (Claude Code, Cursor Agent, API key) are usable
import readline from "node:readline";
import { crawl, shoot } from "./crawl.mjs";
import { analyze } from "./analyze.mjs";
import * as studio from "./studio.mjs";
import { rewriteCopy } from "./copywrite.mjs";
import * as llm from "./llm.mjs";
import { fillProjectMedia, pickMedia } from "./media.mjs";

const [cmd, ...args] = process.argv.slice(2);

async function handle(req) {
  switch (req.cmd) {
    case "ping": return { pong: true };
    case "crawl": return crawl(req.url, req.outDir, { headless: req.headless });
    case "shoot": return shoot(req.url, req.outPath);
    case "analyze": return analyze({ apiKey: req.apiKey, provider: req.provider, payloadPath: req.payloadPath, effort: req.effort });
    case "llm.detect": return llm.detect({ apiKey: req.apiKey, provider: req.provider, refresh: req.refresh });
    // MVP project runtime (see studio.mjs)
    case "runtime.ensure": return studio.ensureRuntime(req);
    case "project.applyIr": return studio.applyIr(req);
    case "project.open": return studio.openProject(req);
    case "project.saveSite": return studio.saveSite(req);
    case "project.rewriteCopy": return rewriteCopy(req);
    case "media.fill": return fillProjectMedia(req);
    case "media.pick": return pickMedia(req);
    case "preview.start": return studio.startPreview(req);
    case "preview.stop": return studio.stopPreview();
    case "export.static": return studio.buildStatic(req);
    default: throw new Error(`unknown cmd ${req.cmd}`);
  }
}

if (cmd === "serve") {
  // Each line in: {"id":1,"cmd":"crawl",...}. Each line out: {"id":1,"ok":true,"result":...}.
  // Logs go to stderr so stdout stays a clean protocol channel.
  const rl = readline.createInterface({ input: process.stdin });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let req;
    try { req = JSON.parse(line); } catch { return; }
    try {
      const result = await handle(req);
      process.stdout.write(JSON.stringify({ id: req.id, ok: true, result }) + "\n");
    } catch (e) {
      process.stdout.write(JSON.stringify({ id: req.id, ok: false, error: String(e?.message ?? e) }) + "\n");
    }
  });
} else if (cmd === "crawl") {
  console.log(JSON.stringify(await handle({ cmd, url: args[0], outDir: args[1] }), null, 2));
} else if (cmd === "shoot") {
  console.log(JSON.stringify(await handle({ cmd, url: args[0], outPath: args[1] }), null, 2));
} else if (cmd === "analyze") {
  console.log(JSON.stringify(await handle({ cmd, payloadPath: args[0], provider: process.env.STUDIO_LLM_PROVIDER }), null, 2));
} else if (cmd === "llm") {
  console.log(JSON.stringify(await llm.detect({ provider: process.env.STUDIO_LLM_PROVIDER || "auto", refresh: true }), null, 2));
} else if (cmd === "schema") {
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const { AnalysisSchema } = await import("./schema.mjs");
  console.log(JSON.stringify(betaZodOutputFormat(AnalysisSchema).schema, null, 2));
} else {
  console.error("usage: main.mjs serve | crawl <url> <outDir> | analyze <payload.json> | schema | llm");
  process.exit(2);
}

#!/usr/bin/env node
// Sidecar entry point.
//   node main.mjs serve                       JSON-lines RPC on stdin/stdout (used by Rust/Tauri)
//   node main.mjs crawl <url> <outDir>        one-shot crawl
//   node main.mjs analyze <payload.json>      one-shot analysis (key from ANTHROPIC_API_KEY)
//   node main.mjs schema                      print the JSON Schema sent to Claude
import readline from "node:readline";
import { crawl } from "./crawl.mjs";
import { analyze } from "./analyze.mjs";

const [cmd, ...args] = process.argv.slice(2);

async function handle(req) {
  switch (req.cmd) {
    case "ping": return { pong: true };
    case "crawl": return crawl(req.url, req.outDir, { headless: req.headless });
    case "analyze": return analyze({ apiKey: req.apiKey, payloadPath: req.payloadPath, effort: req.effort });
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
} else if (cmd === "analyze") {
  console.log(JSON.stringify(await handle({ cmd, payloadPath: args[0] }), null, 2));
} else if (cmd === "validate") {
  // Check a UI IR file against the schema (eval harness / hand-written samples).
  const fs = await import("node:fs/promises");
  const { AnalysisSchema } = await import("./schema.mjs");
  const ir = JSON.parse(await fs.readFile(args[0], "utf8"));
  const { ir_version, source, ...body } = ir;
  const r = AnalysisSchema.strict().safeParse(body);
  if (r.success) console.log(`valid (ir_version=${ir_version}, ${body.screens.reduce((n, s) => n + s.sections.length, 0)} sections)`);
  else { console.error(JSON.stringify(r.error.issues.slice(0, 20), null, 2)); process.exit(1); }
} else if (cmd === "schema") {
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const { AnalysisSchema } = await import("./schema.mjs");
  console.log(JSON.stringify(betaZodOutputFormat(AnalysisSchema).schema, null, 2));
} else {
  console.error("usage: main.mjs serve | crawl <url> <outDir> | analyze <payload.json> | validate <ir.json> | schema");
  process.exit(2);
}

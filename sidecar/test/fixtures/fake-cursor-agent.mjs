#!/usr/bin/env node
// Stand-in for the Cursor Agent CLI (`-p --output-format json`). Used by llm.test.mjs.
import fs from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("2026.12.01"); process.exit(0); }
if (args[0] === "status") {
  if (process.env.FAKE_CURSOR_LOGGED_IN === "0") { console.log("Not logged in"); process.exit(1); }
  console.log("✓ Logged in as dev@example.com"); process.exit(0);
}
if (!args.includes("-p") || args[args.indexOf("--output-format") + 1] !== "json") { console.error("bad args"); process.exit(2); }
const prompt = fs.readFileSync("PROMPT.md", "utf8");
const images = [...prompt.matchAll(/\[Image: \.\/(image-\d+\.\w+)/g)].map((m) => m[1]);
for (const f of images) if (!fs.existsSync(f)) { console.error(`missing ${f}`); process.exit(3); }
const log = process.env.FAKE_LOG;
const tries = fs.existsSync(".tries") ? Number(fs.readFileSync(".tries", "utf8")) + 1 : 1;
fs.writeFileSync(".tries", String(tries));
if (log) fs.appendFileSync(log, JSON.stringify({ bin: "cursor", images: images.length, hasSchema: prompt.includes("JSON Schema"), tries, ask: args.at(-1).slice(0, 80) }) + "\n");
const out = process.env.FAKE_CURSOR_BAD_FIRST && tries === 1 ? '{"nope": true}' : process.env.FAKE_OUTPUT;
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "Here you go:\n```json\n" + out + "\n```", session_id: "s1" }));

#!/usr/bin/env node
// Stand-in for the Claude Code CLI, speaking the same stream-json protocol. Used by llm.test.mjs.
import fs from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("9.9.9 (Claude Code)"); process.exit(0); }
if (args[0] === "auth" && args[1] === "status") {
  const loggedIn = process.env.FAKE_CLAUDE_LOGGED_IN !== "0";
  console.log(JSON.stringify({ loggedIn, authMethod: loggedIn ? "claude.ai" : "none" }));
  process.exit(loggedIn ? 0 : 1);
}
const flag = (f) => args[args.indexOf(f) + 1];
const need = ["-p", "--input-format", "--output-format", "--json-schema", "--system-prompt-file", "--tools", "--model", "--effort"];
for (const f of need) if (!args.includes(f)) { console.error(`missing ${f}`); process.exit(2); }
if (flag("--tools") !== "") { console.error("tools must be disabled"); process.exit(2); }
JSON.parse(flag("--json-schema"));
const system = fs.readFileSync(flag("--system-prompt-file"), "utf8");
const msg = JSON.parse(fs.readFileSync(0, "utf8").trim().split("\n")[0]);
const images = msg.message.content.filter((b) => b.type === "image").length;
const log = process.env.FAKE_LOG;
if (log) fs.appendFileSync(log, JSON.stringify({ bin: "claude", images, system: system.slice(0, 20), model: flag("--model"), effort: flag("--effort") }) + "\n");
console.log(JSON.stringify({ type: "system", subtype: "init", model: flag("--model"), tools: [] }));
if (process.env.FAKE_CLAUDE_FAIL) {
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: process.env.FAKE_CLAUDE_FAIL }));
  process.exit(1);
}
console.log(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "..." }] } }));
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "", structured_output: JSON.parse(process.env.FAKE_OUTPUT), usage: { input_tokens: 10, output_tokens: 5 }, total_cost_usd: 0 }));

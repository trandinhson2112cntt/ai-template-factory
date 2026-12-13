// Provider layer tests. The real CLIs are replaced by fixtures that speak the same protocols
// (fixtures/fake-claude.mjs, fixtures/fake-cursor-agent.mjs), so no network or sign-in is needed.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import * as llm from "../llm.mjs";
import { analyze } from "../analyze.mjs";
import { rewriteCopy } from "../copywrite.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const FAKE_CLAUDE = path.join(here, "fixtures", "fake-claude.mjs");
const FAKE_CURSOR = path.join(here, "fixtures", "fake-cursor-agent.mjs");
const MISSING = path.join(here, "fixtures", "does-not-exist");
const skip = process.platform === "win32" ? "fixtures are shebang scripts" : false;

const Small = z.object({ colour: z.string(), count: z.number() });
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const CONTENT = [{ type: "text", text: "What colour?" }, { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }];
let logFile;

function calls() {
  return fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
}

beforeEach(() => {
  for (const k of ["FAKE_CLAUDE_LOGGED_IN", "FAKE_CLAUDE_FAIL", "FAKE_CURSOR_LOGGED_IN", "FAKE_CURSOR_BAD_FIRST", "ANTHROPIC_API_KEY", "CURSOR_API_KEY"]) delete process.env[k];
  process.env.STUDIO_CLAUDE_BIN = FAKE_CLAUDE;
  process.env.STUDIO_CURSOR_BIN = FAKE_CURSOR;
  process.env.FAKE_OUTPUT = JSON.stringify({ colour: "red", count: 1 });
  logFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "llm-test-")), "calls.log");
  process.env.FAKE_LOG = logFile;
  llm.resetDetection();
});

test("detect: auto prefers Claude Code, then Cursor, then API key", { skip }, async () => {
  let d = await llm.detect({});
  assert.equal(d.active, "claude-code");
  assert.deepEqual(d.providers.map((p) => [p.id, p.available]), [["claude-code", true], ["cursor-agent", true], ["api-key", false]]);

  process.env.FAKE_CLAUDE_LOGGED_IN = "0";
  d = await llm.detect({ refresh: true });
  assert.equal(d.providers[0].signedIn, false);
  assert.equal(d.active, "cursor-agent");

  process.env.STUDIO_CURSOR_BIN = MISSING;
  d = await llm.detect({ refresh: true, apiKey: "sk-test" });
  assert.equal(d.providers[1].installed, false);
  assert.equal(d.active, "api-key");

  d = await llm.detect({ refresh: true, provider: "cursor-agent" });
  assert.equal(d.active, "cursor-agent", "a manual choice is honoured even if it looks unavailable");
});

test("claude-code: images and schema go through stream-json, output is validated", { skip }, async () => {
  const r = await llm.generate({ system: "SYSTEM PROMPT", content: CONTENT, schema: Small, effort: "low" });
  assert.equal(r.provider, "claude-code");
  assert.deepEqual(r.data, { colour: "red", count: 1 });
  const [c] = calls();
  assert.equal(c.bin, "claude");
  assert.equal(c.images, 1);
  assert.equal(c.system, "SYSTEM PROMPT");
  assert.equal(c.effort, "low");
});

test("claude-code: output that breaks the schema is rejected, auto falls through to Cursor", { skip }, async () => {
  process.env.FAKE_OUTPUT = JSON.stringify({ colour: "red", count: "one" });
  await assert.rejects(llm.generate({ provider: "claude-code", system: "s", content: CONTENT, schema: Small }), /does not match the schema/);

  process.env.FAKE_OUTPUT = JSON.stringify({ colour: "blue", count: 2 });
  process.env.FAKE_CLAUDE_FAIL = "You've hit your usage limit";
  const r = await llm.generate({ system: "s", content: CONTENT, schema: Small });
  assert.equal(r.provider, "cursor-agent");
  assert.match(r.attempts[0].error, /usage limit/);
  assert.deepEqual(calls().map((c) => c.bin), ["claude", "claude", "cursor"]);
});

test("cursor-agent: prompt file + image files, fenced JSON parsed, one retry on bad output", { skip }, async () => {
  process.env.FAKE_CURSOR_BAD_FIRST = "1";
  const r = await llm.generate({ provider: "cursor-agent", system: "s", content: CONTENT, schema: Small });
  assert.equal(r.provider, "cursor-agent");
  assert.deepEqual(r.data, { colour: "red", count: 1 });
  const cs = calls();
  assert.equal(cs.length, 2);
  assert.equal(cs[0].images, 1);
  assert.ok(cs[0].hasSchema);
  assert.match(cs[1].ask, /previous reply was not valid/);
});

test("nothing usable: clear message instead of an SDK auth error", { skip }, async () => {
  process.env.STUDIO_CLAUDE_BIN = MISSING;
  process.env.STUDIO_CURSOR_BIN = MISSING;
  await assert.rejects(llm.generate({ system: "s", content: CONTENT, schema: Small }), /Không có LLM nào dùng được/);
});

test("analyze: IR output is the same shape through a CLI provider", { skip }, async () => {
  const sample = JSON.parse(fs.readFileSync(path.join(here, "..", "..", "samples", "crates-io.ui-ir.sample.json"), "utf8"));
  const { ir_version: _v, source: _s, ...analysis } = sample;
  process.env.FAKE_OUTPUT = JSON.stringify(analysis);
  const dir = path.dirname(logFile);
  const img = path.join(dir, "s0.jpg");
  fs.writeFileSync(img, Buffer.from(PNG, "base64"));
  const payload = { meta: { url: "https://example.com", title: "Example", pageHeight: 900 }, sections: [{ index: 0, y: 0, h: 900, tag: "section", images: [img] }], tokens: {}, dom: "<body/>" };
  fs.writeFileSync(path.join(dir, "payload.json"), JSON.stringify(payload));

  for (const provider of ["claude-code", "cursor-agent"]) {
    const r = await analyze({ provider, payloadPath: path.join(dir, "payload.json"), effort: "low" });
    assert.equal(r.provider, provider);
    assert.equal(r.analysis.source.url, "https://example.com");
    assert.equal(r.analysis.ir_version, sample.ir_version);
    assert.deepEqual(r.analysis.screens, sample.screens);
  }
});

test("rewriteCopy: copy patch goes through the provider and keeps the layout", { skip }, async () => {
  const site = { meta: { name: "Old", description: "d", language: "en" }, screens: [{ sections: [{ id: "hero", role: "hero", content: { title: "Placeholder", actions: [{ label: "Go" }], media: { alt: "x" } } }] }] };
  process.env.FAKE_OUTPUT = JSON.stringify({
    site_name: "Roastery", site_description: "Fresh coffee", image_topic: "coffee roastery",
    sections: [{ id: "hero", eyebrow: null, title: "Fresh beans weekly", subtitle: null, body: null, legal: null, action_labels: ["Shop now"], link_labels: [], field_labels: [], items: [], image_query: "barista pouring latte" }],
  });
  const r = await rewriteCopy({ site, brief: "coffee", language: "en" });
  assert.equal(r.provider, "claude-code");
  assert.equal(r.site.meta.name, "Roastery");
  assert.equal(r.site.screens[0].sections[0].content.title, "Fresh beans weekly");
  assert.equal(r.site.screens[0].sections[0].content.actions[0].label, "Shop now");
  assert.equal(r.site.meta.image_topic, "coffee roastery");
  assert.equal(r.site.screens[0].sections[0].content.media.query, "barista pouring latte");
});

test("extractJson and resultEvent tolerate chatter and NDJSON", () => {
  assert.deepEqual(llm.extractJson('Sure!\n```json\n{"a":1}\n```\nDone'), { a: 1 });
  assert.deepEqual(llm.extractJson('prefix {"a":{"b":2}} suffix'), { a: { b: 2 } });
  const nd = ['{"type":"system"}', '{"type":"result","result":"x"}', ""].join("\n");
  assert.equal(llm.resultEvent(nd).result.result, "x");
  assert.equal(llm.resultEvent('{"type":"result","result":"y"}').result.result, "y");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { z } from "zod";
import { AnalysisSchema, FeatureSpec, FlowMap, StyleGuide, TemplateSpec, TemplateSpecShape, checkReferences } from "../src/index.mjs";

const load = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const sample = () => load("../../samples/roastery-shop.template-spec.json");
const errors = (spec) => checkReferences(spec).filter((i) => i.level === "error").map((i) => `${i.path}: ${i.message}`);

test("sample TemplateSpec is valid with no reference errors", () => {
  const r = TemplateSpec.safeParse(sample());
  assert.ok(r.success, r.success ? "" : JSON.stringify(r.error.issues.slice(0, 5)));
  assert.deepEqual(errors(sample()), []);
});

test("sample UI IR is valid", () => {
  const { ir_version, source, ...body } = load("../../samples/crates-io.ui-ir.sample.json");
  assert.ok(AnalysisSchema.strict().safeParse(body).success);
});

test("unknown screen in a transition is an error", () => {
  const s = sample();
  s.flow_map.transitions[0].to = "nowhere";
  assert.ok(errors(s).some((e) => e.includes("unknown screen 'nowhere'")));
  assert.equal(TemplateSpec.safeParse(s).success, false);
});

test("unknown token and undefined variant are caught", () => {
  const s = sample();
  s.style_guide.components[0].variants[0].background = "color.does_not_exist";
  s.ui_screens[0].sections[0].nodes[0].variant = "neon";
  const issues = checkReferences(s);
  assert.ok(issues.some((i) => i.level === "error" && i.message.includes("unknown token 'color.does_not_exist'")));
  assert.ok(issues.some((i) => i.level === "warning" && i.message.includes("variant 'neon'")));
});

test("route params must be declared, refs need a known entity, enums need values", () => {
  const s = sample();
  s.flow_map.screens.find((x) => x.id === "product_detail").params = [];
  s.feature_spec.entities[2].fields.find((f) => f.name === "category").ref_entity = "brand";
  s.feature_spec.entities[2].fields.find((f) => f.name === "status").enum_values = [];
  const e = errors(s).join("\n");
  assert.match(e, /route param ':product_id' not listed/);
  assert.match(e, /needs a known ref_entity/);
  assert.match(e, /needs enum_values/);
});

test("flow steps must follow their transitions", () => {
  const s = sample();
  s.flow_map.flows[0].steps[1].transition_id = "catalog_to_product"; // starts at catalog, step is search
  assert.ok(errors(s).some((e) => e.includes("starts at 'catalog'")));
});

test("dark scheme requires dark values", () => {
  const s = sample();
  s.style_guide.color.roles.primary.dark = null;
  assert.ok(errors(s).some((e) => e.includes("roles.primary.dark")));
});

test("duplicate ids and bad id format are rejected", () => {
  const s = sample();
  s.feature_spec.roles.push({ ...s.feature_spec.roles[0] });
  assert.ok(errors(s).some((e) => e.includes("duplicate id 'customer'")));
  const t = sample();
  t.flow_map.screens[0].id = "Home Page";
  assert.equal(TemplateSpecShape.safeParse(t).success, false);
});

test("every schema exports to JSON Schema", () => {
  for (const s of [AnalysisSchema, StyleGuide, FlowMap, FeatureSpec, TemplateSpecShape]) {
    const j = z.toJSONSchema(s, { unrepresentable: "any" });
    assert.equal(j.type, "object");
  }
});

#!/usr/bin/env node
// node spec/src/cli.mjs export [outDir]      write JSON Schemas (for any language / Claude structured output)
// node spec/src/cli.mjs validate <file...>   validate TemplateSpec or UI IR files (auto-detected)
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AnalysisSchema, FeatureSpec, FlowMap, StyleGuide, TemplateSpecShape, checkReferences } from "./index.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...args] = process.argv.slice(2);

const SCHEMAS = {
  "ui-ir": AnalysisSchema,
  "style-guide": StyleGuide,
  "flow-map": FlowMap,
  "feature-spec": FeatureSpec,
  "template-spec": TemplateSpecShape,
};

function fmtZod(error) {
  return error.issues.map((i) => `  error  ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
}

if (cmd === "export") {
  const outDir = args[0] ?? path.join(here, "../../schema");
  await fs.mkdir(outDir, { recursive: true });
  for (const [name, schema] of Object.entries(SCHEMAS)) {
    const json = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any" });
    json.$id = `https://ai-template-factory/schema/${name}.schema.json`;
    json.title = name;
    await fs.writeFile(path.join(outDir, `${name}.schema.json`), JSON.stringify(json, null, 2) + "\n");
    console.log(`wrote ${name}.schema.json`);
  }
} else if (cmd === "validate") {
  let failed = false;
  for (const file of args) {
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    if ("spec_version" in data) {
      const r = TemplateSpecShape.strict().safeParse(data);
      if (!r.success) { failed = true; console.log(`✗ ${file} (TemplateSpec shape)\n${fmtZod(r.error)}`); continue; }
      const issues = checkReferences(r.data);
      const errors = issues.filter((i) => i.level === "error");
      console.log(`${errors.length ? "✗" : "✓"} ${file} (TemplateSpec ${data.spec_version}): ${errors.length} errors, ${issues.length - errors.length} warnings`);
      for (const i of issues) console.log(`  ${i.level.padEnd(7)} ${i.path}: ${i.message}`);
      if (errors.length) failed = true;
    } else if ("ir_version" in data) {
      const { ir_version, source, ...body } = data;
      const r = AnalysisSchema.strict().safeParse(body);
      if (!r.success) { failed = true; console.log(`✗ ${file} (UI IR)\n${fmtZod(r.error)}`); continue; }
      console.log(`✓ ${file} (UI IR ${ir_version}): ${body.screens.reduce((n, s) => n + s.sections.length, 0)} sections`);
    } else {
      failed = true;
      console.log(`✗ ${file}: neither spec_version nor ir_version found`);
    }
  }
  process.exit(failed ? 1 : 0);
} else {
  console.error("usage: cli.mjs export [outDir] | validate <file...>");
  process.exit(2);
}

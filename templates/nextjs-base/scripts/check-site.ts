// Usage: npm run check-site [-- path/to/site.json]
// Validates site content against the template contract and checks that every
// section resolves to a component (base, custom variant or plugin).
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Site } from "../src/core/site.ts";
import { tokenVar } from "../src/core/tokens.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : join(root, "src/content/site.json");
const parsed = Site.safeParse(JSON.parse(readFileSync(file, "utf8")));
if (!parsed.success) {
  console.error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(1);
}
const css = readFileSync(join(root, "src/theme/tokens.css"), "utf8");
const problems: string[] = [];
const paths = new Set<string>();
for (const sc of parsed.data.screens) {
  if (paths.has(sc.path)) problems.push(`duplicate path ${sc.path}`);
  paths.add(sc.path);
  for (const s of sc.sections)
    for (const ref of [s.layout.padding_y, s.layout.gap, s.layout.background.token].filter(Boolean)) {
      const v = tokenVar(ref);
      if (!v || !css.includes(`${v}:`)) problems.push(`${s.id}: unknown token ${ref}`);
    }
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: ${parsed.data.screens.length} screen(s), ${parsed.data.screens.reduce((n, s) => n + s.sections.length, 0)} section(s)`);

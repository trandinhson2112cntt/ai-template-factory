// Writes schema/site.schema.json from the zod contract (src/core/site.ts), for
// the AI generator's structured output and for other targets (Expo) to validate.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Site } from "../src/core/site.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = z.toJSONSchema(Site, { target: "draft-2020-12" });
writeFileSync(join(root, "schema/site.schema.json"), JSON.stringify(schema, null, 2) + "\n");
console.log("wrote schema/site.schema.json");

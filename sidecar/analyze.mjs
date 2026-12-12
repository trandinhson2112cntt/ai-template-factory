// Send the Rust-prepared payload (section crops + measured tokens + shrunk DOM)
// to Claude and get back validated JSON: sections + semantic design tokens.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import fs from "node:fs/promises";
import { AnalysisSchema, IR_VERSION } from "./schema.mjs";

export const MODEL = process.env.STUDIO_MODEL || "claude-opus-5-5";

const SYSTEM = `You analyse a screen of an existing app or website and describe it as a PLATFORM-NEUTRAL UI model, so that code generators can rebuild a screen with the SAME STRUCTURE AND STYLE but NEW CONTENT on any platform: web (Next.js), iOS, Android or Flutter.

You receive:
1. Screenshots of each section of the screen, in order (labelled "Section N"). The source platform and viewport are given.
2. Design tokens MEASURED from computed styles (colours weighted by painted area, fonts, size scale, spacing, radii, shadows) and the source's own CSS variables.
3. A shrunk DOM outline.
4. MOTION observed by the crawler: per-section reveal-on-scroll and running animations ("motion_observed"), page-wide hover effects, keyframe names, animation libraries, measured durations/easings, and sometimes 3 hero frames taken 0/400/1400 ms after load (JS-driven intro or looping motion).

Rules:
- Never describe things in web terms (no CSS, Tailwind classes, HTML tags, shadcn names). Use the generic primitives in the schema and token references like "color.surface", "type.h1", "space.6", "radius.md", "elevation.1".
- Sizes are logical pixels at 1x. Shadows as numbers.
- Ground every token in the measured data. Pick colour roles from the measured palette; only add a colour not in it if a screenshot clearly shows it, and say so in notes.
- Give columns for compact (phone), regular (tablet) and wide (desktop). The screenshots are wide; infer compact/regular the way a good designer would.
- One section per screenshot, same order and index. Merge or split only if a screenshot clearly holds two unrelated sections or a fragment; explain in that section's notes.
- Content slots say WHAT kind of content goes where. Paraphrase; never copy brand names, logos, slogans or long text. Placeholders are generic text in the page's language.
- Motion: fill design_tokens.motion from the measured durations/easings. Fill each section's "animations" ONLY from what was observed in that section's motion data, the page-wide hovers that apply to its elements (cards, buttons), or visible differences between hero frames. Never invent motion; use [] when nothing was observed. Map reveal effects 1:1 (fade_up stays fade_up), infinite translateX loops on logo rows are "marquee", gentle infinite translateY is "float", hover translateY/shadow is "lift", hover shadow/glow only is "glow".
- Keep strings short. No markdown.`;

export async function analyze({ apiKey, payloadPath, effort = "medium" }) {
  const payload = JSON.parse(await fs.readFile(payloadPath, "utf8"));
  const client = new Anthropic(apiKey ? { apiKey } : {});

  const content = [];
  for (const s of payload.sections) {
    content.push({ type: "text", text: `Section ${s.index} (y=${s.y}px, h=${s.h}px, tag=<${s.tag}>${s.heading ? `, heading="${s.heading}"` : ""})${s.motion_observed ? `\nmotion_observed: ${JSON.stringify(s.motion_observed)}` : ""}` });
    for (const img of s.images) {
      const data = (await fs.readFile(img)).toString("base64");
      content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
    }
  }
  const motion = payload.motion ?? {};
  if (motion.hero_frames?.length) {
    content.push({ type: "text", text: `Hero frames at 0 / 400 / 1400 ms after load (pixel change ${motion.hero_frame_change}):` });
    for (const f of motion.hero_frames) {
      content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: (await fs.readFile(f)).toString("base64") } });
    }
  }
  const { hero_frames: _hf, ...motionText } = motion;
  content.push({
    type: "text",
    text: `<motion_page_wide>
${JSON.stringify(motionText)}
</motion_page_wide>

Source platform: web, viewport ${payload.meta.viewport ?? "1440x900"}
Page: ${payload.meta.title} (${payload.meta.url}), lang=${payload.meta.lang ?? "unknown"}, height=${payload.meta.pageHeight}px

<measured_tokens>
${JSON.stringify(payload.tokens)}
</measured_tokens>

<dom_outline>
${payload.dom}
</dom_outline>

Return the analysis JSON.`,
  });

  const started = Date.now();
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    thinking: { type: "adaptive" },
    output_config: { effort, format: betaZodOutputFormat(AnalysisSchema) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error(`Claude declined: ${JSON.stringify(response.stop_details)}`);
  }
  if (response.stop_reason === "max_tokens") throw new Error("Output hit max_tokens; raise it or shrink the schema");
  if (!response.parsed_output) throw new Error("Claude returned no parseable JSON");

  // Wrap with provenance so generators know what they are reading.
  const ir = {
    ir_version: IR_VERSION,
    source: { platform: "web", url: payload.meta.url, viewport: payload.meta.viewport ?? "1440x900", captured_at: new Date().toISOString() },
    ...response.parsed_output,
  };
  return {
    analysis: ir,
    usage: response.usage,
    model: response.model,
    ms: Date.now() - started,
  };
}

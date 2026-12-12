# AI Template Studio: technical spike

Roadmap step 1: **1 URL → crawl (Playwright) → Rust processing → Claude → UI IR (JSON)**, inside a Tauri desktop app.

```
┌──────────── Tauri app (src-tauri, ui/) ────────────┐
│  UI: API key, URL, "Crawl thử" / "Phân tích"       │
│        │ invoke                                    │
│  studio-core (Rust)                                │
│   ├─ sidecar.rs ── JSON-lines ──► Node sidecar     │
│   │                               ├─ crawl.mjs  (Playwright + user's Chrome)
│   │                               └─ analyze.mjs (Anthropic SDK, structured output)
│   ├─ tokens.rs  computed styles → measured design tokens
│   ├─ dom.rs     500 KB HTML → ~20 KB outline
│   ├─ shots.rs   full-page PNG → per-section JPEG (1000px wide, ≤1400px tall)
│   ├─ cache.rs   SQLite: crawl (24h) + analysis (hash of payload+model)
│   └─ secrets.rs OS keychain for the API key (BYOK)
└────────────────────────────────────────────────────┘
                     │
                     ▼
          UI IR JSON (platform-neutral)  ──►  generators (pluggable, later)
                                               ├─ web: Next.js + Tailwind + shadcn
                                               ├─ mobile: React Native / Flutter / SwiftUI
                                               └─ ...
```

## Platform-neutral by design (web now, mobile later)

The AI output is a **UI IR** (`schema/ui-ir.schema.json`, source of truth `spec/src/ui-ir.mjs`), not Next.js code or CSS. Step 2 adds the Style Guide, Flow Map, Feature Spec and the TemplateSpec bundle: see [docs/SPEC.md](docs/SPEC.md).

- `source.platform` records where the screen came from (`web` today; a future mobile capture can produce the same IR).
- `screens[]`: one crawled URL = one screen. Record mode / flows later add more screens to the same app.
- Sections use **generic primitives** (`button`, `card`, `tabs`, `navigation_bar`, `tab_bar`...) and **token references** (`color.surface`, `space.6`, `radius.md`), never HTML tags, Tailwind classes or shadcn names.
- Sizes are logical px at 1x (= CSS px = iOS pt = Android dp). Shadows are numbers (`elevation`), not CSS strings.
- Layout columns are given per **size class** (`compact` phone, `regular` tablet, `wide` desktop), so a mobile generator uses `compact` without re-analysing.
- `notes_for_generators` can carry `web:` / `mobile:` hints.

Generators will implement one interface (planned, not in this spike):

```ts
interface Generator {
  id: string;                       // "nextjs-tailwind", "react-native", "flutter"
  platform: "web" | "ios" | "android" | "cross";
  generate(ir: UiIR, opts): Promise<FileTree>;
}
```

## Run it

Requirements: Node 20+, Rust stable, Google Chrome installed (the sidecar drives the user's own Chrome, no browser download). Tauri on Linux also needs `libwebkit2gtk-4.1-dev` etc.

```bash
npm install          # npm workspaces: spec/ + sidecar/
# API key: stored in the OS keychain
printf '%s' "sk-ant-..." | cargo run -p studio-core --bin studio -- key set
# or just: export ANTHROPIC_API_KEY=...

# CLI (same pipeline as the app)
cargo run --release -p studio-core --bin studio -- run https://example.com --dry-run   # no AI call
cargo run --release -p studio-core --bin studio -- run https://example.com            # full analysis
# desktop app
cargo run -p ai-template-studio      # run from src-tauri/ so it finds ../sidecar
# check UI IR / TemplateSpec files (shape + cross references)
npm run spec:validate -- samples/crates-io.ui-ir.sample.json samples/roastery-shop.template-spec.json
npm run spec:test
```

Env: `CHROME_PATH` (Chrome binary if not auto-found), `STUDIO_MODEL` (default `claude-opus-5-5`), `STUDIO_DATA_DIR`, `STUDIO_SIDECAR_DIR`, `STUDIO_NODE`.

Outputs per URL in `runs/<slug>/`: `screenshot.png`, `page.html`, `styles.json`, `sections.json`, `sections/*.jpg`, `payload.json` (what goes to Claude), `analysis.json` (UI IR).

## Claude call

`sidecar/analyze.mjs`: `claude-opus-5-5`, adaptive thinking, effort `medium` (configurable), structured output validated by the zod schema (`messages.parse`), server-side refusal fallback (`fallbacks: "default"`). Input = section JPEGs + measured tokens + DOM outline. The prompt tells Claude to pick token roles only from measured values and to paraphrase content (no copied text, logos, brand names).

## Spike results (dry run, release build)

| URL | Sections | Images | HTML → outline | PNG → JPEGs | Input tokens (est.) | Crawl | Rust |
|---|---|---|---|---|---|---|---|
| nodejs.org/en | 3 | 3 | 502 KB → 20 KB | 296 KB → 79 KB | ~9,200 | 3.6 s | 61 ms |
| crates.io | 5 | 5 | 53 KB → 23 KB | 369 KB → 168 KB | ~11,500 | 3.3 s | 158 ms |
| pub.dev | 9 | 9 | 35 KB → 17 KB | 497 KB → 230 KB | ~10,800 | 3.3 s | 176 ms |
| github.com/features/copilot | 10 | 11 | 850 KB → 23 KB | 903 KB → 526 KB | ~18,600 | 8.0 s | 601 ms |

Estimated cost per URL on Opus 5.5 ($4 / $20 per MTok): ~$0.05 input + ~$0.10–0.20 output and thinking.

The real Claude call was **not** run in the spike environment (no API key there, and api.anthropic.com is not reachable from it). The request path was tested end to end against a local mock of the Messages API (request shape, images, structured-output schema, parsing). `samples/crates-io.ui-ir.sample.json` is a hand-filled example from the real crates.io payload that passes `validate`; it shows the target output, it is not a model output.

## Known risks / next steps

1. **AI quality not yet measured.** First thing to do with a real key: run the ~10-URL eval set and score section roles, token roles, layout columns.
2. **Section splitting is heuristic.** Works on landmark-based pages; div-soup pages and mega-menus can produce odd splits (merge of fragments < 160px helps). Claude is allowed to merge/split and must say so.
3. **Packaging the sidecar.** Dev uses system `node`; release needs Node bundled as a Tauri `externalBin` (or Bun/`node --experimental-sea` single binary) plus code signing on macOS/Windows.
4. **Chrome dependency.** Uses the user's installed Chrome (`channel: "chrome"`). Fallback when absent: download Chromium on first run (~150 MB).
5. **Anti-bot / cookie banners / lazy content.** Local crawl helps, but banners still cover the hero; need a "dismiss overlays" step and record mode.
6. **Very long pages** are capped at 16,000 px.
7. **Keychain on Linux** needs a Secret Service (GNOME Keyring/KWallet); falls back to `ANTHROPIC_API_KEY`.
8. **Copyright:** the IR stores structure and paraphrased placeholders only; screenshots stay local.

# AI Template Studio

Desktop app (Tauri): paste a URL, the app crawls it locally, Claude turns it into a platform-neutral UI IR, and the app generates an editable Next.js + Tailwind + shadcn landing page that you can export.

- Step 1 (spike): **1 URL → crawl (Playwright) → Rust processing → Claude → UI IR (JSON)**.
- Step 2: Style Guide / Flow Map / Feature Spec / TemplateSpec schemas ([docs/SPEC.md](docs/SPEC.md)) and the `templates/nextjs-base` generator.
- Step 4 (MVP): **1 URL → landing page with a simple editor + export**, including animation crawl. See [MVP: editor + export](#mvp-editor--export).
- Step 5: first plugins, **Cart + Admin** on a shared Keystone 8 backend with Stripe in test mode. See [Plugins: Cart + Admin](#plugins-cart--admin).
- Landing page + waitlist (Cloudflare Pages + D1): [apps/landing](apps/landing/README.md).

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
# AI: no setup needed if Claude Code (`claude`) or Cursor Agent (`cursor-agent`) is installed and signed in.
cargo run -p studio-core --bin studio -- llm             # what is detected, which one will be used
cargo run -p studio-core --bin studio -- llm use auto    # or claude-code | cursor-agent | api-key
# Last resort, an API key in the OS keychain:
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
npm run sidecar:test   # LLM provider layer, against fake claude / cursor-agent CLIs
```

Env: `CHROME_PATH` (Chrome binary if not auto-found), `STUDIO_MODEL` (default `claude-opus-5-5`), `STUDIO_LLM_PROVIDER` (overrides the saved choice), `STUDIO_CLAUDE_BIN` / `STUDIO_CURSOR_BIN` (CLI paths if not auto-found), `STUDIO_CLAUDE_CODE_MODEL`, `STUDIO_CURSOR_MODEL`, `STUDIO_CURSOR_ARGS` (extra flags for `cursor-agent`), `STUDIO_DATA_DIR`, `STUDIO_PREVIEW_PORT` (CLI preview port, default 4377), `STUDIO_SIDECAR_DIR`, `STUDIO_NODE`.

Outputs per URL in `runs/<slug>/`: `screenshot.png`, `page.html`, `styles.json`, `sections.json`, `sections/*.jpg`, `payload.json` (what goes to Claude), `analysis.json` (UI IR).

## LLM providers

All AI steps (Analyze, AI write) go through `sidecar/llm.mjs`. On the user's machine it uses, in this order:

| Provider | How it is called | Notes |
|---|---|---|
| **Claude Code** (`claude`) | `claude -p --input-format stream-json --output-format stream-json --json-schema … --tools "" --system-prompt-file …` in a temp folder | Uses the user's own Claude login. Same system prompt, same images (sent as content blocks), schema enforced by the CLI, then re-validated with zod. Tools and MCP servers are off: it only generates. |
| **Cursor Agent** (`cursor-agent`) | `cursor-agent -p --output-format json "Read ./PROMPT.md …"` in a temp folder holding `PROMPT.md` + image files | No schema flag, so the JSON Schema is in the prompt; the reply is parsed and validated with zod, with one retry on invalid output. Best effort: quality depends on the Cursor model. |
| **Anthropic API key** | Anthropic SDK, `messages.parse` (the original path) | Keychain key or `ANTHROPIC_API_KEY`. Last resort. |

"Auto" (default) skips providers that are not installed or not signed in (`claude auth status`, `cursor-agent status`) and, if a call fails (usage limit, bad output), falls through to the next one. The choice is stored in `<data_dir>/settings.json` and set from the **AI** badge in the app header (or `studio llm use …`). The result reports which provider was used (`report.provider`, `rewrite_copy().provider`).

The CLIs are looked up in `PATH`, the usual install folders (`~/.local/bin`, `~/.claude/local`, Homebrew…) and the login shell, because an app opened from the Dock does not get the shell `PATH`.

Using a personal Claude plan through Claude Code is meant for running the app on your own machine. A version shipped to other users should use their own API key (or Bedrock/Vertex), not the developer's plan.

## Claude call (API key path)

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

## MVP: editor + export

```
URL ─► crawl (+ motion) ─► Rust prepare ─► Claude ─► UI IR 0.3 ─► project
                                                               │ apply-ir.ts
                                                               ▼
              <data>/projects/<id>/ ir.json site.json tokens.css theme.json project.json
                                                               │ copied into
                                                               ▼
              <data>/runtime/nextjs-base  (one shared copy of the template + node_modules)
                ├─ next dev on 127.0.0.1:4377  ──► preview iframe in the app (hot reload)
                └─ next build (output: export) ──► static zip
```

- **Editor (ui/index.html, Vietnamese UI).** Tabs: *Nội dung* (per-section text, actions, items, reorder/duplicate/delete, motion per section; autosave), *Giao diện* (8 colours, fonts, radius, motion speed and easing → rewrites `design_tokens` and re-applies tokens only), *AI viết* (brief + language → Claude rewrites the copy only, the structure is kept), *Xuất* (source zip or static HTML zip). Preview has Desktop / Tablet / Phone widths.
- **Click to edit.** Click anything in the preview (a heading, card, button, photo, link) and the left panel opens that section, scrolls to the field and focuses it; focusing a field outlines its block in the preview. See [Visual editing and block styles](#visual-editing-and-block-styles).
- **Runtime.** The first project installs the template once (~615 MB `node_modules`, re-installed only when the template hash changes). Projects only store a few small JSON/CSS files, so 100 projects stay small.
- **Export.** *Source*: template + project files + `studio/ir.json`, builds standalone with `npm ci && npm run build`. *Static*: `next build` with `output: "export"`, ready for Cloudflare Pages / Netlify / S3. Zips go to Downloads (or `<data>/exports/` when there is no Downloads folder).
- **CLI (same code as the app):**

```bash
cargo run -p studio-core --bin studio -- project new --url https://example.com --name "My site"
cargo run -p studio-core --bin studio -- project new --ir templates/nextjs-base/fixtures/motion.ui-ir.json --name "Demo"
cargo run -p studio-core --bin studio -- project list
cargo run -p studio-core --bin studio -- project export <id> [--static]
cargo run -p studio-core --bin studio -- project copy <id> --brief "quán cà phê ở Đà Lạt" --lang vi
```

### Visual editing and block styles

**Preview ↔ panel.** `next dev` runs with `NEXT_PUBLIC_STUDIO_EDIT=1`, which mounts `src/components/edit-bridge.tsx` in the preview (never in exports). Rendered blocks carry `data-section-id` and `data-edit="<content path>"` (`title`, `actions.0`, `links.2`, `items.1`, `items.1.media`, `background`...). Hover outlines a block, a click posts `{type:"studio:pick", section, path, kind}` to the app (links don't navigate in edit mode); the app answers with `{type:"studio:select"}` to outline / scroll.

**Block styles.** Each section can have `style` in site.json (schema `src/core/styles.ts`): a variant from a small library plus adjustable values. The editor shows the groups that apply to the section under *Kiểu dáng*, with *Áp dụng cho mọi section* and *Đặt lại*.

| Block | Variants | Values |
|---|---|---|
| `image` | default, plain, rounded, soft, circle, framed, polaroid, tilted, outline_offset | radius, border width/colour, shadow, aspect, fit, hover zoom |
| `card` | default, elevated, outline, filled, glass, minimal, accent_top, gradient, inverted | radius, border width/colour, shadow, padding, align |
| `text` | default, display, elegant, compact, accent, uppercase | align, title scale, weight, title colour, eyebrow (plain/pill/line) |
| `button` | default, solid, outline, ghost, pill, square, gradient, raised, underline | size sm–xl, radius, border, shadow, uppercase, full width |
| `items` | grid, carousel (scroll-snap + arrows, optional autoplay), list | items per view, gap |
| `nav` | default, centered, split, floating, minimal, underline | sticky, bottom border, shadow |
| `footer` | default, centered, minimal, big_brand | inverted (dark band) |

`SectionShell` turns the style into `data-st-*` attributes and `--st-*` variables; `globals.css` ("Block styles") does the rest, and only values the user set override the template (each set value also gets a presence attribute such as `data-st-card-r`). Navigation and footer variants change the markup (`navigation.tsx`, `footer.tsx`).

### Demo photos

For demos the generated page shows real photos instead of grey placeholders. **They are not checked for licences: replace them before publishing.**

1. **Source photos.** The crawl records photo URLs (`<img>` incl. srcset / lazy `data-src`, CSS background images, video file or poster) in the layout facts; `apply-ir` puts them in the matching slots: cover → `content.background`, the photo inside each repeated card → `items[i].media`, the section's main photo → `content.media`. Logos, icons and navigation images are never used. `apply-ir --no-source-images` turns this off.
2. **Stock photos** (`sidecar/media.mjs`) fill the slots that are still empty: Openverse search (CC images, no key) by the slot's English keywords (`media.query`), else the site's `meta.image_topic`, else a default per role; if Openverse is unreachable or rate-limited, a LoremFlickr URL with the same keywords. *AI viết* also writes English image keywords, and stock photos are refreshed to match the new copy.
3. Each media slot records `origin` (`source` / `stock` / `user`). A URL the user pastes is `user` and is never replaced.

In the app: *Nội dung → Ảnh thật cho trang* (fill empty, replace with stock, source photos again, remove all) and, per photo, a URL field, keywords, *Ảnh khác* (another stock photo) and ✕. CLI: `studio project media <id> [--mode auto|stock|source|refresh|clear] [--topic "yoga studio"]`. `STUDIO_MEDIA=off` skips stock photos when a project is created.

### Animation crawl

`sidecar/motion.mjs` records motion while crawling; `core/src/motion.rs` turns it into tokens and per-section hints for Claude.

| What | How it is captured |
|---|---|
| CSS transitions / keyframe animations | computed `transition-*` / `animation-*`, `@keyframes` from stylesheets, `document.getAnimations()` (also catches Web Animations API, used by Framer Motion / GSAP in many cases) |
| Reveal on scroll | snapshot of below-fold elements before scrolling, then compare opacity / transform / clip-path / filter after each scroll step → `fade_up`, `fade_left`, `scale`, `clip`, `blur`..., offset, duration, stagger |
| Intro / JS animation | 3 hero frames at 0 / 400 / 1400 ms after `load`, kept only when they differ; sent to Claude as images |
| Hover | hovers up to 8 interactive elements and diffs transform / shadow / colour / opacity |
| Libraries | fingerprints for GSAP, ScrollTrigger, AOS, Framer Motion, Lottie, Swiper, Lenis, Locomotive, anime.js |
| Accessibility | whether the site has a `prefers-reduced-motion` rule |

UI IR 0.3 adds `design_tokens.motion` (fast/normal/slow ms, easing, intensity) and `section.animations[]` (trigger load / scroll_into_view / scroll_progress / hover / click / loop, effect, duration, stagger, easing). The template maps them to `data-motion-*` attributes and pure CSS (an IntersectionObserver adds `is-inview`); everything is off under `prefers-reduced-motion`. Claude is told to map only observed motion, never invent it. Canvas/WebGL and scroll-jacking effects are not reproduced, only noted.

## Layout fidelity and similarity score

The generated page keeps the source **layout** with **new content**: no text or logos are copied from the source. Photos are the exception, for demos only (see [Demo photos](#demo-photos)). To make it still look like the source, the crawler measures layout facts and the template follows them.

| Step | What it does |
|---|---|
| `sidecar/layout.mjs` (crawl) | `layout.json`: boxes of text blocks (size, weight, colour, character count, never the text), buttons (filled / outline / text, menu or not), media boxes (kind; photo URL for demo photos), inputs, repeated card groups |
| `core/src/layout.rs` (prepare) | buckets the facts into the screenshot sections: height, space to the next section, background colour, full-bleed photo/video behind the content (with a 4x3 grid of average colours for a placeholder of the same tone), card count and size, counts of links / buttons / inputs. A one-line summary per section goes to the AI. |
| `sidecar/analyze.mjs` (AI) | writes realistic NEW copy about as long as the source's, with one slot per nav link, button and card (`nav_link_1`, `item_2_title`...), and an announcement bar as its own section |
| `pipeline::attach_layout` | stores the facts in the IR as `source.layout` |
| `src/core/fidelity.ts` (template) | applies them: section height and padding, gap to the next section, background band colour (nearest design token, else the measured colour), cover hero with title position / size / line width, cards per row and height, button styles, menu chevrons, search field, banner variant for a thin top bar, photo side in two-column sections |

**Similarity score** (`core/src/similarity.rs`): both pages are screenshotted at 1440 px (the generated one with reduced motion) and compared at 1/4 scale over the source's height (a shorter or longer page loses points).

- `layout`: SSIM of both pages blurred to ~12 px detail: where the dark/light masses, bands, headings, cards and media sit. Different words in the same place still match; a missing hero or a band in the wrong place does not.
- `color`: colour agreement over 96 x 96 px blocks.
- Empty space counts little: areas that are flat and equal in both pages get a low weight, so a mostly white page cannot score high just because the source is mostly white too.
- `score = (layout + color) / 2`, in percent; `above_fold` is the same on the first 900 px; `detail` is plain SSIM at 4 px, for reference (it stays lower by design because the words and photos differ).

```bash
studio project score <id>                    # preview + screenshot + score; writes projects/<id>/fidelity/{output,diff}.png, score.json
studio similarity source.png generated.png --diff diff.png
```

`diff.png` is source | generated | difference heat map (red = different).

## Plugins: Cart + Admin

Business features are ready-made plugins; the AI only restyles them. Step 5 ships two that share one backend:

```
templates/nextjs-base/src/plugins/cart/      plugin.json + index.ts (contract: src/plugins/types.ts)
  core/   types, cart reducer, money, REST client   <- platform-neutral, reused by Expo later
  ui/     React provider (localStorage), product grid with add-to-cart, /cart, /checkout/success
templates/nextjs-base/src/plugins/admin/     plugin.json: the backend's Admin UI, nothing on the public site
backends/keystone-commerce/                  Keystone 8 + Postgres + Stripe test mode (see its README)
```

- **In the app:** tab *Tính năng* turns plugins on per project and sets the backend URL (`NEXT_PUBLIC_STORE_API_URL`). The preview restarts with it; without a URL the grid shows the AI's placeholder products with the button disabled.
- **Flow:** product grid loads live products → cart (localStorage, synced to live prices and stock) → `POST /api/store/checkout` (server prices, pending order) → Stripe Checkout (or the built-in test page) → webhook marks the order paid and takes stock → `/checkout/success` shows the order.
- **Export:** with a backend plugin on, the source zip becomes `<id>/web` (Next.js) + `<id>/backend` (Keystone) + a README; `npm run seed -- ../web/src/content/site.json` turns the generated product grid into products. The static zip has the store URL built in.
- **CLI:** `studio project plugins` lists plugins; `studio project plugins <id> --enable cart,admin --store-url http://localhost:3000`.
- Version: Keystone `@keystone-6/core` 8.3.0 as planned in the roadmap. 9.0 came out on 2026-11-25 (two weeks ago) with breaking auth/session changes; moving later is contained in `keystone.ts`, `auth.ts` and `src/http/`.

## Known risks / next steps

1. **AI quality not yet measured.** First thing to do with a real key: run the ~10-URL eval set and score section roles, token roles, layout columns.
2. **Section splitting is heuristic.** Works on landmark-based pages; div-soup pages and mega-menus can produce odd splits (merge of fragments < 160px helps). Claude is allowed to merge/split and must say so.
3. **Packaging the sidecar.** Dev uses system `node`; release needs Node bundled as a Tauri `externalBin` (or Bun/`node --experimental-sea` single binary) plus code signing on macOS/Windows.
4. **Chrome dependency.** Uses the user's installed Chrome (`channel: "chrome"`). Fallback when absent: download Chromium on first run (~150 MB).
5. **Anti-bot / cookie banners / lazy content.** Local crawl helps, but banners still cover the hero; need a "dismiss overlays" step and record mode.
6. **Very long pages** are capped at 16,000 px.
7. **Keychain on Linux** needs a Secret Service (GNOME Keyring/KWallet); falls back to `ANTHROPIC_API_KEY`.
8. **Copyright:** the IR stores structure, measured layout facts (geometry, counts, average colours, photo URLs) and new copy; no source text or logos. Pages show the source's photos and stock photos for demo use only, with no licence check: replace them before publishing. Screenshots stay local.
9. **Claude Code / Cursor Agent providers tested against fake CLIs only** (same protocol, see `sidecar/test/fixtures`); flags were checked against the real `claude` 2.1.346, which accepts them. Cursor's CLI flags (`-p --output-format json`) are from its docs, not a live run.
10. **MVP not yet tested with a real API key.** Crawl, motion capture, preview, editor and both exports were tested locally; the Claude calls (analysis and copy rewrite) were tested against a mock of the Messages API only.
11. **First-run install** of the runtime needs network and ~615 MB; to ship, pre-build `node_modules` into the installer or use a smaller runtime.
12. **Static export** uses absolute `/_next/` paths, so it must be served from the domain root (opening `index.html` from disk shows no styles).
13. **Stripe not called for real here.** api.stripe.com is blocked in the build environment: Checkout creation is tested with a stubbed client, webhooks with real Stripe signatures (`generateTestHeaderString`) against the running backend. First thing with a test key: one real checkout + `stripe listen`.
14. **Commerce gaps (next):** no shipping/tax, no customer accounts, no refunds from the admin (done in Stripe), product images are URLs (R2 upload later), stock can go below zero if two people pay for the last item at the same moment.

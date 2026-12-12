# nextjs-base: web template for AI Template Studio

Roadmap step 3. A fixed Next.js + Tailwind + shadcn structure that the generator
fills from the **UI IR** (`/schema/ui-ir.schema.json`). The AI does not write a
whole app from scratch: it writes data (`site.json`, tokens) and, only where
needed, small custom section components into a known folder. Output is stable,
diffable, and plugins (Cart, Auth, Admin, Blog...) can slot in later.

```
UI IR (platform-neutral)
  │  npm run apply-ir -- ir.json         deterministic, no AI
  ▼
src/theme/tokens.css   IR design_tokens -> CSS variables (+ shadcn aliases)
src/theme/theme.json   resolved tokens (platform-neutral) + font URLs
src/content/site.json  1 IR screen -> 1 route, 1 IR section -> 1 Section (same role, layout)
  │  AI generator: rewrite copy, set variants, add src/sections/custom/*
  ▼
next build  ->  static landing page
```

## Run

```bash
npm install
npm run apply-ir -- ../../samples/crates-io.ui-ir.sample.json --name "Cargo Hub"
npm run check-site     # validates site.json + token refs
npm run dev            # http://localhost:3000
npm run build
```

`fixtures/all-sections.ui-ir.json` uses every section role; apply it to see the whole gallery.
Node 22.18+ is required (scripts run TypeScript directly).

## Structure

| Path | Who edits | What |
|---|---|---|
| `src/core/` | locked | **Platform-neutral** (no React/Next/CSS): IR types, `site.ts` content contract (zod), token resolver, `from-ir.ts` IR -> site. A future `templates/expo-base` reuses this folder unchanged (to be extracted into a shared package then). |
| `src/theme/tokens.css`, `theme.json` | generated | Written by `apply-ir`. |
| `src/theme/emit-css.ts` | locked | Web-only token -> CSS emitter. |
| `src/content/site.json` | generated + AI | The page content. Schema: `schema/site.schema.json` (`npm run export-schema`). |
| `src/sections/*.tsx` | locked | One base component per IR section role (20 roles of IR 0.1, plus the 7 app-like roles of IR 0.2 mapped to placeholders until plugins replace them). |
| `src/sections/custom/` | AI | Bespoke sections, registered as `"<role>.<variant>"` or `"<role>"`. |
| `src/sections/registry.tsx` | locked | Role -> component lookup: custom variant, plugin variant, custom role, plugin role, base, generic fallback. |
| `src/components/ui/` | locked (shadcn) | shadcn/ui components themed only through CSS variables. `npx shadcn add <x>` works. |
| `src/components/blocks.tsx` | locked | `SectionShell` (background, padding, width, columns from IR layout), headings, actions, media placeholder, forms. |
| `src/plugins/` | plugins | `TemplatePlugin` interface + registry. |
| `template.json` | locked | Machine-readable contract for the generator: editable paths, IR -> component mapping, primitive map, commands. |

## How the IR maps

- **Tokens.** IR token ref `group.name` becomes CSS variable `--group-name` (`color.text_muted` -> `--color-text-muted`, `space.6` -> `--space-6`). shadcn's variables (`--primary`, `--card`, `--muted-foreground`...) alias them, so stock shadcn components follow the source site's palette. Each colour `X` also gets `--color-on-X` (readable text colour on it); a section with `background.token: color.accent` gets `color: var(--color-on-accent)` automatically. Typography roles become utilities `type-h1`, `type-body`, `type-button`...; elevation becomes `shadow-1`, `shadow-2`.
- **Layout.** `columns.compact/regular/wide` -> grid columns at base / `md` / `lg`. `padding_y` and `gap` -> `var(--space-N)`. `width` -> container width. `alignment` -> centred or split layouts.
- **Content.** `content_slots` become a fixed content shape (`title`, `subtitle`, `actions`, `items[]`, `fields[]`, `brand`...) using the IR placeholders, never copied text. Repeated nodes (`count`) become `items`.
- **Motion.** `design_tokens.motion` becomes `--motion-fast/normal/slow/easing`. `section.animations` becomes `site.json` `motion` (`entrance`, `hover`, `loop`, `duration`, `stagger`) and `data-motion-*` attributes; `globals.css` holds the effects and `motion-observer.tsx` adds `is-inview` on scroll. Nothing animates under `prefers-reduced-motion`.
- **Static export.** `STUDIO_EXPORT=static STUDIO_DIST_DIR=.studio-export next build` writes plain HTML to `.studio-export/`.
- **Preview mapping.** Every section renders `id`, `data-section-role` and `data-ir-index`, so the desktop app can highlight the IR section for a clicked element (and vice versa).

## Plugins

Contract: `src/plugins/types.ts`. A plugin is a folder `src/plugins/<id>/`:

```
plugin.json   { id, name, description, routes, backend, env }   <- the Studio app reads this
index.ts      default export: { ...plugin.json, Provider?, sections? } satisfies TemplatePlugin
core/         platform-neutral logic (no React DOM / Next.js), shared with an Expo target later
ui/           web components and page bodies
```

- `sections` replace a role (`product_grid`) or add a variant (`navigation.with_cart`); the registry picks custom, then plugin, then base.
- `Provider` wraps every page (cart state).
- Pages are real files in `src/app/(plugins)/<route>/page.tsx` that call `PluginPage`, which 404s when the plugin is off.
- `backend` names a folder in the repo's `backends/`; the Studio source export ships it next to the site.
- Enable per site with `site.json` `"plugins": ["cart", "admin"]` (the app's *Tính năng* tab does it). Registered plugins cost nothing when off.

Shipped: **cart** (add to cart, `/cart`, Stripe Checkout test mode, `/checkout/success`; needs `NEXT_PUBLIC_STORE_API_URL`) and **admin** (the Keystone Admin UI of `backends/keystone-commerce`).

## Mobile later

Everything the AI produces (`site.json`, `theme.json`) is platform-neutral. An Expo target only needs its own
`sections/*` (React Native components for the same 20 roles), its own emitter (`theme.json` -> RN theme), and the
same `src/core`. `layout.columns.compact` is what a phone uses.

// TemplateSpec: the reviewed bundle that goes into code generation.
// sources -> (analysis) -> UI IR screens + Style Guide + Flow Map + Feature Spec -> generators.
// Shape is checked by zod; cross references (screen ids, entity ids, roles, tokens) by checkReferences().
import { z } from "zod";
import { Id, Platform, SPEC_VERSION, Source } from "./common.mjs";
import { COLOR_ROLES, StyleGuide } from "./style-guide.mjs";
import { FlowMap } from "./flow-map.mjs";
import { FeatureSpec } from "./feature-spec.mjs";
import { UiScreen } from "./ui-ir.mjs";

export const TemplateSpecShape = z.object({
  spec_version: z.literal(SPEC_VERSION),
  id: Id,
  name: z.string(),
  description: z.string(),
  status: z.enum(["draft", "reviewed", "approved"]).describe("Generators run only on 'approved' unless forced"),
  targets: z.array(z.object({
    platform: Platform,
    generator: z.string().describe("Generator plugin id, e.g. 'nextjs-tailwind', 'react-native-expo', 'flutter'"),
  })),
  sources: z.array(Source),
  style_guide: StyleGuide,
  flow_map: FlowMap,
  feature_spec: FeatureSpec,
  ui_screens: z.array(UiScreen).describe("Layouts captured from references (UI IR)"),
  notes: z.array(z.string()),
});

/** All token names a Style Guide defines, e.g. "color.primary", "space.4", "type.h1". */
export function tokenNames(sg) {
  const names = new Set();
  for (const r of COLOR_ROLES) names.add(`color.${r}`);
  for (const p of sg.color.palette) names.add(`color.${p.name}`);
  for (const t of sg.typography.scale) names.add(`type.${t.role}`);
  sg.space.scale.forEach((_, i) => names.add(`space.${i}`));
  for (const k of Object.keys(sg.radius)) names.add(`radius.${k}`);
  for (const e of sg.elevation) names.add(`elevation.${e.level}`);
  for (const k of ["fast", "normal", "slow"]) names.add(`motion.${k}`);
  for (const k of ["compact", "regular"]) names.add(`breakpoint.${k}`);
  return names;
}

/**
 * Cross-reference and consistency checks. Returns [{path, message, level}] where level is
 * "error" (generation would break) or "warning" (probably a mistake, generation still works).
 */
export function checkReferences(spec) {
  const issues = [];
  const err = (path, message) => issues.push({ level: "error", path, message });
  const warn = (path, message) => issues.push({ level: "warning", path, message });
  const dupes = (list, path) => {
    const seen = new Set();
    list.forEach((x, i) => { if (seen.has(x.id)) err(`${path}[${i}].id`, `duplicate id '${x.id}'`); seen.add(x.id); });
    return seen;
  };

  const { style_guide: sg, flow_map: fm, feature_spec: fs } = spec;
  const sourceIds = dupes(spec.sources, "sources");
  const screenIds = dupes(fm.screens, "flow_map.screens");
  const transitionIds = dupes(fm.transitions, "flow_map.transitions");
  dupes(fm.flows, "flow_map.flows");
  const uiScreenIds = dupes(spec.ui_screens, "ui_screens");
  const roleIds = dupes(fs.roles, "feature_spec.roles");
  const entityIds = dupes(fs.entities, "feature_spec.entities");
  const featureIds = dupes(fs.features, "feature_spec.features");
  const tokens = tokenNames(sg);

  const checkToken = (ref, path, allowEmpty = true) => {
    if (ref == null || (allowEmpty && ref === "")) return;
    if (!tokens.has(ref)) err(path, `unknown token '${ref}'`);
  };
  const checkSourceRefs = (refs, path) =>
    refs.forEach((r, i) => {
      if (!sourceIds.has(r.source_id)) err(`${path}[${i}].source_id`, `unknown source '${r.source_id}'`);
      if (r.screen_id && !uiScreenIds.has(r.screen_id)) err(`${path}[${i}].screen_id`, `unknown UI screen '${r.screen_id}'`);
    });

  // Style guide
  if (sg.color_scheme.supports_dark) {
    for (const r of COLOR_ROLES) if (!sg.color.roles[r].dark) err(`style_guide.color.roles.${r}.dark`, "supports_dark is true but no dark value");
  }
  if (sg.space.scale[0] !== 0) warn("style_guide.space.scale[0]", "space.0 should be 0");
  sg.color.gradients.forEach((g, i) => g.stops.forEach((s, j) => checkToken(s.color, `style_guide.color.gradients[${i}].stops[${j}].color`)));
  sg.components.forEach((c, i) => {
    c.variants.forEach((v, j) => {
      for (const k of ["background", "foreground", "border", "radius", "elevation", "text_style"]) checkToken(v[k], `style_guide.components[${i}].variants[${j}].${k}`);
    });
    c.sizes.forEach((s, j) => { checkToken(s.padding_x, `style_guide.components[${i}].sizes[${j}].padding_x`); checkToken(s.text_style, `style_guide.components[${i}].sizes[${j}].text_style`); });
  });
  checkToken(sg.layout.gutter, "style_guide.layout.gutter");
  checkToken(sg.layout.section_spacing, "style_guide.layout.section_spacing");
  if (sg.layout.breakpoints.compact_max >= sg.layout.breakpoints.regular_max) err("style_guide.layout.breakpoints", "compact_max must be < regular_max");
  checkSourceRefs(sg.sources, "style_guide.sources");
  const variantsByPrimitive = new Map(sg.components.map((c) => [c.primitive, new Set(c.variants.map((v) => v.name))]));

  // UI IR screens
  spec.ui_screens.forEach((s, i) => s.sections.forEach((sec, j) => {
    const p = `ui_screens[${i}].sections[${j}]`;
    checkToken(sec.layout.background.token, `${p}.layout.background.token`);
    checkToken(sec.layout.padding_y, `${p}.layout.padding_y`);
    checkToken(sec.layout.gap, `${p}.layout.gap`);
    sec.nodes.forEach((n, k) => {
      n.style_tokens.forEach((t, m) => checkToken(t, `${p}.nodes[${k}].style_tokens[${m}]`));
      const vs = variantsByPrimitive.get(n.primitive);
      if (n.variant && vs && !vs.has(n.variant)) warn(`${p}.nodes[${k}].variant`, `variant '${n.variant}' not defined for ${n.primitive} in the Style Guide`);
    });
  }));

  // Flow map
  const isScreen = (id) => screenIds.has(id);
  fm.navigation.primary.forEach((n, i) => { if (!isScreen(n.screen_id)) err(`flow_map.navigation.primary[${i}].screen_id`, `unknown screen '${n.screen_id}'`); });
  fm.navigation.secondary.forEach((n, i) => { if (!isScreen(n.screen_id)) err(`flow_map.navigation.secondary[${i}].screen_id`, `unknown screen '${n.screen_id}'`); });
  if (fm.navigation.pattern.compact === "tab_bar" && fm.navigation.primary.length > 5) warn("flow_map.navigation.primary", "tab bars should have at most 5 items");
  if (!isScreen(fm.initial_screen.guest)) err("flow_map.initial_screen.guest", `unknown screen '${fm.initial_screen.guest}'`);
  if (fm.initial_screen.signed_in && !isScreen(fm.initial_screen.signed_in)) err("flow_map.initial_screen.signed_in", `unknown screen '${fm.initial_screen.signed_in}'`);
  fm.screens.forEach((s, i) => {
    const p = `flow_map.screens[${i}]`;
    s.roles.forEach((r, j) => { if (!roleIds.has(r)) err(`${p}.roles[${j}]`, `unknown role '${r}'`); });
    if (s.access === "role" && s.roles.length === 0) err(`${p}.roles`, "access 'role' needs at least one role");
    if (s.ui_screen_id && !uiScreenIds.has(s.ui_screen_id)) err(`${p}.ui_screen_id`, `unknown UI screen '${s.ui_screen_id}'`);
    const routeParams = [...s.route.matchAll(/:([a-z][a-z0-9_]*)/g)].map((m) => m[1]);
    for (const rp of routeParams) if (!s.params.some((x) => x.name === rp)) err(`${p}.route`, `route param ':${rp}' not listed in params`);
    s.params.forEach((x, j) => { if (x.entity && !entityIds.has(x.entity)) err(`${p}.params[${j}].entity`, `unknown entity '${x.entity}'`); });
    checkSourceRefs(s.sources, `${p}.sources`);
  });
  const routes = new Map();
  fm.screens.forEach((s, i) => { if (routes.has(s.route)) err(`flow_map.screens[${i}].route`, `route '${s.route}' already used by '${routes.get(s.route)}'`); routes.set(s.route, s.id); });
  const reachable = new Set([fm.initial_screen.guest, fm.initial_screen.signed_in, ...fm.navigation.primary.map((n) => n.screen_id), ...fm.navigation.secondary.map((n) => n.screen_id)]);
  fm.transitions.forEach((t, i) => {
    const p = `flow_map.transitions[${i}]`;
    if (!isScreen(t.from)) err(`${p}.from`, `unknown screen '${t.from}'`);
    if (t.to !== "external" && !isScreen(t.to)) err(`${p}.to`, `unknown screen '${t.to}'`);
    if ((t.to === "external") !== (t.presentation === "external")) warn(`${p}.presentation`, "use presentation 'external' exactly when to = 'external'");
    reachable.add(t.to);
  });
  fm.screens.forEach((s, i) => { if (!reachable.has(s.id) && !s.entry_point) warn(`flow_map.screens[${i}]`, `screen '${s.id}' is not reachable (no navigation item, transition or entry point)`); });
  fm.flows.forEach((f, i) => {
    const p = `flow_map.flows[${i}]`;
    if (f.actor !== "guest" && !roleIds.has(f.actor)) err(`${p}.actor`, `unknown role '${f.actor}'`);
    f.feature_ids.forEach((id, j) => { if (!featureIds.has(id)) err(`${p}.feature_ids[${j}]`, `unknown feature '${id}'`); });
    f.steps.forEach((st, j) => {
      if (!isScreen(st.screen_id)) err(`${p}.steps[${j}].screen_id`, `unknown screen '${st.screen_id}'`);
      if (st.transition_id) {
        const t = fm.transitions.find((x) => x.id === st.transition_id);
        if (!t) err(`${p}.steps[${j}].transition_id`, `unknown transition '${st.transition_id}'`);
        else {
          if (t.from !== st.screen_id) err(`${p}.steps[${j}].transition_id`, `transition '${t.id}' starts at '${t.from}', not '${st.screen_id}'`);
          const next = f.steps[j + 1];
          if (next && t.to !== next.screen_id) err(`${p}.steps[${j}].transition_id`, `transition '${t.id}' goes to '${t.to}', next step is '${next.screen_id}'`);
        }
      } else if (j < f.steps.length - 1) warn(`${p}.steps[${j}].transition_id`, "no transition to the next step");
    });
  });
  checkSourceRefs(fm.sources, "flow_map.sources");
  void transitionIds;

  // Feature spec
  fs.entities.forEach((e, i) => e.fields.forEach((f, j) => {
    const p = `feature_spec.entities[${i}].fields[${j}]`;
    if (f.type === "ref" && (!f.ref_entity || !entityIds.has(f.ref_entity))) err(`${p}.ref_entity`, `type 'ref' needs a known ref_entity (got '${f.ref_entity}')`);
    if (f.type !== "ref" && f.ref_entity) warn(`${p}.ref_entity`, "ref_entity is only used with type 'ref'");
    if (f.type === "enum" && f.enum_values.length === 0) err(`${p}.enum_values`, "type 'enum' needs enum_values");
    if (["id", "created_at", "updated_at"].includes(f.name)) warn(p, `'${f.name}' is implicit, remove it`);
  }));
  const usedScreens = new Set();
  fs.features.forEach((f, i) => {
    const p = `feature_spec.features[${i}]`;
    f.user_stories.forEach((u, j) => { if (u.as !== "guest" && !roleIds.has(u.as)) err(`${p}.user_stories[${j}].as`, `unknown role '${u.as}'`); });
    f.screen_ids.forEach((s, j) => { usedScreens.add(s); if (!isScreen(s)) err(`${p}.screen_ids[${j}]`, `unknown screen '${s}'`); });
    f.entity_ids.forEach((e, j) => { if (!entityIds.has(e)) err(`${p}.entity_ids[${j}]`, `unknown entity '${e}'`); });
    f.operations.forEach((o, j) => {
      if (o.entity && !entityIds.has(o.entity)) err(`${p}.operations[${j}].entity`, `unknown entity '${o.entity}'`);
      o.roles.forEach((r, k) => { if (r !== "guest" && !roleIds.has(r)) err(`${p}.operations[${j}].roles[${k}]`, `unknown role '${r}'`); });
      if (o.kind !== "custom" && !o.entity) err(`${p}.operations[${j}].entity`, `'${o.kind}' operation needs an entity`);
    });
    if (f.acceptance_criteria.length === 0 && !f.plugin) warn(`${p}.acceptance_criteria`, "no acceptance criteria");
    checkSourceRefs(f.sources, `${p}.sources`);
  });
  fm.screens.forEach((s, i) => { if (!usedScreens.has(s.id) && s.kind !== "marketing_page") warn(`flow_map.screens[${i}]`, `screen '${s.id}' is not used by any feature`); });

  // Targets vs product platforms
  spec.targets.forEach((t, i) => { if (!fs.product.platforms.includes(t.platform)) warn(`targets[${i}].platform`, `'${t.platform}' is not in feature_spec.product.platforms`); });

  return issues;
}

export const TemplateSpec = TemplateSpecShape.superRefine((spec, ctx) => {
  for (const i of checkReferences(spec)) {
    if (i.level === "error") ctx.addIssue({ code: "custom", message: `${i.path}: ${i.message}`, path: [] });
  }
});

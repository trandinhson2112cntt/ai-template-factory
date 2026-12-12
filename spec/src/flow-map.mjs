// Flow Map: which screens exist, how users move between them, and the key journeys.
// Built from the "flow" references (crawls, later record mode) and edited by the user.
import { z } from "zod";
import { Id, PerSizeClass, SourceRef } from "./common.mjs";
import { ScreenKind } from "./ui-ir.mjs";

export const NavPattern = z.enum(["top_bar", "sidebar", "tab_bar", "drawer", "stack_only", "none"]);

export const Screen = z.object({
  id: Id,
  name: z.string(),
  kind: ScreenKind,
  purpose: z.string(),
  access: z.enum(["public", "signed_in", "role"]).describe("'role' means only the roles listed"),
  roles: z.array(Id).describe("Feature Spec role ids; empty unless access = 'role'"),
  route: z.string().describe("Neutral path used for web URLs and mobile deep links, e.g. '/products/:product_id'"),
  params: z.array(z.object({ name: Id, entity: Id.nullable(), description: z.string() })),
  entry_point: z.boolean().describe("Can be opened directly (home, deep link, notification)"),
  ui_screen_id: Id.nullable().describe("UI IR screen that shows its layout, if one was captured"),
  main_content: z.array(z.string()).describe("Short list of what is on the screen"),
  states: z.array(z.enum(["loading", "empty", "error", "success", "offline", "unauthorized"])).describe("States the generator must design"),
  sources: z.array(SourceRef),
});

export const Transition = z.object({
  id: Id,
  from: Id,
  to: Id.describe("Screen id, or 'external' for a link out"),
  trigger: z.enum(["tap", "submit", "auto", "back", "deep_link", "notification", "timeout"]),
  element: z.string().describe("What the user acts on, e.g. 'Add to cart button'"),
  condition: z.string().nullable().describe("e.g. 'form valid', 'user signed in'"),
  presentation: z.enum(["push", "replace", "modal", "sheet", "tab_switch", "external"]),
  passes: z.array(z.string()).describe("Params or data carried, e.g. ['product_id']"),
});

export const Flow = z.object({
  id: Id,
  name: z.string(),
  goal: z.string(),
  actor: Id.describe("Feature Spec role id, or 'guest'"),
  feature_ids: z.array(Id),
  steps: z.array(z.object({
    screen_id: Id,
    action: z.string(),
    transition_id: Id.nullable().describe("Transition used to reach the next step; null on the last step"),
  })),
  edge_cases: z.array(z.string()),
});

export const FlowMap = z.object({
  navigation: z.object({
    pattern: PerSizeClass(NavPattern).describe("Primary navigation per size class, e.g. top_bar on wide, tab_bar on compact"),
    primary: z.array(z.object({ label: z.string(), screen_id: Id, icon: z.string().nullable() })).describe("Top-level destinations, max ~5 for tab bars"),
    secondary: z.array(z.object({ label: z.string(), screen_id: Id })).describe("Footer, account menu, overflow"),
  }),
  initial_screen: z.object({ guest: Id, signed_in: Id.nullable() }),
  screens: z.array(Screen),
  transitions: z.array(Transition),
  flows: z.array(Flow),
  sources: z.array(SourceRef),
});

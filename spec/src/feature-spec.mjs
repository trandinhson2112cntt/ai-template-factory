// Feature Spec: what the product does. Roles, data model, features with user stories,
// acceptance criteria and operations. Backend-agnostic: generators map entities to
// Keystone lists, Prisma models, Firestore collections, SQLite tables...
// Ready-made plugins (cart, auth, billing...) are referenced by id instead of re-specified.
import { z } from "zod";
import { Id, Platform, SourceRef } from "./common.mjs";

/** Built-in plugins from the roadmap. A feature with a plugin reuses it instead of generating logic. */
export const PluginId = z.enum(["auth", "cart", "checkout", "billing", "admin", "blog", "booking", "search", "notifications", "media", "i18n"]);

export const FieldType = z.enum([
  "string", "text", "rich_text", "integer", "decimal", "money", "boolean", "date", "datetime",
  "email", "url", "phone", "image", "file", "enum", "json", "ref", "geo",
]);

export const Field = z.object({
  name: Id,
  type: FieldType,
  required: z.boolean(),
  unique: z.boolean(),
  many: z.boolean().describe("List of values / to-many relation"),
  enum_values: z.array(z.string()).describe("Only for type 'enum'; else empty"),
  ref_entity: Id.nullable().describe("Only for type 'ref'"),
  default: z.string().nullable(),
  description: z.string(),
});

export const Entity = z.object({
  id: Id,
  name: z.string(),
  description: z.string(),
  fields: z.array(Field).describe("Do not list id / created_at / updated_at; every entity gets them"),
  owned_by: z.enum(["user", "organization", "global"]).describe("Scoping for access rules"),
  plugin: PluginId.nullable().describe("Set if the entity is provided by a plugin (e.g. 'auth' provides user)"),
});

export const Role = z.object({
  id: Id,
  name: z.string(),
  description: z.string(),
  signed_in: z.boolean().describe("false for 'guest'"),
});

export const Operation = z.object({
  id: Id,
  name: z.string(),
  kind: z.enum(["create", "read", "list", "update", "delete", "search", "custom"]),
  entity: Id.nullable(),
  roles: z.array(Id).describe("Who may run it"),
  scope: z.enum(["own", "organization", "any"]).describe("Which records: only the caller's, their organization's, or any"),
  inputs: z.array(z.string()),
  effects: z.string().describe("What changes, side effects (emails, payments)"),
});

export const Feature = z.object({
  id: Id,
  name: z.string(),
  summary: z.string(),
  priority: z.enum(["must", "should", "could"]),
  plugin: PluginId.nullable(),
  user_stories: z.array(z.object({ as: Id.describe("Role id"), i_want: z.string(), so_that: z.string() })),
  acceptance_criteria: z.array(z.string()).describe("Testable statements, Given/When/Then style allowed"),
  screen_ids: z.array(Id).describe("Flow Map screens that implement it"),
  entity_ids: z.array(Id),
  operations: z.array(Operation),
  integrations: z.array(z.object({
    kind: z.enum(["payment", "email", "sms", "storage", "analytics", "auth_provider", "maps", "ai", "other"]),
    provider_hint: z.string().nullable().describe("e.g. 'Stripe'"),
    note: z.string().nullable(),
  })),
  sources: z.array(SourceRef),
});

export const FeatureSpec = z.object({
  product: z.object({
    name: z.string(),
    one_liner: z.string(),
    target_users: z.array(z.string()),
    platforms: z.array(Platform),
    languages: z.array(z.string()).describe("BCP 47, e.g. ['vi', 'en']"),
  }),
  roles: z.array(Role),
  entities: z.array(Entity),
  features: z.array(Feature),
  non_functional: z.object({
    seo: z.boolean(),
    offline: z.boolean(),
    analytics: z.boolean(),
    accessibility: z.enum(["AA", "AAA"]),
    notes: z.array(z.string()),
  }),
  out_of_scope: z.array(z.string()),
  open_questions: z.array(z.string()),
});

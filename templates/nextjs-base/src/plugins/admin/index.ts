// Admin plugin: the Keystone Admin UI of the shared commerce backend (products, orders, admin users).
// It adds nothing to the public site; enabling it makes the Studio export include the backend.
import type { TemplatePlugin } from "../types";
import meta from "./plugin.json";

const admin = { ...meta } satisfies TemplatePlugin;

export default admin;

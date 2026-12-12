// POST /api/waitlist  — add a signup to D1 (binding: DB).
// Accepts JSON or form-encoded bodies. A repeat email updates the answers it gives
// and keeps earlier answers it leaves blank.

const ENUMS = {
  role: ["indie", "freelancer", "startup", "company", "other"],
  mobile: ["need", "later", "no"],
  pricing: ["byok", "monthly", "lifetime", "unsure"],
  os: ["mac", "windows", "linux"],
  lang: ["en", "vi"],
};
const BUILDS = ["landing", "saas", "shop", "dashboard", "booking", "other"];
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const pick = (value, allowed) => (allowed.includes(value) ? value : null);
const clip = (value, max) => {
  if (typeof value !== "string") return null;
  const v = value.trim().slice(0, max);
  return v || null;
};

async function readBody(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/json")) return await request.json();
  const form = await request.formData();
  const out = {};
  for (const [k, v] of form.entries()) {
    if (k === "builds") (out.builds ||= []).push(v);
    else out[k] = v;
  }
  return out;
}

// Exported for tests.
export function validate(body) {
  if (!body || typeof body !== "object") return { error: "invalid_body" };
  // Honeypot: real users never fill this hidden field.
  if (typeof body.website === "string" && body.website.trim() !== "") return { spam: true };

  const email = clip(body.email, 320)?.toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return { error: "invalid_email" };

  const mobile = pick(body.mobile, ENUMS.mobile);
  if (!mobile) return { error: "invalid_mobile" };

  const rawBuilds = Array.isArray(body.builds) ? body.builds : body.builds ? [body.builds] : [];
  const builds = [...new Set(rawBuilds.filter((b) => BUILDS.includes(b)))];

  return {
    row: {
      email,
      role: pick(body.role, ENUMS.role),
      builds: JSON.stringify(builds),
      mobile,
      pricing: pick(body.pricing, ENUMS.pricing),
      os: pick(body.os, ENUMS.os),
      note: clip(body.note, 500),
      lang: pick(body.lang, ENUMS.lang) || "en",
      source: clip(body.source, 64),
    },
  };
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json(500, { ok: false, error: "db_not_configured" });

  let body;
  try {
    body = await readBody(request);
  } catch {
    return json(400, { ok: false, error: "invalid_body" });
  }

  const result = validate(body);
  if (result.spam) return json(200, { ok: true });
  if (result.error) return json(400, { ok: false, error: result.error });

  const r = result.row;
  const country = request.cf?.country || null;
  await env.DB.prepare(
    `INSERT INTO waitlist (email, role, builds, mobile, pricing, os, note, lang, source, country)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
     ON CONFLICT(email) DO UPDATE SET
       mobile  = excluded.mobile,
       role    = COALESCE(excluded.role, role),
       builds  = CASE WHEN excluded.builds = '[]' THEN builds ELSE excluded.builds END,
       pricing = COALESCE(excluded.pricing, pricing),
       os      = COALESCE(excluded.os, os),
       note    = COALESCE(excluded.note, note),
       lang    = excluded.lang`
  )
    .bind(r.email, r.role, r.builds, r.mobile, r.pricing, r.os, r.note, r.lang, r.source, country)
    .run();

  return json(200, { ok: true });
}

export async function onRequest({ request }) {
  return json(405, { ok: false, error: "method_not_allowed" });
}

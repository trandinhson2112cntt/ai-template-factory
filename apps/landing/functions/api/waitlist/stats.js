// GET /api/waitlist/stats — aggregate counts, for deciding the mobile gate.
// Requires the ADMIN_TOKEN secret: `Authorization: Bearer <token>`.
// Returns no emails.

const json = (status, body) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function sameToken(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function onRequestGet({ request, env }) {
  const expected = env.ADMIN_TOKEN;
  const auth = request.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!expected || !given || !(await sameToken(given, expected))) {
    return json(401, { ok: false, error: "unauthorized" });
  }

  const group = async (col) =>
    (await env.DB.prepare(`SELECT ${col} AS k, COUNT(*) AS n FROM waitlist GROUP BY ${col} ORDER BY n DESC`).all())
      .results;

  const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist").first()).n;
  const needApp = (await env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE mobile = 'need'").first()).n;
  const builds = (
    await env.DB.prepare(
      "SELECT j.value AS k, COUNT(*) AS n FROM waitlist, json_each(waitlist.builds) j GROUP BY j.value ORDER BY n DESC"
    ).all()
  ).results;

  return json(200, {
    ok: true,
    total,
    mobile_gate: {
      need_app: needApp,
      share: total ? Math.round((needApp / total) * 1000) / 10 : 0,
      threshold: 30,
      passed: total > 0 && needApp / total >= 0.3,
    },
    mobile: await group("mobile"),
    role: await group("role"),
    pricing: await group("pricing"),
    os: await group("os"),
    lang: await group("lang"),
    source: await group("source"),
    country: await group("country"),
    builds,
  });
}

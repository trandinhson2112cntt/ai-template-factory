-- Waitlist signups for the AI Template Studio landing page.
CREATE TABLE IF NOT EXISTS waitlist (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  role        TEXT,               -- indie | freelancer | startup | company | other
  builds      TEXT,               -- JSON array: landing | saas | shop | dashboard | booking | other
  mobile      TEXT    NOT NULL,   -- need | later | no   (mobile gate: share of "need")
  pricing     TEXT,               -- byok | monthly | lifetime | unsure
  os          TEXT,               -- mac | windows | linux
  note        TEXT,               -- free text, max 500 chars
  lang        TEXT,               -- en | vi (page language at signup)
  source      TEXT,               -- utm_source or ref param, max 64 chars
  country     TEXT,               -- from Cloudflare (request.cf.country), no IP stored
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS waitlist_created_at ON waitlist(created_at);

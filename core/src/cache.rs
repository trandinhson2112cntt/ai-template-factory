//! SQLite cache. Crawls are keyed by URL (with a TTL), analyses by a hash of the
//! exact payload + model, so re-running the same page never pays for Claude twice.
use anyhow::Result;
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct Cache {
    conn: Connection,
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

pub fn hash(parts: &[&[u8]]) -> String {
    let mut h = Sha256::new();
    for p in parts {
        h.update((p.len() as u64).to_le_bytes());
        h.update(p);
    }
    hex::encode(h.finalize())
}

impl Cache {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(d) = path.parent() {
            std::fs::create_dir_all(d)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS crawls (url TEXT PRIMARY KEY, out_dir TEXT NOT NULL, meta TEXT NOT NULL, created_at INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS analyses (key TEXT PRIMARY KEY, url TEXT, model TEXT, result TEXT NOT NULL, created_at INTEGER NOT NULL);",
        )?;
        Ok(Self { conn })
    }

    pub fn get_crawl(&self, url: &str, max_age_secs: i64) -> Result<Option<(String, String)>> {
        Ok(self
            .conn
            .query_row(
                "SELECT out_dir, meta FROM crawls WHERE url=?1 AND created_at>=?2",
                params![url, now() - max_age_secs],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?)
    }

    pub fn put_crawl(&self, url: &str, out_dir: &str, meta: &str) -> Result<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO crawls (url, out_dir, meta, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![url, out_dir, meta, now()],
        )?;
        Ok(())
    }

    pub fn get_analysis(&self, key: &str) -> Result<Option<String>> {
        Ok(self.conn.query_row("SELECT result FROM analyses WHERE key=?1", params![key], |r| r.get(0)).optional()?)
    }

    pub fn put_analysis(&self, key: &str, url: &str, model: &str, result: &str) -> Result<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO analyses (key, url, model, result, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![key, url, model, result, now()],
        )?;
        Ok(())
    }
}

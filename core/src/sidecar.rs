//! JSON-lines client for the Node sidecar (`node sidecar/main.mjs serve`).
//! In a packaged Tauri build this would be an `externalBin` (node bundled with the scripts).
use anyhow::{anyhow, bail, Context, Result};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

pub struct Sidecar {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    next_id: u64,
}

impl Sidecar {
    pub fn spawn(node: &str, sidecar_dir: &Path) -> Result<Self> {
        let mut child = Command::new(node)
            .arg(sidecar_dir.join("main.mjs"))
            .arg("serve")
            .current_dir(sidecar_dir)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .with_context(|| format!("failed to start sidecar with `{node}`"))?;
        let stdin = child.stdin.take().unwrap();
        let stdout = BufReader::new(child.stdout.take().unwrap());
        Ok(Self { child, stdin, stdout, next_id: 1 })
    }

    pub fn call(&mut self, mut req: Value) -> Result<Value> {
        let id = self.next_id;
        self.next_id += 1;
        req["id"] = json!(id);
        writeln!(self.stdin, "{}", req)?;
        self.stdin.flush()?;
        loop {
            let mut line = String::new();
            if self.stdout.read_line(&mut line)? == 0 {
                bail!("sidecar exited");
            }
            let Ok(resp) = serde_json::from_str::<Value>(&line) else { continue };
            if resp["id"] != json!(id) {
                continue;
            }
            if resp["ok"] == json!(true) {
                return Ok(resp["result"].clone());
            }
            return Err(anyhow!("sidecar: {}", resp["error"].as_str().unwrap_or("unknown error")));
        }
    }

    pub fn crawl(&mut self, url: &str, out_dir: &Path) -> Result<Value> {
        self.call(json!({ "cmd": "crawl", "url": url, "outDir": out_dir }))
    }

    pub fn analyze(&mut self, payload: &Path, api_key: Option<&str>, provider: &str, effort: &str) -> Result<Value> {
        self.call(json!({ "cmd": "analyze", "payloadPath": payload, "apiKey": api_key, "provider": provider, "effort": effort }))
    }
}

impl Drop for Sidecar {
    fn drop(&mut self) {
        let _ = self.child.kill();
    }
}

/// Locate the sidecar folder: STUDIO_SIDECAR_DIR, or ./sidecar, or ../sidecar.
pub fn default_dir() -> PathBuf {
    if let Ok(d) = std::env::var("STUDIO_SIDECAR_DIR") {
        return PathBuf::from(d);
    }
    for c in ["sidecar", "../sidecar"] {
        let p = PathBuf::from(c);
        if p.join("main.mjs").exists() {
            return std::fs::canonicalize(p).unwrap();
        }
    }
    PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../sidecar"))
}

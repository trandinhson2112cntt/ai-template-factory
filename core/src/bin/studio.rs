//! Headless CLI over the same pipeline the Tauri app uses. Handy for the ~10-URL eval set.
//!
//!   studio key set            read the API key from stdin, store it in the OS keychain
//!   studio key delete
//!   studio run <url> [--dry-run] [--refresh] [--effort low|medium|high]
//!   studio prepare <crawl_dir>   re-run only the Rust step on an existing crawl
use anyhow::{bail, Result};
use std::io::Read;
use studio_core::pipeline::{self, Options, Report};
use studio_core::{secrets, sidecar};

fn data_dir() -> std::path::PathBuf {
    std::env::var("STUDIO_DATA_DIR")
        .map(Into::into)
        .unwrap_or_else(|_| std::env::current_dir().unwrap().join(".studio-data"))
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |f: &str| args.iter().any(|a| a == f);
    let value = |f: &str| args.iter().position(|a| a == f).and_then(|i| args.get(i + 1)).cloned();
    match args.first().map(String::as_str) {
        Some("key") => match args.get(1).map(String::as_str) {
            Some("set") => {
                let mut k = String::new();
                std::io::stdin().read_to_string(&mut k)?;
                secrets::set_api_key(&k)?;
                eprintln!("API key stored in the OS keychain");
            }
            Some("delete") => secrets::delete_api_key()?,
            _ => bail!("usage: studio key set|delete"),
        },
        Some("run") => {
            let url = args.get(1).ok_or_else(|| anyhow::anyhow!("missing url"))?;
            let opt = Options {
                data_dir: data_dir(),
                node: std::env::var("STUDIO_NODE").unwrap_or_else(|_| "node".into()),
                sidecar_dir: sidecar::default_dir(),
                model: std::env::var("STUDIO_MODEL").unwrap_or_else(|_| "claude-opus-5-5".into()),
                effort: value("--effort").unwrap_or_else(|| "medium".into()),
                dry_run: flag("--dry-run"),
                refresh: flag("--refresh"),
            };
            let report = pipeline::run(url, &opt)?;
            println!("{}", serde_json::to_string_pretty(&report)?);
        }
        Some("prepare") => {
            let dir = std::path::PathBuf::from(args.get(1).ok_or_else(|| anyhow::anyhow!("missing dir"))?);
            let mut r = Report::default();
            let p = pipeline::prepare(&dir, &mut r)?;
            eprintln!("payload: {}", p.display());
            println!("{}", serde_json::to_string_pretty(&r)?);
        }
        _ => bail!("usage: studio key set|delete | run <url> [--dry-run] [--refresh] [--effort e] | prepare <dir>"),
    }
    Ok(())
}

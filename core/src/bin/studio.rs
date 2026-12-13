//! Headless CLI over the same pipeline the Tauri app uses. Handy for the ~10-URL eval set.
//!
//!   studio key set            read the API key from stdin, store it in the OS keychain
//!   studio key delete
//!   studio llm [status]       which LLM providers are installed / signed in, and which one is used
//!   studio llm use <auto|claude-code|cursor-agent|api-key>
//!   studio run <url> [--dry-run] [--refresh] [--effort low|medium|high]
//!   studio prepare <crawl_dir>   re-run only the Rust step on an existing crawl
//!   studio project new (--ir <file> | --url <url>) --name <name>
//!   studio project score <id> [--source <png>]   similarity of the generated site to the source page
//!   studio refacts <analysis.json> <crawl_dir> [--out f]   re-attach layout facts to an analysis (no AI call)
//!   studio similarity <source.png> <generated.png> [--diff out.png]
//!   studio project list | show <id> | export <id> [--static] | copy <id> --brief "..." [--lang vi]
use anyhow::{bail, Result};
use std::io::Read;
use studio_core::pipeline::{self, Options, Report};
use studio_core::studio::{default_template_dir, Studio, StudioConfig};
use studio_core::{secrets, sidecar};

fn studio_from_env() -> Result<Studio> {
    Studio::new(StudioConfig {
        data_dir: data_dir(),
        template_dir: default_template_dir(),
        sidecar_dir: sidecar::default_dir(),
        node: std::env::var("STUDIO_NODE").unwrap_or_else(|_| "node".into()),
        model: std::env::var("STUDIO_MODEL").unwrap_or_else(|_| "claude-opus-5-5".into()),
        effort: "medium".into(),
        preview_port: std::env::var("STUDIO_PREVIEW_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(4377),
    })
}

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
        Some("llm") => {
            let mut st = studio_from_env()?;
            let out = match args.get(1).map(String::as_str) {
                None | Some("status") => st.llm_status(true)?,
                Some("use") => st.set_llm_provider(args.get(2).map(String::as_str).unwrap_or("auto"))?,
                _ => bail!("usage: studio llm [status] | llm use <auto|claude-code|cursor-agent|api-key>"),
            };
            println!("{}", serde_json::to_string_pretty(&out)?);
        }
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
        Some("refacts") => {
            // studio refacts <analysis.json> <crawl_dir> [--out new.json]: re-run the Rust prepare on a crawl and
            // put its layout facts into an existing analysis, without a new AI call (for tuning the template).
            let (Some(a), Some(d)) = (args.get(1), args.get(2)) else { bail!("usage: studio refacts <analysis.json> <crawl_dir> [--out file]") };
            let mut ir: serde_json::Value = serde_json::from_slice(&std::fs::read(a)?)?;
            let mut r = Report::default();
            let payload_path = pipeline::prepare(std::path::Path::new(d), &mut r)?;
            let payload: serde_json::Value = serde_json::from_slice(&std::fs::read(payload_path)?)?;
            pipeline::attach_layout(&mut ir, &payload);
            let text = serde_json::to_string_pretty(&ir)?;
            match value("--out") {
                Some(o) => std::fs::write(o, text)?,
                None => println!("{text}"),
            }
        }
        Some("similarity") => {
            let (a, b) = (args.get(1), args.get(2));
            let (Some(a), Some(b)) = (a, b) else { bail!("usage: studio similarity <source.png> <generated.png> [--diff out.png]") };
            let diff = value("--diff");
            let s = studio_core::similarity::compare(a.as_ref(), b.as_ref(), diff.as_deref().map(std::path::Path::new))?;
            println!("{}", serde_json::to_string_pretty(&s)?);
        }
        Some("project") => {
            let mut st = studio_from_env()?;
            let out = match args.get(1).map(String::as_str) {
                Some("new") => {
                    let name = value("--name").unwrap_or_else(|| "My site".into());
                    if let Some(ir) = value("--ir") {
                        let ir: serde_json::Value = serde_json::from_slice(&std::fs::read(ir)?)?;
                        serde_json::to_value(st.create_from_ir(&ir, &name, None)?)?
                    } else if let Some(url) = value("--url") {
                        let (m, r) = st.create_from_url(&url, &name)?;
                        serde_json::json!({ "project": m, "report": r })
                    } else {
                        bail!("project new needs --ir <file> or --url <url>")
                    }
                }
                Some("list") => serde_json::to_value(st.list_projects()?)?,
                Some("score") => {
                    let id = args.get(2).ok_or_else(|| anyhow::anyhow!("missing id"))?;
                    let r = st.score(id, value("--source").as_deref().map(std::path::Path::new));
                    st.stop_preview().ok();
                    r?
                }
                Some("show") => st.open(args.get(2).ok_or_else(|| anyhow::anyhow!("missing id"))?, false)?,
                Some("export") => {
                    let id = args.get(2).ok_or_else(|| anyhow::anyhow!("missing id"))?;
                    let p = if flag("--static") { st.export_static(id, None)? } else { st.export_source(id, None)? };
                    serde_json::json!({ "zip": p })
                }
                Some("copy") => {
                    let id = args.get(2).ok_or_else(|| anyhow::anyhow!("missing id"))?;
                    let brief = value("--brief").ok_or_else(|| anyhow::anyhow!("missing --brief"))?;
                    let r = st.rewrite_copy(id, &brief, value("--lang").as_deref())?;
                    serde_json::json!({ "usage": r["usage"], "provider": r["provider"] })
                }
                Some("media") => {
                    // studio project media <id> [--mode auto|stock|source|refresh|clear] [--topic "yoga studio"]
                    let id = args.get(2).ok_or_else(|| anyhow::anyhow!("missing id"))?;
                    let r = st.fill_media(id, value("--mode").as_deref().unwrap_or("auto"), value("--topic").as_deref())?;
                    serde_json::json!({ "filled": r["filled"], "cleared": r["cleared"], "from_source": r["from_source"] })
                }
                Some("plugins") => match args.get(2) {
                    // studio project plugins            -> plugins the template offers
                    // studio project plugins <id> --enable cart,admin [--store-url http://localhost:3000]
                    None => serde_json::to_value(st.list_plugins()?)?,
                    Some(id) => {
                        let enable: Vec<String> = value("--enable").unwrap_or_default().split(',').map(str::trim).filter(|s| !s.is_empty()).map(String::from).collect();
                        let r = st.set_plugins(id, &enable, value("--store-url"), false)?;
                        serde_json::json!({ "plugins": r["site"]["plugins"], "store_api_url": r["meta"]["store_api_url"], "backends": st.enabled_backends(id)? })
                    }
                },
                _ => bail!("usage: studio project new|list|show|score|export|copy|media|plugins"),
            };
            println!("{}", serde_json::to_string_pretty(&out)?);
        }
        _ => bail!("usage: studio key set|delete | llm [status|use <p>] | run <url> [--dry-run] [--refresh] [--effort e] | prepare <dir> | similarity <a.png> <b.png> | project ..."),
    }
    Ok(())
}

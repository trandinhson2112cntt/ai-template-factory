//! MVP orchestration: 1 URL -> project -> edit -> preview -> export.
//!
//! Layout under data_dir:
//!   projects/<id>/project.json   metadata
//!   projects/<id>/ir.json        UI IR (design_tokens are edited here: colours, fonts, radius, motion)
//!   projects/<id>/site.json      page content (edited by the editor / AI copywriter)
//!   projects/<id>/tokens.css, theme.json   generated from ir.json by the template's apply-ir
//!   runtime/nextjs-base/         one shared copy of the template with node_modules (preview + static build)
//!   exports/                     zips
//!
//! Plugins (Cart, Admin...) live in the template (src/plugins/<id>/plugin.json). A plugin with a
//! `backend` ships that folder from backends/ next to the site in the source export.
use crate::{export, llm, pipeline, secrets, sidecar::Sidecar};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Files a project owns, and where they live inside the template.
pub const PROJECT_FILES: &[(&str, &str)] = &[
    ("site.json", "src/content/site.json"),
    ("tokens.css", "src/theme/tokens.css"),
    ("theme.json", "src/theme/theme.json"),
];

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ProjectMeta {
    pub id: String,
    pub name: String,
    pub source_url: Option<String>,
    pub created_at: u64,
    pub updated_at: u64,
    /// Commerce backend URL for the Cart plugin (NEXT_PUBLIC_STORE_API_URL), e.g. http://localhost:3000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub store_api_url: Option<String>,
}

/// src/plugins/<id>/plugin.json in the template.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PluginInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub routes: Vec<String>,
    #[serde(default)]
    pub backend: Option<String>,
    #[serde(default)]
    pub env: Vec<String>,
}

pub struct StudioConfig {
    pub data_dir: PathBuf,
    pub template_dir: PathBuf,
    pub sidecar_dir: PathBuf,
    pub node: String,
    pub model: String,
    pub effort: String,
    pub preview_port: u16,
}

pub struct Studio {
    pub cfg: StudioConfig,
    sidecar: Sidecar,
    runtime_ready: bool,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Fold Vietnamese (and common Latin) diacritics: "Cà phê Đà Lạt" -> "ca phe da lat".
fn fold(c: char) -> char {
    const GROUPS: &[(&str, char)] = &[
        ("àáạảãâầấậẩẫăằắặẳẵäå", 'a'), ("èéẹẻẽêềếệểễë", 'e'), ("ìíịỉĩïî", 'i'),
        ("òóọỏõôồốộổỗơờớợởỡöø", 'o'), ("ùúụủũưừứựửữüû", 'u'), ("ỳýỵỷỹÿ", 'y'), ("đ", 'd'), ("ç", 'c'), ("ñ", 'n'),
    ];
    GROUPS.iter().find(|(g, _)| g.contains(c)).map(|(_, b)| *b).unwrap_or(c)
}

fn slugify(s: &str) -> String {
    let s: String = s.to_lowercase().chars().map(fold).map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    let s = s.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
    if s.is_empty() { "project".into() } else { s.chars().take(32).collect() }
}

/// Default template location: STUDIO_TEMPLATE_DIR, else the repo's templates/nextjs-base.
pub fn default_template_dir() -> PathBuf {
    if let Ok(d) = std::env::var("STUDIO_TEMPLATE_DIR") {
        return PathBuf::from(d);
    }
    for c in ["templates/nextjs-base", "../templates/nextjs-base"] {
        let p = PathBuf::from(c);
        if p.join("template.json").exists() {
            return std::fs::canonicalize(p).unwrap();
        }
    }
    PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../templates/nextjs-base"))
}

impl Studio {
    pub fn new(cfg: StudioConfig) -> Result<Self> {
        std::fs::create_dir_all(cfg.data_dir.join("projects"))?;
        let sidecar = Sidecar::spawn(&cfg.node, &cfg.sidecar_dir)?;
        Ok(Self { cfg, sidecar, runtime_ready: false })
    }

    pub fn runtime_dir(&self) -> PathBuf {
        self.cfg.data_dir.join("runtime").join("nextjs-base")
    }

    pub fn project_dir(&self, id: &str) -> PathBuf {
        self.cfg.data_dir.join("projects").join(id)
    }

    /// Copy the template + npm install on first use (or when the template changed).
    pub fn ensure_runtime(&mut self) -> Result<Value> {
        let r = self.sidecar.call(json!({
            "cmd": "runtime.ensure", "templateDir": self.cfg.template_dir, "runtimeDir": self.runtime_dir(),
        }))?;
        self.runtime_ready = true;
        Ok(r)
    }

    fn runtime(&mut self) -> Result<PathBuf> {
        if !self.runtime_ready {
            self.ensure_runtime()?;
        }
        Ok(self.runtime_dir())
    }

    pub fn list_projects(&self) -> Result<Vec<ProjectMeta>> {
        let mut out = Vec::new();
        for e in std::fs::read_dir(self.cfg.data_dir.join("projects"))? {
            let p = e?.path().join("project.json");
            if let Ok(s) = std::fs::read_to_string(&p) {
                if let Ok(m) = serde_json::from_str::<ProjectMeta>(&s) {
                    out.push(m);
                }
            }
        }
        out.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        Ok(out)
    }

    fn meta(&self, id: &str) -> Result<ProjectMeta> {
        let p = self.project_dir(id).join("project.json");
        Ok(serde_json::from_str(&std::fs::read_to_string(&p).with_context(|| format!("no project '{id}'"))?)?)
    }

    fn touch(&self, id: &str) -> Result<()> {
        let mut m = self.meta(id)?;
        m.updated_at = now();
        std::fs::write(self.project_dir(id).join("project.json"), serde_json::to_vec_pretty(&m)?)?;
        Ok(())
    }

    /// New project from a UI IR document (from an analysis, a sample, or a file).
    pub fn create_from_ir(&mut self, ir: &Value, name: &str, source_url: Option<String>) -> Result<ProjectMeta> {
        if ir.get("design_tokens").is_none() || ir.get("screens").is_none() {
            bail!("not a UI IR document (missing design_tokens / screens)");
        }
        let runtime = self.runtime()?;
        let base = slugify(name);
        let mut id = base.clone();
        let mut i = 2;
        while self.project_dir(&id).exists() {
            id = format!("{base}-{i}");
            i += 1;
        }
        let dir = self.project_dir(&id);
        std::fs::create_dir_all(&dir)?;
        std::fs::write(dir.join("ir.json"), serde_json::to_vec_pretty(ir)?)?;
        let meta = ProjectMeta {
            id: id.clone(),
            name: name.to_string(),
            source_url: source_url.or_else(|| ir["source"]["url"].as_str().map(String::from)),
            created_at: now(),
            updated_at: now(),
            store_api_url: None,
        };
        std::fs::write(dir.join("project.json"), serde_json::to_vec_pretty(&meta)?)?;
        self.sidecar
            .call(json!({ "cmd": "project.applyIr", "runtimeDir": runtime, "projectDir": dir, "name": name }))
            .context("apply-ir failed")?;
        // Demo photos: the source page's photos are already in place (apply-ir); empty slots get
        // stock photos. Best effort, and off with STUDIO_MEDIA=off.
        if std::env::var("STUDIO_MEDIA").map_or(true, |v| v != "off") {
            if let Err(e) = self.fill_media(&id, "auto", None) {
                eprintln!("stock photos skipped: {e:#}");
            }
        }
        Ok(meta)
    }

    /// Crawl + analyze a URL with Claude, then create a project from the resulting IR.
    pub fn create_from_url(&mut self, url: &str, name: &str) -> Result<(ProjectMeta, pipeline::Report)> {
        let opt = pipeline::Options {
            data_dir: self.cfg.data_dir.clone(),
            node: self.cfg.node.clone(),
            sidecar_dir: self.cfg.sidecar_dir.clone(),
            model: self.cfg.model.clone(),
            effort: self.cfg.effort.clone(),
            dry_run: false,
            refresh: false,
        };
        let report = pipeline::run(url, &opt)?;
        let path = report.analysis_path.clone().context("analysis produced no IR")?;
        let ir: Value = serde_json::from_slice(&std::fs::read(&path)?)?;
        let meta = self.create_from_ir(&ir, name, Some(url.to_string()))?;
        Ok((meta, report))
    }

    /// Everything the editor needs, and start/refresh the preview.
    pub fn open(&mut self, id: &str, with_preview: bool) -> Result<Value> {
        let runtime = self.runtime()?;
        let dir = self.project_dir(id);
        self.sidecar.call(json!({ "cmd": "project.open", "runtimeDir": runtime, "projectDir": dir }))?;
        let env = self.site_env(id)?;
        let preview = if with_preview {
            Some(self.sidecar.call(json!({ "cmd": "preview.start", "runtimeDir": runtime, "port": self.cfg.preview_port, "env": env }))?["url"].clone())
        } else {
            None
        };
        let ir: Value = serde_json::from_slice(&std::fs::read(dir.join("ir.json"))?)?;
        let site: Value = serde_json::from_slice(&std::fs::read(dir.join("site.json"))?)?;
        Ok(json!({ "meta": self.meta(id)?, "site": site, "design_tokens": ir["design_tokens"], "preview_url": preview, "plugins": self.list_plugins()? }))
    }

    /// Build-time env for the site (only NEXT_PUBLIC_* reach the browser).
    fn site_env(&self, id: &str) -> Result<Value> {
        let m = self.meta(id)?;
        Ok(match m.store_api_url.filter(|u| !u.is_empty()) {
            Some(u) => json!({ "NEXT_PUBLIC_STORE_API_URL": u }),
            None => json!({}),
        })
    }

    pub fn backends_dir(&self) -> PathBuf {
        if let Ok(d) = std::env::var("STUDIO_BACKENDS_DIR") {
            return PathBuf::from(d);
        }
        self.cfg.template_dir.join("../../backends")
    }

    /// Plugins the template offers (src/plugins/*/plugin.json), sorted by id.
    pub fn list_plugins(&self) -> Result<Vec<PluginInfo>> {
        let mut out = Vec::new();
        let dir = self.cfg.template_dir.join("src/plugins");
        for e in std::fs::read_dir(&dir).with_context(|| format!("cannot read {}", dir.display()))? {
            let p = e?.path().join("plugin.json");
            if p.exists() {
                out.push(serde_json::from_slice::<PluginInfo>(&std::fs::read(&p)?).with_context(|| format!("bad {}", p.display()))?);
            }
        }
        out.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(out)
    }

    /// Turn plugins on/off for a project and set the store URL; restarts the preview when the URL changes.
    pub fn set_plugins(&mut self, id: &str, plugins: &[String], store_api_url: Option<String>, with_preview: bool) -> Result<Value> {
        let known: Vec<String> = self.list_plugins()?.into_iter().map(|p| p.id).collect();
        if let Some(bad) = plugins.iter().find(|p| !known.contains(p)) {
            bail!("unknown plugin '{bad}' (available: {})", known.join(", "));
        }
        if let Some(u) = store_api_url.as_deref().filter(|u| !u.is_empty()) {
            if !(u.starts_with("http://") || u.starts_with("https://")) {
                bail!("store URL must start with http:// or https://");
            }
        }
        let dir = self.project_dir(id);
        let mut site: Value = serde_json::from_slice(&std::fs::read(dir.join("site.json"))?)?;
        site["plugins"] = json!(plugins);
        self.save_site(id, &site)?;
        let mut m = self.meta(id)?;
        m.store_api_url = store_api_url.map(|u| u.trim().trim_end_matches('/').to_string()).filter(|u| !u.is_empty());
        std::fs::write(dir.join("project.json"), serde_json::to_vec_pretty(&m)?)?;
        self.open(id, with_preview)
    }

    pub fn save_site(&mut self, id: &str, site: &Value) -> Result<()> {
        let runtime = self.runtime()?;
        self.sidecar.call(json!({ "cmd": "project.saveSite", "runtimeDir": runtime, "projectDir": self.project_dir(id), "site": site }))?;
        self.touch(id)
    }

    /// Replace the IR design tokens (colours, fonts, radius, motion) and regenerate theme files.
    pub fn save_tokens(&mut self, id: &str, design_tokens: &Value) -> Result<()> {
        let runtime = self.runtime()?;
        let dir = self.project_dir(id);
        let mut ir: Value = serde_json::from_slice(&std::fs::read(dir.join("ir.json"))?)?;
        ir["design_tokens"] = design_tokens.clone();
        std::fs::write(dir.join("ir.json"), serde_json::to_vec_pretty(&ir)?)?;
        self.sidecar.call(json!({ "cmd": "project.applyIr", "runtimeDir": runtime, "projectDir": dir, "tokensOnly": true }))?;
        self.touch(id)
    }

    /// Real photos in the media slots, for demo use (see sidecar/media.mjs for the modes:
    /// auto = fill empty slots with stock photos, stock, source, refresh, clear).
    /// `topic`: English keywords for slots without their own (None keeps the saved one).
    pub fn fill_media(&mut self, id: &str, mode: &str, topic: Option<&str>) -> Result<Value> {
        let runtime = self.runtime()?;
        let mut req = json!({ "cmd": "media.fill", "projectDir": self.project_dir(id), "runtimeDir": runtime, "mode": mode });
        if let Some(t) = topic {
            req["topic"] = json!(t.trim());
        }
        let r = self.sidecar.call(req)?;
        self.save_site(id, &r["site"])?;
        Ok(r)
    }

    /// Another stock photo for one slot (the editor's "Ảnh khác" button).
    pub fn pick_media(&mut self, query: &str, seed: u32, aspect: Option<&str>) -> Result<Value> {
        self.sidecar.call(json!({ "cmd": "media.pick", "query": query, "seed": seed, "aspect": aspect }))
    }

    /// Claude rewrites the placeholder copy for the user's product (structure unchanged).
    pub fn rewrite_copy(&mut self, id: &str, brief: &str, language: Option<&str>) -> Result<Value> {
        let dir = self.project_dir(id);
        let site: Value = serde_json::from_slice(&std::fs::read(dir.join("site.json"))?)?;
        let key = secrets::get_api_key();
        let r = self.sidecar.call(json!({
            "cmd": "project.rewriteCopy", "apiKey": key, "provider": llm::preference(&self.cfg.data_dir),
            "site": site, "brief": brief, "language": language,
        }))?;
        self.save_site(id, &r["site"])?;
        // New copy comes with English image keywords: new stock photos to match (source photos stay).
        if let Err(e) = self.fill_media(id, "refresh", None) {
            eprintln!("media refresh after copy failed: {e:#}");
        }
        Ok(r)
    }

    /// Installed / signed-in LLM providers, the saved choice, and which one a call would use now.
    pub fn llm_status(&mut self, refresh: bool) -> Result<Value> {
        self.sidecar.call(json!({
            "cmd": "llm.detect", "apiKey": secrets::get_api_key(), "provider": llm::preference(&self.cfg.data_dir), "refresh": refresh,
        }))
    }

    pub fn set_llm_provider(&mut self, provider: &str) -> Result<Value> {
        llm::set_preference(&self.cfg.data_dir, provider)?;
        self.llm_status(false)
    }

    fn exports_dir(&self) -> PathBuf {
        self.cfg.data_dir.join("exports")
    }

    /// Zip a Next.js project: the template source + this project's generated files + its IR.
    pub fn export_source(&mut self, id: &str, dest_dir: Option<&Path>) -> Result<PathBuf> {
        let dir = self.project_dir(id);
        let mut overlay: Vec<(String, PathBuf)> = PROJECT_FILES.iter().map(|(f, rel)| (rel.to_string(), dir.join(f))).collect();
        overlay.push(("studio/ir.json".into(), dir.join("ir.json")));
        overlay.push(("studio/project.json".into(), dir.join("project.json")));
        let dest = dest_dir.map(Path::to_path_buf).unwrap_or_else(|| self.exports_dir()).join(format!("{id}-nextjs.zip"));
        let backends = self.enabled_backends(id)?;
        if backends.is_empty() {
            export::zip_tree(&self.cfg.template_dir, id, &overlay, &dest)?;
            return Ok(dest);
        }
        // Site + backend(s): <id>/web, <id>/backend (one backend today, keystone-commerce).
        let meta = self.meta(id)?;
        let env_example = format!("NEXT_PUBLIC_STORE_API_URL={}\n", meta.store_api_url.as_deref().unwrap_or("http://localhost:3000"));
        let tmp = std::env::temp_dir().join(format!("studio-export-{id}-{}", now()));
        std::fs::create_dir_all(tmp.join("root"))?;
        std::fs::write(tmp.join("web.env.example"), env_example)?;
        std::fs::write(tmp.join("root/README.md"), export_readme(&meta.name, &backends))?;
        let mut parts: Vec<(PathBuf, String, Vec<(String, PathBuf)>)> = Vec::new();
        let mut web_overlay = overlay.clone();
        web_overlay.push((".env.example".into(), tmp.join("web.env.example")));
        parts.push((self.cfg.template_dir.clone(), format!("{id}/web"), web_overlay));
        for b in &backends {
            let src = self.backends_dir().join(b);
            if !src.join("package.json").exists() {
                bail!("plugin backend '{b}' not found at {}", src.display());
            }
            let name = if backends.len() == 1 { "backend".to_string() } else { format!("backend-{b}") };
            parts.push((src, format!("{id}/{name}"), vec![]));
        }
        parts.push((tmp.join("root"), id.to_string(), vec![]));
        let r = export::zip_trees(&parts, &dest);
        let _ = std::fs::remove_dir_all(&tmp);
        r?;
        Ok(dest)
    }

    /// Backends needed by the project's enabled plugins (deduplicated, e.g. cart + admin -> keystone-commerce).
    pub fn enabled_backends(&self, id: &str) -> Result<Vec<String>> {
        let site: Value = serde_json::from_slice(&std::fs::read(self.project_dir(id).join("site.json"))?)?;
        let enabled: Vec<&str> = site["plugins"].as_array().map(|a| a.iter().filter_map(|v| v.as_str()).collect()).unwrap_or_default();
        let mut out: Vec<String> = Vec::new();
        for p in self.list_plugins()? {
            if let Some(b) = p.backend.filter(|_| enabled.contains(&p.id.as_str())) {
                if !out.contains(&b) {
                    out.push(b);
                }
            }
        }
        Ok(out)
    }

    /// next build with static export, zipped: upload anywhere (Cloudflare Pages, Netlify, S3).
    pub fn export_static(&mut self, id: &str, dest_dir: Option<&Path>) -> Result<PathBuf> {
        let runtime = self.runtime()?;
        self.sidecar.call(json!({ "cmd": "project.open", "runtimeDir": runtime, "projectDir": self.project_dir(id) }))?;
        let env = self.site_env(id)?;
        let out = self.sidecar.call(json!({ "cmd": "export.static", "runtimeDir": runtime, "env": env }))?;
        let built = PathBuf::from(out["dir"].as_str().context("no export dir")?);
        let dest = dest_dir.map(Path::to_path_buf).unwrap_or_else(|| self.exports_dir()).join(format!("{id}-static.zip"));
        export::zip_tree(&built, id, &[], &dest)?;
        Ok(dest)
    }

    /// Fidelity check: screenshot the project's preview at 1440 px and compare it with the
    /// source page's crawl screenshot (see `similarity`). Writes `fidelity/` in the project:
    /// output.png, diff.png (source | generated | difference) and score.json.
    pub fn score(&mut self, id: &str, source_png: Option<&Path>) -> Result<Value> {
        let source = match source_png {
            Some(p) => p.to_path_buf(),
            None => {
                let url = self.meta(id)?.source_url.context("project has no source URL; pass --source <png>")?;
                self.cfg.data_dir.join("runs").join(pipeline::slug(&url)).join("screenshot.png")
            }
        };
        if !source.exists() {
            bail!("no source screenshot at {} (crawl the URL again)", source.display());
        }
        let opened = self.open(id, true)?;
        let url = opened["preview_url"].as_str().context("preview did not start")?.to_string();
        let dir = self.project_dir(id).join("fidelity");
        std::fs::create_dir_all(&dir)?;
        let out = dir.join("output.png");
        self.sidecar.call(json!({ "cmd": "shoot", "url": url, "outPath": out }))?;
        let s = crate::similarity::compare(&source, &out, Some(&dir.join("diff.png")))?;
        let report = json!({ "project": id, "source": source, "output": out, "diff": dir.join("diff.png"), "similarity": s });
        std::fs::write(dir.join("score.json"), serde_json::to_vec_pretty(&report)?)?;
        Ok(report)
    }

    pub fn stop_preview(&mut self) -> Result<()> {
        self.sidecar.call(json!({ "cmd": "preview.stop" }))?;
        Ok(())
    }
}

fn export_readme(name: &str, backends: &[String]) -> String {
    format!(
        "# {name}\n\n\
Generated by AI Template Studio. Plugins need a backend: {b}.\n\n\
## 1. Backend (Keystone 8 + Postgres + Stripe test mode)\n\n\
```bash\n\
cd backend\n\
cp .env.example .env        # DATABASE_URL, SESSION_SECRET, STRIPE_* (sk_test_...), STORE_ALLOWED_ORIGINS\n\
npm install\n\
npm run dev                 # Admin UI + API on http://localhost:3000\n\
npm run seed -- ../web/src/content/site.json   # products from the generated product grid\n\
```\n\n\
Stripe webhook in dev: `stripe listen --forward-to localhost:3000/api/store/webhooks/stripe` and put the printed `whsec_...` in STRIPE_WEBHOOK_SECRET. \
Without STRIPE_SECRET_KEY the backend shows a built-in test checkout page instead (never in production).\n\n\
## 2. Site (Next.js)\n\n\
```bash\n\
cd web\n\
cp .env.example .env.local  # NEXT_PUBLIC_STORE_API_URL = backend URL\n\
npm install && npm run dev\n\
```\n",
        b = backends.join(", ")
    )
}

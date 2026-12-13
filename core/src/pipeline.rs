//! crawl (sidecar) -> prepare (Rust) -> analyze (sidecar -> Claude), with caching.
use crate::{cache::Cache, dom, llm, secrets, shots, sidecar::Sidecar, tokens};
use anyhow::{Context, Result};
use serde::Serialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::Instant;

pub const SCHEMA_VERSION: &str = "ir-0.1";
const DOM_MAX_BYTES: usize = 24_000;

pub struct Options {
    pub data_dir: PathBuf,
    pub node: String,
    pub sidecar_dir: PathBuf,
    pub model: String,
    pub effort: String,
    pub dry_run: bool,
    pub refresh: bool,
}

#[derive(Serialize, Debug, Default)]
pub struct Report {
    pub url: String,
    pub run_dir: PathBuf,
    pub crawl_ms: u128,
    pub crawl_cached: bool,
    pub prepare_ms: u128,
    pub html_bytes: usize,
    pub dom_outline_bytes: usize,
    pub screenshot_bytes: u64,
    pub section_images_bytes: u64,
    pub sections: usize,
    pub images: usize,
    pub est_input_tokens: u64,
    pub analyze_ms: Option<u128>,
    pub analysis_cached: bool,
    pub usage: Option<Value>,
    /// Which LLM produced the analysis: claude-code, cursor-agent or api-key.
    pub provider: Option<String>,
    pub analysis_path: Option<PathBuf>,
}

pub fn slug(url: &str) -> String {
    let s: String = url
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let s = s.trim_matches('-').to_string();
    format!("{}-{}", &s[..s.len().min(40)], &crate::cache::hash(&[url.as_bytes()])[..8])
}

/// Turn a crawl folder into payload.json + section JPEGs. Pure Rust, no network.
pub fn prepare(crawl_dir: &Path, report: &mut Report) -> Result<PathBuf> {
    let t = Instant::now();
    let meta: Value = serde_json::from_str(&std::fs::read_to_string(crawl_dir.join("meta.json"))?)?;
    let nodes: Vec<tokens::StyledNode> = serde_json::from_str(&std::fs::read_to_string(crawl_dir.join("styles.json"))?)?;
    let boxes: Vec<shots::SectionBox> = serde_json::from_str(&std::fs::read_to_string(crawl_dir.join("sections.json"))?)?;
    let html = std::fs::read_to_string(crawl_dir.join("page.html"))?;

    let css_vars = tokens::filter_css_vars(&meta["cssVariables"], 60);
    let toks = tokens::extract(&nodes, css_vars, meta["fontFaces"].clone());
    let (outline, dstats) = dom::shrink(&html, DOM_MAX_BYTES);

    let page_h = meta["screenshotHeight"].as_u64().unwrap_or(0) as u32;
    let boxes = shots::normalize(boxes, page_h);
    let (sections, sstats) = shots::crop_sections(&crawl_dir.join("screenshot.png"), &boxes, &crawl_dir.join("sections"), &shots::ShotOptions::default())?;

    // Motion (optional: older crawls have no motion.json)
    let motion_raw: Value = std::fs::read_to_string(crawl_dir.join("motion.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null);
    let motion = crate::motion::summarize(&motion_raw, &nodes);
    let mut sections_json = serde_json::to_value(&sections)?;
    // Layout facts (optional: older crawls have no layout.json).
    let layout_raw: Value = std::fs::read_to_string(crawl_dir.join("layout.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null);
    let shot = image::open(crawl_dir.join("screenshot.png")).ok();
    let page_w = meta["viewport"]["width"].as_f64().unwrap_or(1440.0);
    let facts = crate::layout::facts(&layout_raw, &boxes, shot.as_ref(), page_w);
    for (s, f) in sections_json.as_array_mut().unwrap().iter_mut().zip(facts) {
        s["layout_summary"] = json!(crate::layout::summary(&f));
        s["layout"] = f;
    }
    for s in sections_json.as_array_mut().unwrap() {
        let (y, h) = (s["y"].as_u64().unwrap_or(0) as u32, s["h"].as_u64().unwrap_or(0) as u32);
        s["motion_observed"] = crate::motion::for_section(&motion_raw, y, h);
    }
    // Hero frames: resize like section shots so Claude sees the intro motion cheaply.
    let mut hero_frames = Vec::new();
    for (i, f) in motion.hero_frames.iter().enumerate() {
        let img = image::open(f)?;
        let small = img.resize(1000, 1000, image::imageops::FilterType::Triangle);
        let p = crawl_dir.join("sections").join(format!("hero-frame-{i}.jpg"));
        small.to_rgb8().save_with_format(&p, image::ImageFormat::Jpeg)?;
        report.est_input_tokens += (small.width() as u64 * small.height() as u64) / 750;
        hero_frames.push(p);
    }

    let payload = json!({
        "schema_version": SCHEMA_VERSION,
        "meta": { "url": meta["url"], "title": meta["title"], "lang": meta["lang"], "pageHeight": page_h, "viewport": format!("{}x{}", meta["viewport"]["width"], meta["viewport"]["height"]) },
        "tokens": toks,
        "dom": outline,
        "sections": sections_json,
        "motion": {
            "tokens": motion.tokens,
            "libraries": motion.libraries,
            "respects_reduced_motion": motion.respects_reduced_motion,
            "keyframes": motion.keyframes,
            "hovers": motion.hovers,
            "hero_frame_change": motion.hero_frame_change,
            "hero_frames": hero_frames,
        },
    });
    let payload_path = crawl_dir.join("payload.json");
    std::fs::write(&payload_path, serde_json::to_vec_pretty(&payload)?)?;

    let tokens_json_bytes = serde_json::to_vec(&payload["tokens"])?.len();
    report.prepare_ms = t.elapsed().as_millis();
    report.html_bytes = dstats.input_bytes;
    report.dom_outline_bytes = dstats.output_bytes;
    report.screenshot_bytes = sstats.source_bytes;
    report.section_images_bytes = sstats.output_bytes;
    report.sections = sections.len();
    report.images = sstats.images;
    // ~3.5 bytes per text token, plus ~1.5k for system prompt + schema.
    report.est_input_tokens += sstats.est_image_tokens + ((dstats.output_bytes + tokens_json_bytes) as u64 * 10 / 35) + 1500;
    Ok(payload_path)
}

pub fn run(url: &str, opt: &Options) -> Result<Report> {
    let cache = Cache::open(&opt.data_dir.join("cache.sqlite"))?;
    let run_dir = opt.data_dir.join("runs").join(slug(url));
    let mut report = Report { url: url.to_string(), run_dir: run_dir.clone(), ..Default::default() };
    let mut sidecar: Option<Sidecar> = None;

    // 1. Crawl (cached 24h)
    let t = Instant::now();
    let cached = if opt.refresh { None } else { cache.get_crawl(url, 24 * 3600)? };
    // Crawls from before layout facts existed (no layout.json) are taken again.
    if cached.is_some() && run_dir.join("screenshot.png").exists() && run_dir.join("layout.json").exists() {
        report.crawl_cached = true;
    } else {
        let sc = sidecar.get_or_insert(Sidecar::spawn(&opt.node, &opt.sidecar_dir)?);
        let res = sc.crawl(url, &run_dir).context("crawl failed")?;
        cache.put_crawl(url, &run_dir.to_string_lossy(), &res.to_string())?;
    }
    report.crawl_ms = t.elapsed().as_millis();

    // 2. Prepare in Rust
    let payload_path = prepare(&run_dir, &mut report)?;
    if opt.dry_run {
        return Ok(report);
    }

    // 3. Analyze (cached by payload hash + model)
    let payload_bytes = std::fs::read(&payload_path)?;
    let key = crate::cache::hash(&[&payload_bytes, opt.model.as_bytes(), opt.effort.as_bytes(), SCHEMA_VERSION.as_bytes()]);
    let analysis_path = run_dir.join("analysis.json");
    let t = Instant::now();
    let result = if let Some(hit) = cache.get_analysis(&key)? {
        report.analysis_cached = true;
        serde_json::from_str::<Value>(&hit)?
    } else {
        let sc = match sidecar.as_mut() {
            Some(s) => s,
            None => sidecar.insert(Sidecar::spawn(&opt.node, &opt.sidecar_dir)?),
        };
        let key_opt = secrets::get_api_key();
        let provider = llm::preference(&opt.data_dir);
        let res = sc.analyze(&payload_path, key_opt.as_deref(), &provider, &opt.effort).context("analysis failed")?;
        cache.put_analysis(&key, url, &opt.model, &res.to_string())?;
        res
    };
    report.analyze_ms = Some(t.elapsed().as_millis());
    report.usage = Some(result["usage"].clone());
    report.provider = result["provider"].as_str().map(String::from);
    let mut analysis = result["analysis"].clone();
    attach_layout(&mut analysis, &serde_json::from_slice(&payload_bytes)?);
    std::fs::write(&analysis_path, serde_json::to_vec_pretty(&analysis)?)?;
    report.analysis_path = Some(analysis_path);
    Ok(report)
}

/// Copy the measured layout facts into the IR (`source.layout`, one entry per screenshot section,
/// matched by section index) so generators can reproduce heights, cover media and card rows.
pub fn attach_layout(ir: &mut Value, payload: &Value) {
    let Some(sections) = payload["sections"].as_array() else { return };
    let facts: Vec<Value> = sections.iter().map(|s| s["layout"].clone()).filter(|f| !f.is_null()).collect();
    if facts.is_empty() || !ir.is_object() {
        return;
    }
    if !ir["source"].is_object() {
        ir["source"] = json!({});
    }
    ir["source"]["layout"] = json!({ "viewport_width": 1440, "page_height": payload["meta"]["pageHeight"], "sections": facts });
}

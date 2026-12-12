//! Summarise motion.json (captured by the sidecar) into measured motion tokens and
//! per-section observations, and decide whether the hero frames show JS-driven motion.
use anyhow::Result;
use image::{imageops::FilterType, GenericImageView};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Serialize, Debug, Default)]
pub struct MotionTokens {
    pub durations_ms: Vec<(u32, usize)>,
    pub easings: Vec<(String, usize)>,
    pub fast_ms: u32,
    pub normal_ms: u32,
    pub slow_ms: u32,
}

#[derive(Serialize, Debug)]
pub struct MotionSummary {
    pub tokens: MotionTokens,
    pub libraries: Value,
    pub respects_reduced_motion: bool,
    pub keyframes: Value,
    /// Hover effects grouped by element kind (button/link/card) with what changes.
    pub hovers: Vec<Value>,
    /// Hero frames that differ from frame 0 (JS intro, video, carousel); empty if static.
    pub hero_frames: Vec<PathBuf>,
    pub hero_frame_change: f32,
}

/// First easing of a computed list ("cubic-bezier(0.16, 1, 0.3, 1), ease" -> "cubic-bezier(0.16, 1, 0.3, 1)").
pub fn first_easing(s: &str) -> String {
    let mut depth = 0;
    for (i, c) in s.char_indices() {
        match c {
            '(' => depth += 1,
            ')' => depth -= 1,
            ',' if depth == 0 => return s[..i].trim().to_string(),
            _ => {}
        }
    }
    s.trim().to_string()
}

fn ms(s: &str) -> Vec<u32> {
    s.split(',')
        .filter_map(|p| {
            let p = p.trim();
            if let Some(v) = p.strip_suffix("ms") { v.parse::<f32>().ok() } else { p.strip_suffix('s').and_then(|v| v.parse::<f32>().ok()).map(|v| v * 1000.0) }
        })
        .map(|v| v.round() as u32)
        .filter(|v| *v > 0)
        .collect()
}

/// Mean absolute pixel difference between two frames (0..1), on small greyscale thumbnails.
fn frame_diff(a: &Path, b: &Path) -> Result<f32> {
    let (ia, ib) = (image::open(a)?, image::open(b)?);
    let (w, h) = ia.dimensions();
    let ta = ia.resize_exact(w / 8, h / 8, FilterType::Triangle).to_luma8();
    let tb = ib.resize_exact(w / 8, h / 8, FilterType::Triangle).to_luma8();
    let sum: u64 = ta.pixels().zip(tb.pixels()).map(|(x, y)| (x.0[0] as i32 - y.0[0] as i32).unsigned_abs() as u64).sum();
    Ok(sum as f32 / (ta.len() as f32 * 255.0))
}

pub fn summarize(motion: &Value, styles: &[crate::tokens::StyledNode]) -> MotionSummary {
    // Durations/easings: from computed transitions on all nodes, plus running animations and reveals.
    let mut durs: HashMap<u32, usize> = HashMap::new();
    let mut eases: HashMap<String, usize> = HashMap::new();
    for n in styles {
        if let Some(d) = n.style.get("transitionDuration") {
            let ds = ms(d);
            if ds.is_empty() {
                continue;
            }
            for v in ds {
                if v <= 2000 {
                    *durs.entry(v).or_default() += 1;
                }
            }
            if let Some(e) = n.style.get("transitionTimingFunction") {
                *eases.entry(first_easing(e)).or_default() += 1;
            }
        }
    }
    for a in motion["running"].as_array().into_iter().flatten() {
        if let (Some(d), true) = (a["duration_ms"].as_u64(), a["iterations"] != json!("infinite")) {
            if d > 0 && d <= 2000 {
                *durs.entry(d as u32).or_default() += a["count"].as_u64().unwrap_or(1) as usize;
            }
        }
        if let Some(e) = a["easing"].as_str() {
            *eases.entry(e.to_string()).or_default() += 1;
        }
    }
    let mut durations_ms: Vec<(u32, usize)> = durs.into_iter().collect();
    durations_ms.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    durations_ms.truncate(8);
    let mut easings: Vec<(String, usize)> = eases.into_iter().collect();
    easings.sort_by(|a, b| b.1.cmp(&a.1));
    easings.truncate(5);
    let mut sorted: Vec<u32> = durations_ms.iter().map(|d| d.0).collect();
    sorted.sort();
    let pick = |q: f32, dflt: u32| -> u32 {
        if sorted.is_empty() { dflt } else { sorted[((sorted.len() - 1) as f32 * q).round() as usize] }
    };
    let tokens = MotionTokens { fast_ms: pick(0.0, 150), normal_ms: pick(0.5, 250), slow_ms: pick(1.0, 500), durations_ms, easings };

    // Hovers grouped by tag + changed props.
    let mut hover_groups: HashMap<String, (usize, Value)> = HashMap::new();
    for h in motion["hovers"].as_array().into_iter().flatten() {
        let key = format!("{}:{}", h["tag"].as_str().unwrap_or(""), h["changed"]);
        let e = hover_groups.entry(key).or_insert((0, h.clone()));
        e.0 += 1;
    }
    let hovers = hover_groups
        .into_values()
        .map(|(n, h)| json!({ "tag": h["tag"], "changes": h["diff"], "transition": h["transition"], "easing": first_easing(h["easing"].as_str().unwrap_or("")), "seen": n }))
        .collect();

    // Hero frames: keep them only if something visibly moved.
    let frames: Vec<PathBuf> = motion["hero_frames"].as_array().into_iter().flatten().filter_map(|f| f["path"].as_str().map(PathBuf::from)).collect();
    let mut change = 0.0f32;
    if frames.len() >= 2 {
        for f in &frames[1..] {
            change = change.max(frame_diff(&frames[0], f).unwrap_or(0.0));
        }
    }
    let hero_frames = if change > 0.004 { frames } else { vec![] };

    MotionSummary {
        tokens,
        libraries: motion["libraries"].clone(),
        respects_reduced_motion: motion["respects_reduced_motion"].as_bool().unwrap_or(false),
        keyframes: motion["keyframes"].clone(),
        hovers,
        hero_frames,
        hero_frame_change: (change * 1000.0).round() / 1000.0,
    }
}

/// Motion seen inside a section's vertical range: reveals (grouped) and running animations.
pub fn for_section(motion: &Value, y: u32, h: u32) -> Value {
    let inside = |v: &Value| v["y"].as_i64().map(|vy| vy >= y as i64 && vy < (y + h) as i64).unwrap_or(false);
    let mut reveals: HashMap<String, (usize, u64, Vec<u64>, String, u64)> = HashMap::new();
    for r in motion["reveals"].as_array().into_iter().flatten().filter(|r| inside(r)) {
        let e = reveals.entry(r["effect"].as_str().unwrap_or("fade").to_string()).or_insert((0, 0, vec![], String::new(), 0));
        e.0 += 1;
        e.1 = e.1.max(r["transition_ms"].as_u64().unwrap_or(0));
        e.2.push(r["transition_delay_ms"].as_u64().unwrap_or(0));
        e.3 = first_easing(r["easing"].as_str().unwrap_or(""));
        e.4 = e.4.max(r["offset_px"].as_u64().unwrap_or(0));
    }
    let reveals: Vec<Value> = reveals
        .into_iter()
        .map(|(effect, (count, dur, mut delays, easing, offset))| {
            delays.sort();
            delays.dedup();
            let stagger = if delays.len() > 1 { delays[1] - delays[0] } else { 0 };
            json!({ "effect": effect, "elements": count, "duration_ms": dur, "stagger_ms": stagger, "offset_px": offset, "easing": easing })
        })
        .collect();
    let running: Vec<Value> = motion["running"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|a| inside(a) && a["kind"] != json!("CSSTransition"))
        .map(|a| json!({ "kind": a["kind"], "name": a["name"], "target": a["target"], "props": a["props"], "duration_ms": a["duration_ms"], "iterations": a["iterations"], "easing": a["easing"] }))
        .take(6)
        .collect();
    if reveals.is_empty() && running.is_empty() {
        Value::Null
    } else {
        json!({ "reveal_on_scroll": reveals, "animations": running })
    }
}

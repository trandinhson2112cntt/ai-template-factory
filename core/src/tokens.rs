//! Measure design tokens from the computed styles the sidecar dumped (styles.json).
//! Output is deliberately "raw but ranked": Claude assigns semantic roles on top.
use crate::color::{self, Rgba};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Deserialize)]
pub struct StyledNode {
    pub tag: String,
    pub x: i64,
    pub y: i64,
    pub w: i64,
    pub h: i64,
    #[serde(rename = "textLen")]
    pub text_len: usize,
    pub style: HashMap<String, String>,
}

#[derive(Serialize, Debug)]
pub struct ColorStat {
    pub hex: String,
    /// Share of the total weight in this group, 0..1
    pub share: f64,
    pub luminance: f64,
}

#[derive(Serialize, Debug)]
pub struct TypeStat {
    pub size_px: f64,
    pub weight: u32,
    pub line_height: f64,
    pub font: String,
    pub share: f64,
    pub tags: Vec<String>,
}

#[derive(Serialize, Debug)]
pub struct Tokens {
    pub background_colors: Vec<ColorStat>,
    pub text_colors: Vec<ColorStat>,
    pub border_colors: Vec<ColorStat>,
    /// Saturated colours on small elements (buttons, links, badges): likely brand/accent.
    pub accent_candidates: Vec<ColorStat>,
    pub gradients: Vec<(String, usize)>,
    pub fonts: Vec<(String, f64)>,
    pub type_scale: Vec<TypeStat>,
    pub spacing_px: Vec<(u32, usize)>,
    pub spacing_base_unit: u32,
    pub radius_px: Vec<(u32, usize)>,
    pub shadows: Vec<(String, usize)>,
    pub css_variables: serde_json::Value,
    pub loaded_fonts: serde_json::Value,
}

fn px(s: Option<&String>) -> Option<f32> {
    s?.trim().strip_suffix("px")?.parse::<f32>().ok()
}

/// Greedy clustering of weighted colours.
fn cluster(items: Vec<(Rgba, f64)>, threshold: f32, top: usize) -> Vec<ColorStat> {
    let mut items = items;
    items.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
    let mut clusters: Vec<(Rgba, f64)> = Vec::new();
    for (c, w) in items {
        if let Some(cl) = clusters.iter_mut().find(|(cc, _)| cc.dist(&c) < threshold) {
            cl.1 += w;
        } else {
            clusters.push((c, w));
        }
    }
    let total: f64 = clusters.iter().map(|c| c.1).sum::<f64>().max(1e-9);
    clusters.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
    clusters
        .into_iter()
        .take(top)
        .map(|(c, w)| ColorStat { hex: c.hex(), share: (w / total * 1000.0).round() / 1000.0, luminance: (c.luminance() as f64 * 100.0).round() / 100.0 })
        .filter(|c| c.share >= 0.005)
        .collect()
}

fn first_family(f: &str) -> String {
    f.split(',').next().unwrap_or("").trim().trim_matches(|c| c == '"' || c == '\'').to_string()
}

fn top_counts<K: std::hash::Hash + Eq + Clone + Ord>(m: HashMap<K, usize>, n: usize) -> Vec<(K, usize)> {
    let mut v: Vec<_> = m.into_iter().collect();
    v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    v.truncate(n);
    v
}

pub fn extract(nodes: &[StyledNode], css_variables: serde_json::Value, loaded_fonts: serde_json::Value) -> Tokens {
    let mut bg = Vec::new();
    let mut text = Vec::new();
    let mut border = Vec::new();
    let mut accent = Vec::new();
    let mut gradients: HashMap<String, usize> = HashMap::new();
    let mut fonts: HashMap<String, f64> = HashMap::new();
    let mut types: HashMap<(u32, u32, u32, String), (f64, Vec<String>)> = HashMap::new();
    let mut spacing: HashMap<u32, usize> = HashMap::new();
    let mut radius: HashMap<u32, usize> = HashMap::new();
    let mut shadows: HashMap<String, usize> = HashMap::new();

    for n in nodes {
        let st = &n.style;
        let area = (n.w.max(0) * n.h.max(0)) as f64;
        let small = n.w < 400 && n.h < 120;
        if let Some(c) = st.get("backgroundColor").and_then(|s| color::parse(s)) {
            if c.a > 0.5 {
                bg.push((c, area));
                if small && c.saturation() > 0.35 {
                    accent.push((c, area.sqrt()));
                }
            }
        }
        if let Some(bi) = st.get("backgroundImage") {
            if bi.contains("gradient") {
                *gradients.entry(bi.chars().take(160).collect()).or_default() += 1;
            }
        }
        if n.text_len > 0 {
            let tl = n.text_len as f64;
            if let Some(c) = st.get("color").and_then(|s| color::parse(s)) {
                if c.a > 0.3 {
                    text.push((c, tl));
                    if (n.tag == "a" || n.tag == "button") && c.saturation() > 0.35 {
                        accent.push((c, tl.sqrt()));
                    }
                }
            }
            let fam = st.get("fontFamily").map(|f| first_family(f)).unwrap_or_default();
            *fonts.entry(fam.clone()).or_default() += tl;
            if let Some(size) = px(st.get("fontSize")) {
                let weight: u32 = st.get("fontWeight").and_then(|w| w.parse().ok()).unwrap_or(400);
                let lh = px(st.get("lineHeight")).map(|l| l / size).unwrap_or(1.5);
                let key = (size.round() as u32, weight, (lh * 100.0).round() as u32, fam);
                let e = types.entry(key).or_insert((0.0, vec![]));
                e.0 += tl;
                if !e.1.contains(&n.tag) && e.1.len() < 4 {
                    e.1.push(n.tag.clone());
                }
            }
        }
        if px(st.get("borderTopWidth")).unwrap_or(0.0) > 0.0 {
            if let Some(c) = st.get("borderTopColor").and_then(|s| color::parse(s)) {
                if c.a > 0.1 {
                    border.push((c, 1.0));
                }
            }
        }
        for p in ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "marginTop", "marginBottom", "gap"] {
            if let Some(v) = px(st.get(p)) {
                if v >= 2.0 && v <= 256.0 {
                    *spacing.entry(v.round() as u32).or_default() += 1;
                }
            }
        }
        if let Some(r) = px(st.get("borderRadius")) {
            if r > 0.0 {
                *radius.entry(r.min(9999.0).round() as u32).or_default() += 1;
            }
        }
        if let Some(s) = st.get("boxShadow") {
            if s != "none" {
                *shadows.entry(s.clone()).or_default() += 1;
            }
        }
    }

    let total_text: f64 = types.values().map(|v| v.0).sum::<f64>().max(1.0);
    let mut type_scale: Vec<TypeStat> = types
        .into_iter()
        .map(|((size, weight, lh, font), (w, tags))| TypeStat {
            size_px: size as f64,
            weight,
            line_height: lh as f64 / 100.0,
            font,
            share: (w / total_text * 1000.0).round() / 1000.0,
            tags,
        })
        .filter(|t| t.share >= 0.003 || t.size_px >= 28.0)
        .collect();
    type_scale.sort_by(|a, b| b.size_px.partial_cmp(&a.size_px).unwrap().then(b.share.partial_cmp(&a.share).unwrap()));
    type_scale.truncate(14);

    let total_font: f64 = fonts.values().sum::<f64>().max(1.0);
    let mut fonts: Vec<(String, f64)> = fonts.into_iter().map(|(f, w)| (f, (w / total_font * 100.0).round() / 100.0)).filter(|f| f.1 > 0.0).collect();
    fonts.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());

    let spacing_px = top_counts(spacing, 14);
    let spacing_base_unit = {
        let total: usize = spacing_px.iter().map(|s| s.1).sum::<usize>().max(1);
        let on8: usize = spacing_px.iter().filter(|s| s.0 % 8 == 0).map(|s| s.1).sum();
        let on4: usize = spacing_px.iter().filter(|s| s.0 % 4 == 0).map(|s| s.1).sum();
        if on8 * 10 >= total * 7 { 8 } else if on4 * 10 >= total * 7 { 4 } else { 2 }
    };

    Tokens {
        background_colors: cluster(bg, 12.0, 8),
        text_colors: cluster(text, 12.0, 6),
        border_colors: cluster(border, 12.0, 4),
        accent_candidates: cluster(accent, 25.0, 5),
        gradients: top_counts(gradients, 5),
        fonts: fonts.into_iter().take(4).collect(),
        type_scale,
        spacing_px,
        spacing_base_unit,
        radius_px: top_counts(radius, 6),
        shadows: top_counts(shadows, 4),
        css_variables,
        loaded_fonts,
    }
}

/// Keep only CSS variables that look like design tokens (colours, fonts, radius, spacing),
/// skip library noise (twoslash, shiki, swiper...). Cap the count.
pub fn filter_css_vars(vars: &serde_json::Value, cap: usize) -> serde_json::Value {
    let noise = ["twoslash", "shiki", "swiper", "tw-", "toastify", "rdp", "docsearch", "algolia"];
    let mut out = serde_json::Map::new();
    if let Some(m) = vars.as_object() {
        for (k, v) in m {
            if out.len() >= cap {
                break;
            }
            if noise.iter().any(|n| k.contains(n)) {
                continue;
            }
            let val = v.as_str().unwrap_or("");
            if val.len() > 80 {
                continue;
            }
            out.insert(k.clone(), v.clone());
        }
    }
    serde_json::Value::Object(out)
}

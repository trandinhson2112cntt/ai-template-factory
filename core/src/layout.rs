//! Layout facts per section: where text, buttons, media, inputs and card groups sit, and how big,
//! measured from the crawl (layout.json + screenshot). Geometry and colour only: no source text,
//! no image URLs, no pixels beyond a coarse colour grid for media placeholders.
//!
//! The facts go to Claude (so it emits the right number of nav links / cards / buttons) and,
//! unchanged, into the IR (`source.layout`) so the template can match section heights, cover
//! media, card rows and button styles without guessing.
use crate::color::{self, Rgba};
use crate::shots::SectionBox;
use image::{DynamicImage, GenericImageView};
use serde_json::{json, Value};

const GRID_COLS: u32 = 4;
const GRID_ROWS: u32 = 3;

fn num(v: &Value, k: &str) -> f64 {
    v[k].as_f64().unwrap_or(0.0)
}

fn center_in(v: &Value, y0: f64, y1: f64) -> bool {
    let c = num(v, "y") + num(v, "h") / 2.0;
    c >= y0 && c < y1
}

fn rel(v: &Value, y0: f64) -> Value {
    let mut o = v.clone();
    o["y"] = json!((num(v, "y") - y0).round() as i64);
    o
}

/// Mean colour of a rectangle of the screenshot.
fn mean_rgb(img: &DynamicImage, x: u32, y: u32, w: u32, h: u32) -> Option<Rgba> {
    let (iw, ih) = img.dimensions();
    let (x1, y1) = ((x + w).min(iw), (y + h).min(ih));
    if x >= x1 || y >= y1 {
        return None;
    }
    let step = (((x1 - x) * (y1 - y)) as f64 / 4000.0).sqrt().max(1.0) as u32;
    let (mut r, mut g, mut b, mut n) = (0u64, 0u64, 0u64, 0u64);
    let mut yy = y;
    while yy < y1 {
        let mut xx = x;
        while xx < x1 {
            let p = img.get_pixel(xx, yy);
            r += p[0] as u64;
            g += p[1] as u64;
            b += p[2] as u64;
            n += 1;
            xx += step;
        }
        yy += step;
    }
    Some(Rgba { r: (r / n) as u8, g: (g / n) as u8, b: (b / n) as u8, a: 1.0 })
}

/// 4x3 grid of mean colours: enough for a soft placeholder of the same tone, not a picture.
fn colour_grid(img: &DynamicImage, m: &Value) -> Vec<String> {
    let (x, y, w, h) = (num(m, "x").max(0.0) as u32, num(m, "y").max(0.0) as u32, num(m, "w") as u32, num(m, "h") as u32);
    let mut out = Vec::new();
    for r in 0..GRID_ROWS {
        for c in 0..GRID_COLS {
            let cw = w / GRID_COLS;
            let ch = h / GRID_ROWS;
            if let Some(col) = mean_rgb(img, x + c * cw, y + r * ch, cw.max(1), ch.max(1)) {
                out.push(col.hex());
            }
        }
    }
    out
}

/// The most common colour along a section's left and right edges (its background).
fn edge_background(img: &DynamicImage, y: u32, h: u32) -> Option<String> {
    let (iw, ih) = img.dimensions();
    // Quantised colour -> (votes, sum of real r, g, b) so the answer is a real average, not the bucket.
    let mut counts: std::collections::HashMap<[u8; 3], (u32, [u64; 3])> = Default::default();
    let y1 = (y + h).min(ih);
    let mut yy = y;
    let step = (h / 60).max(1);
    while yy < y1 {
        for xx in [2, 12, iw.saturating_sub(13), iw.saturating_sub(3)] {
            let p = img.get_pixel(xx.min(iw - 1), yy);
            // Quantise to 8 levels per channel so noise does not split the vote.
            let e = counts.entry([p[0] & 0xf8, p[1] & 0xf8, p[2] & 0xf8]).or_default();
            e.0 += 1;
            for i in 0..3 {
                e.1[i] += p[i] as u64;
            }
        }
        yy += step;
    }
    let total: u32 = counts.values().map(|v| v.0).sum();
    let (_, (n, sum)) = counts.into_iter().max_by_key(|(_, v)| v.0)?;
    let avg = |i: usize| (sum[i] / n as u64) as u8;
    // A photo edge has no dominant colour.
    (n * 10 >= total * 4).then(|| Rgba { r: avg(0), g: avg(1), b: avg(2), a: 1.0 }.hex())
}

/// Facts for every normalised section, in order.
pub fn facts(layout: &Value, boxes: &[SectionBox], img: Option<&DynamicImage>, page_w: f64) -> Vec<Value> {
    let arr = |k: &str| layout[k].as_array().cloned().unwrap_or_default();
    let (texts, buttons, media, inputs, groups, panels) = (arr("texts"), arr("buttons"), arr("media"), arr("inputs"), arr("groups"), arr("panels"));
    let page_end = boxes.last().map(|b| b.y + b.h).unwrap_or(0);
    boxes
        .iter()
        .enumerate()
        .map(|(i, b)| {
            // Vertical space this section owns, up to the next section (margins between blocks count).
            let span = boxes.get(i + 1).map(|n| n.y.saturating_sub(b.y)).unwrap_or(page_end - b.y).max(b.h);
            let (y0, y1) = (b.y as f64, (b.y + b.h) as f64);
            let area = page_w * b.h as f64;
            let pick = |list: &[Value]| -> Vec<Value> { list.iter().filter(|v| center_in(v, y0, y1)).map(|v| rel(v, y0)).collect() };
            let ts = pick(&texts);
            let bs = pick(&buttons);
            let mut ms = pick(&media);
            let is_ = pick(&inputs);
            // Biggest panel fully inside the section.
            let panel = panels
                .iter()
                .filter(|p| num(p, "y") >= y0 - 2.0 && num(p, "y") + num(p, "h") <= y1 + 2.0)
                .max_by(|a, b| (num(a, "w") * num(a, "h")).total_cmp(&(num(b, "w") * num(b, "h"))))
                .map(|p| {
                    let mut p = rel(p, y0);
                    p["bg"] = json!(p["bg"].as_str().and_then(color::parse).map(|c| c.hex()));
                    p
                });
            // Media: drop tiny icons; add the colour grid for photo-like media.
            ms.retain(|m| m["kind"] != "icon");
            if let Some(img) = img {
                for m in ms.iter_mut() {
                    if matches!(m["kind"].as_str(), Some("image" | "video" | "canvas")) {
                        let mut abs_m = m.clone();
                        abs_m["y"] = json!(num(m, "y") + y0);
                        m["colors"] = json!(colour_grid(img, &abs_m));
                    }
                }
            }
            // Cover media: one photo/video covering most of the section, text drawn on top.
            let cover = ms
                .iter()
                .filter(|m| matches!(m["kind"].as_str(), Some("image" | "video" | "canvas")))
                .filter(|m| num(m, "w") * num(m, "h") >= area * 0.55)
                .max_by(|a, b| (num(a, "w") * num(a, "h")).total_cmp(&(num(b, "w") * num(b, "h"))))
                .cloned();
            // Best card group: most items x area, items fully inside the section, not nav menus.
            let best_group = groups
                .iter()
                .filter(|g| center_in(g, y0, y1) && num(g, "h") <= b.h as f64 + 4.0)
                .filter(|g| g["items"].as_array().map_or(0, |a| a.len()) >= 2)
                .filter(|g| {
                    let ws: Vec<f64> = g["items"].as_array().unwrap().iter().map(|i| num(i, "w")).collect();
                    let (mn, mx) = ws.iter().fold((f64::MAX, 0.0f64), |(a, b), w| (a.min(*w), b.max(*w)));
                    mn >= mx * 0.6
                })
                .filter(|g| !g["nav"].as_bool().unwrap_or(false) || b.h < 220)
                .max_by(|a, b| {
                    let score = |g: &Value| num(g, "w") * num(g, "h") * (g["items"].as_array().map_or(0, |a| a.len()) as f64).sqrt();
                    score(a).total_cmp(&score(b))
                })
                .map(|g| {
                    let mut g = rel(g, y0);
                    if let Some(items) = g["items"].as_array_mut() {
                        for it in items.iter_mut() {
                            *it = rel(it, y0);
                        }
                    }
                    g
                });
            let largest_text = ts.iter().max_by(|a, b| num(a, "size").total_cmp(&num(b, "size"))).cloned();
            // Main text colour: among the biggest texts (>= 80% of the largest size), the colour with most characters.
            let max_size = largest_text.as_ref().map(|t| num(t, "size")).unwrap_or(0.0);
            let mut votes: Vec<(String, f64)> = Vec::new();
            for t in ts.iter().filter(|t| num(t, "size") >= max_size * 0.8) {
                if let Some(c) = t["color"].as_str().and_then(color::parse).filter(|c| c.a > 0.5) {
                    let w = num(t, "chars").max(1.0) * num(t, "size");
                    match votes.iter_mut().find(|(h, _)| *h == c.hex()) {
                        Some(v) => v.1 += w,
                        None => votes.push((c.hex(), w)),
                    }
                }
            }
            let text_color = votes.into_iter().max_by(|a, b| a.1.total_cmp(&b.1)).map(|(h, _)| h);
            let nav_links: Vec<&Value> = bs
                .iter()
                .filter(|x| !x["card"].as_bool().unwrap_or(false) && !x["icon_only"].as_bool().unwrap_or(false))
                .filter(|x| !x["button"].as_bool().unwrap_or(false) || x["dropdown"].as_bool().unwrap_or(false))
                .collect();
            let bg = img.and_then(|i| edge_background(i, b.y, b.h));
            json!({
                "index": b.index,
                "y": b.y, "h": b.h, "span": span,
                "background": bg,
                "cover": cover,
                "text_color": text_color,
                "largest_text": largest_text,
                "texts": ts,
                "buttons": bs,
                "media": ms,
                "inputs": is_,
                "group": best_group,
                "panel": panel,
                "counts": {
                    "texts": ts.len(),
                    "links": nav_links.len(),
                    "dropdowns": bs.iter().filter(|x| x["dropdown"].as_bool().unwrap_or(false)).count(),
                    "buttons": bs.iter().filter(|x| x["button"].as_bool().unwrap_or(false) && !x["icon_only"].as_bool().unwrap_or(false)).count(),
                    "filled_buttons": bs.iter().filter(|x| x["filled"].as_bool().unwrap_or(false) && !x["icon_only"].as_bool().unwrap_or(false)).count(),
                    "media": ms.len(),
                    "inputs": is_.len(),
                    "cards": best_group.as_ref().and_then(|g| g["items"].as_array().map(|a| a.len())).unwrap_or(0),
                },
            })
        })
        .collect()
}

/// One line per section for the prompt: what Claude must keep (counts, cover, sizes).
pub fn summary(f: &Value) -> String {
    let c = &f["counts"];
    let mut parts = vec![format!("{} text blocks", c["texts"])];
    if let Some(t) = f["largest_text"].as_object() {
        parts.push(format!("largest text {}px/{} weight, {} chars", t["size"], t["weight"], t["chars"]));
    }
    if c["links"].as_u64().unwrap_or(0) > 0 {
        parts.push(format!("{} text links ({} open a menu)", c["links"], c["dropdowns"]));
    }
    if c["buttons"].as_u64().unwrap_or(0) > 0 {
        parts.push(format!("{} buttons ({} filled)", c["buttons"], c["filled_buttons"]));
    }
    if c["inputs"].as_u64().unwrap_or(0) > 0 {
        let kinds: Vec<String> = f["inputs"].as_array().unwrap().iter().filter_map(|i| i["type"].as_str().map(String::from)).collect();
        parts.push(format!("inputs: {}", kinds.join(", ")));
    }
    if c["cards"].as_u64().unwrap_or(0) > 0 {
        parts.push(format!("{} repeated items", c["cards"]));
    }
    if let Some(cov) = f["cover"].as_object() {
        parts.push(format!("full-bleed {} behind the content", cov["kind"].as_str().unwrap_or("image")));
    }
    let logos = f["media"].as_array().map_or(0, |m| m.iter().filter(|x| x["kind"] == "logo").count());
    if logos > 0 {
        parts.push(format!("{logos} logo/illustration"));
    }
    parts.join("; ")
}

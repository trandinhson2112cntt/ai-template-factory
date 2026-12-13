//! Visual similarity between the source page and the generated site, from two full-page
//! screenshots taken at the same viewport width (1440 px).
//!
//! The generated site keeps the source LAYOUT with NEW content (no copied text or images), so a
//! raw pixel diff would mostly measure "different words, different photo". The score therefore
//! looks at what a person sees when squinting at both pages side by side:
//!
//! - `layout`: SSIM of the two pages blurred to ~12 px detail (where the dark / light masses,
//!   bands, headings, cards and media sit). Different glyphs at the same place score well;
//!   a missing hero or a band in the wrong place does not.
//! - `color`:  mean colour agreement over 96 x 96 px blocks (backgrounds, bands, media tone).
//! - `detail`: plain SSIM at 4 px detail, reported for reference (low when text differs, by design).
//!
//! Empty space counts little: windows that are flat and equal in both pages get a small weight,
//! so a mostly white page does not score high just because the source is mostly white too.
//!
//! `score = (layout + color) / 2`, in percent. Both pages are compared over the SOURCE height:
//! the generated page is cropped or padded with white, so a page that is much shorter or longer
//! loses points. `above_fold` is the same score on the first 900 px.
use anyhow::{Context, Result};
use image::{imageops::FilterType, GrayImage, ImageBuffer, Rgb, RgbImage};
use serde::Serialize;
use std::path::Path;

/// Analysis width: 1440 px pages are compared at 1/4 scale.
const W: u32 = 360;
const FOLD_PX: u32 = 900;

#[derive(Serialize, Debug, Clone)]
pub struct Score {
    /// Overall similarity, 0..100.
    pub score: f64,
    pub layout: f64,
    pub color: f64,
    pub detail: f64,
    /// Score on the first screen (900 px).
    pub above_fold: f64,
    pub source_height: u32,
    pub output_height: u32,
}

fn load_scaled(p: &Path) -> Result<RgbImage> {
    let img = image::open(p).with_context(|| format!("cannot open {}", p.display()))?.to_rgb8();
    let h = ((img.height() as f64) * W as f64 / img.width() as f64).round().max(1.0) as u32;
    Ok(image::imageops::resize(&img, W, h, FilterType::Triangle))
}

/// Crop or pad (with white) to height h.
fn fit_height(img: &RgbImage, h: u32) -> RgbImage {
    let mut out: RgbImage = ImageBuffer::from_pixel(img.width(), h, Rgb([255, 255, 255]));
    image::imageops::replace(&mut out, &image::imageops::crop_imm(img, 0, 0, img.width(), img.height().min(h)).to_image(), 0, 0);
    out
}

fn gray(img: &RgbImage) -> GrayImage {
    image::DynamicImage::ImageRgb8(img.clone()).to_luma8()
}

/// Mean SSIM over 8x8 windows, stride 4 (Wang et al. 2004 constants, L = 255).
pub fn ssim(a: &GrayImage, b: &GrayImage) -> f64 {
    let (w, h) = (a.width().min(b.width()), a.height().min(b.height()));
    let (c1, c2) = ((0.01f64 * 255.0).powi(2), (0.03f64 * 255.0).powi(2));
    let (mut sum, mut n, mut n_w) = (0.0, 0u64, 0.0);
    let win = 8;
    let mut y = 0;
    while y + win <= h {
        let mut x = 0;
        while x + win <= w {
            let (mut sa, mut sb, mut saa, mut sbb, mut sab) = (0.0, 0.0, 0.0, 0.0, 0.0);
            for yy in y..y + win {
                for xx in x..x + win {
                    let pa = a.get_pixel(xx, yy)[0] as f64;
                    let pb = b.get_pixel(xx, yy)[0] as f64;
                    sa += pa;
                    sb += pb;
                    saa += pa * pa;
                    sbb += pb * pb;
                    sab += pa * pb;
                }
            }
            let k = (win * win) as f64;
            let (ma, mb) = (sa / k, sb / k);
            let (va, vb, cov) = (saa / k - ma * ma, sbb / k - mb * mb, sab / k - ma * mb);
            let v = ((2.0 * ma * mb + c1) * (2.0 * cov + c2)) / ((ma * ma + mb * mb + c1) * (va + vb + c2));
            let w = weight(va.max(0.0).sqrt() + vb.max(0.0).sqrt(), (ma - mb).abs());
            sum += v * w;
            n_w += w;
            n += 1;
            x += 4;
        }
        y += 4;
    }
    if n == 0 || n_w == 0.0 { 1.0 } else { sum / n_w }
}

/// How much a window counts. Empty space (flat and equal in both pages) counts little, so a page
/// that is mostly white cannot score high just because the source is mostly white too: what
/// matters is whether the things on the page (text, media, bands, edges) are where they should be.
fn weight(sd_sum: f64, mean_diff: f64) -> f64 {
    0.1 + 0.9 * ((sd_sum + mean_diff) / 24.0).min(1.0)
}

/// Mean colour agreement over blocks of `block` px (at analysis scale).
fn color_agreement(a: &RgbImage, b: &RgbImage, block: u32) -> f64 {
    let (w, h) = (a.width().min(b.width()), a.height().min(b.height()));
    let mean = |img: &RgbImage, x0: u32, y0: u32| {
        let (mut r, mut g, mut bl, mut n) = (0.0, 0.0, 0.0, 0.0);
        for y in y0..(y0 + block).min(h) {
            for x in x0..(x0 + block).min(w) {
                let p = img.get_pixel(x, y);
                r += p[0] as f64;
                g += p[1] as f64;
                bl += p[2] as f64;
                n += 1.0;
            }
        }
        (r / n, g / n, bl / n)
    };
    let sd = |img: &RgbImage, x0: u32, y0: u32| {
        let (mut s1, mut s2, mut n) = (0.0, 0.0, 0.0);
        for y in y0..(y0 + block).min(h) {
            for x in x0..(x0 + block).min(w) {
                let p = img.get_pixel(x, y);
                let l = (p[0] as f64 + p[1] as f64 + p[2] as f64) / 3.0;
                s1 += l;
                s2 += l * l;
                n += 1.0;
            }
        }
        (s2 / n - (s1 / n).powi(2)).max(0.0).sqrt()
    };
    let (mut sum, mut n) = (0.0, 0.0);
    let mut y = 0;
    while y < h {
        let mut x = 0;
        while x < w {
            let (ra, ga, ba) = mean(a, x, y);
            let (rb, gb, bb) = mean(b, x, y);
            let w = weight(sd(a, x, y) + sd(b, x, y), ((ra + ga + ba) - (rb + gb + bb)).abs() / 3.0);
            // Redmean distance, 0..~765; 150 apart (e.g. mid grey vs white) counts as no match.
            let rm = (ra + rb) / 2.0;
            let d = (((512.0 + rm) * (ra - rb).powi(2)) / 256.0 + 4.0 * (ga - gb).powi(2) + ((767.0 - rm) * (ba - bb).powi(2)) / 256.0).sqrt();
            sum += (1.0 - d / 150.0).max(0.0) * w;
            n += w;
            x += block;
        }
        y += block;
    }
    if n == 0.0 { 1.0 } else { sum / n }
}

fn parts(a: &RgbImage, b: &RgbImage) -> (f64, f64, f64) {
    let (ga, gb) = (gray(a), gray(b));
    let layout = ssim(&image::imageops::blur(&ga, 3.0), &image::imageops::blur(&gb, 3.0));
    let detail = ssim(&ga, &gb);
    let color = color_agreement(a, b, 24);
    (layout.max(0.0), color, detail.max(0.0))
}

fn pct(x: f64) -> f64 {
    (x * 1000.0).round() / 10.0
}

/// Compare a source screenshot with a generated one. Optionally writes a side-by-side image
/// (source | generated | difference heat map) to `diff_out`.
pub fn compare(source: &Path, output: &Path, diff_out: Option<&Path>) -> Result<Score> {
    let a = load_scaled(source)?;
    let b_raw = load_scaled(output)?;
    let h = a.height();
    let b = fit_height(&b_raw, h);
    let (layout, color, detail) = parts(&a, &b);
    let fold = (FOLD_PX / 4).min(h);
    let fa = image::imageops::crop_imm(&a, 0, 0, W, fold).to_image();
    let fb = image::imageops::crop_imm(&b, 0, 0, W, fold).to_image();
    let (fl, fc, _) = parts(&fa, &fb);
    if let Some(p) = diff_out {
        write_diff(&a, &b, p)?;
    }
    Ok(Score {
        score: pct((layout + color) / 2.0),
        layout: pct(layout),
        color: pct(color),
        detail: pct(detail),
        above_fold: pct((fl + fc) / 2.0),
        source_height: h * 4,
        output_height: b_raw.height() * 4,
    })
}

fn write_diff(a: &RgbImage, b: &RgbImage, p: &Path) -> Result<()> {
    let (w, h) = (a.width(), a.height());
    let ba = image::imageops::blur(a, 3.0);
    let bb = image::imageops::blur(b, 3.0);
    let mut out: RgbImage = ImageBuffer::from_pixel(w * 3 + 16, h, Rgb([255, 255, 255]));
    image::imageops::replace(&mut out, a, 0, 0);
    image::imageops::replace(&mut out, b, (w + 8) as i64, 0);
    for y in 0..h {
        for x in 0..w {
            let (pa, pb) = (ba.get_pixel(x, y), bb.get_pixel(x, y));
            let d = (0..3).map(|i| (pa[i] as i32 - pb[i] as i32).unsigned_abs()).max().unwrap_or(0).min(255) as u8;
            out.put_pixel(2 * (w + 8) + x, y, Rgb([d, 0, 255 - d]));
        }
    }
    out.save(p)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str, img: &RgbImage) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("studio-sim-{}-{name}.png", std::process::id()));
        img.save(&p).unwrap();
        p
    }

    fn page(hero: [u8; 3], h: u32) -> RgbImage {
        let mut img: RgbImage = ImageBuffer::from_pixel(1440, h, Rgb([255, 255, 255]));
        for y in 100..900.min(h) {
            for x in 0..1440 {
                img.put_pixel(x, y, Rgb(hero));
            }
        }
        // Dark footer at the bottom of the page.
        for y in h.saturating_sub(200)..h {
            for x in 0..1440 {
                img.put_pixel(x, y, Rgb([15, 35, 40]));
            }
        }
        img
    }

    #[test]
    fn identical_pages_score_100() {
        let p = tmp("same", &page([30, 60, 40], 2000));
        let s = compare(&p, &p, None).unwrap();
        assert!(s.score > 99.9, "{s:?}");
    }

    #[test]
    fn missing_hero_scores_low_and_shorter_page_loses_points() {
        let src = tmp("src", &page([30, 60, 40], 2000));
        let no_hero = tmp("nohero", &page([255, 255, 255], 2000));
        let short = tmp("short", &page([30, 60, 40], 1200));
        let s1 = compare(&src, &no_hero, None).unwrap();
        let s2 = compare(&src, &short, None).unwrap();
        assert!(s1.score < 75.0, "{s1:?}");
        assert!(s2.score < 99.0 && s2.score > s1.score, "{s2:?}");
        assert!(s2.above_fold > 99.0);
    }
}

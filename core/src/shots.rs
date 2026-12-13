//! Crop the full-page screenshot into one image set per section, resize and JPEG-compress.
//! Claude bills roughly (w*h)/750 tokens per image, so this is where most token savings come from.
use anyhow::Result;
use image::{codecs::jpeg::JpegEncoder, imageops::FilterType, DynamicImage, GenericImageView};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct SectionBox {
    pub index: usize,
    pub tag: String,
    pub y: u32,
    pub h: u32,
    pub heading: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct SectionShots {
    pub index: usize,
    pub tag: String,
    pub y: u32,
    pub h: u32,
    pub heading: Option<String>,
    pub images: Vec<PathBuf>,
}

pub struct ShotOptions {
    pub target_width: u32,
    pub max_chunk_height: u32,
    pub jpeg_quality: u8,
}

impl Default for ShotOptions {
    fn default() -> Self {
        Self { target_width: 1000, max_chunk_height: 1400, jpeg_quality: 78 }
    }
}

#[derive(Serialize, Debug, Default)]
pub struct ShotStats {
    pub source_bytes: u64,
    pub output_bytes: u64,
    pub images: usize,
    pub est_image_tokens: u64,
}

/// Make sure sections tile the page: sort, clip overlaps, and add "gap" sections for big holes.
/// If detection found almost nothing, fall back to fixed-height slices.
pub fn normalize(mut boxes: Vec<SectionBox>, page_h: u32) -> Vec<SectionBox> {
    boxes.retain(|b| b.h >= 40 && b.y < page_h);
    boxes.sort_by_key(|b| b.y);
    let covered: u32 = boxes.iter().map(|b| b.h).sum();
    if boxes.len() < 2 || covered < page_h * 6 / 10 {
        let slice = 1000;
        return (0..page_h.div_ceil(slice))
            .map(|i| SectionBox { index: i as usize, tag: "slice".into(), y: i * slice, h: slice.min(page_h - i * slice), heading: None })
            .collect();
    }
    let mut out: Vec<SectionBox> = Vec::new();
    let mut cursor = 0u32;
    for mut b in boxes {
        if b.y + b.h <= cursor {
            continue; // fully inside previous
        }
        if b.y < cursor {
            b.h -= cursor - b.y;
            b.y = cursor;
        }
        // A bar above the first detected block (often a fixed announcement bar) is its own section.
        let min_gap = if cursor == 0 { 32 } else { 120 };
        if b.y > cursor + min_gap {
            out.push(SectionBox { index: 0, tag: "gap".into(), y: cursor, h: b.y - cursor, heading: None });
        }
        cursor = b.y + b.h;
        out.push(b);
    }
    if page_h > cursor + 120 {
        out.push(SectionBox { index: 0, tag: "gap".into(), y: cursor, h: page_h - cursor, heading: None });
    }
    // Merge small fragments (a lone heading row, a button bar) into the block below them,
    // except the very first block (usually the navbar) and the last one (footer).
    let mut merged: Vec<SectionBox> = Vec::new();
    let n = out.len();
    let mut pending: Option<SectionBox> = None;
    for (i, b) in out.into_iter().enumerate() {
        let b = match pending.take() {
            Some(p) => SectionBox { y: p.y, h: b.y + b.h - p.y, heading: p.heading.or(b.heading), tag: b.tag, index: 0 },
            None => b,
        };
        // Landmarks (a header/nav bar, an announcement bar above it) stay their own section.
        let landmark = matches!(b.tag.as_str(), "header" | "nav" | "footer") || (i == 1 && b.h < 160 && b.tag != "gap");
        if i > 0 && i + 1 < n && b.h < 160 && !landmark {
            pending = Some(b);
        } else {
            merged.push(b);
        }
    }
    if let Some(p) = pending {
        merged.push(p);
    }
    let mut out = merged;
    for (i, b) in out.iter_mut().enumerate() {
        b.index = i;
    }
    out
}

pub fn crop_sections(screenshot: &Path, boxes: &[SectionBox], out_dir: &Path, opt: &ShotOptions) -> Result<(Vec<SectionShots>, ShotStats)> {
    std::fs::create_dir_all(out_dir)?;
    let img = image::open(screenshot)?;
    let (w, h) = img.dimensions();
    let mut stats = ShotStats { source_bytes: std::fs::metadata(screenshot)?.len(), ..Default::default() };
    let scale = (opt.target_width as f32 / w as f32).min(1.0);
    let mut result = Vec::new();
    for b in boxes {
        let y0 = b.y.min(h.saturating_sub(1));
        let y1 = (b.y + b.h).min(h);
        if y1 <= y0 {
            continue;
        }
        // Split very tall sections in source pixels so each chunk is <= max_chunk_height after scaling.
        let src_chunk = ((opt.max_chunk_height as f32) / scale) as u32;
        let mut images = Vec::new();
        let mut y = y0;
        let mut part = 0;
        while y < y1 {
            let ch = src_chunk.min(y1 - y);
            let crop = img.crop_imm(0, y, w, ch);
            let resized: DynamicImage = if scale < 1.0 {
                crop.resize_exact((w as f32 * scale) as u32, ((ch as f32 * scale) as u32).max(1), FilterType::Triangle)
            } else {
                crop
            };
            let path = out_dir.join(format!("section-{:02}-{}.jpg", b.index, part));
            let mut f = std::io::BufWriter::new(std::fs::File::create(&path)?);
            JpegEncoder::new_with_quality(&mut f, opt.jpeg_quality).encode_image(&resized.to_rgb8())?;
            drop(f);
            stats.output_bytes += std::fs::metadata(&path)?.len();
            stats.images += 1;
            stats.est_image_tokens += (resized.width() as u64 * resized.height() as u64) / 750;
            images.push(path);
            y += ch;
            part += 1;
        }
        result.push(SectionShots { index: b.index, tag: b.tag.clone(), y: b.y, h: b.h, heading: b.heading.clone(), images });
    }
    Ok((result, stats))
}

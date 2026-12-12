//! Parse CSS computed colours (rgb/rgba, oklch/oklab, color(srgb ...), hex) into sRGB.

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rgba {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: f32,
}

impl Rgba {
    pub fn hex(&self) -> String {
        format!("#{:02x}{:02x}{:02x}", self.r, self.g, self.b)
    }
    pub fn dist(&self, o: &Rgba) -> f32 {
        // "Redmean" approximation of perceptual distance, cheap and good enough for clustering.
        let rm = (self.r as f32 + o.r as f32) / 2.0;
        let dr = self.r as f32 - o.r as f32;
        let dg = self.g as f32 - o.g as f32;
        let db = self.b as f32 - o.b as f32;
        (((512.0 + rm) * dr * dr) / 256.0 + 4.0 * dg * dg + ((767.0 - rm) * db * db) / 256.0).sqrt()
    }
    pub fn luminance(&self) -> f32 {
        let f = |c: u8| {
            let c = c as f32 / 255.0;
            if c <= 0.03928 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
        };
        0.2126 * f(self.r) + 0.7152 * f(self.g) + 0.0722 * f(self.b)
    }
    pub fn saturation(&self) -> f32 {
        let mx = self.r.max(self.g).max(self.b) as f32;
        let mn = self.r.min(self.g).min(self.b) as f32;
        if mx == 0.0 { 0.0 } else { (mx - mn) / mx }
    }
}

fn nums(inner: &str) -> Vec<f32> {
    inner
        .split(|c: char| c == ',' || c == '/' || c.is_whitespace())
        .filter(|s| !s.is_empty())
        .filter_map(|s| {
            if let Some(p) = s.strip_suffix('%') {
                p.parse::<f32>().ok().map(|v| v / 100.0)
            } else if s == "none" {
                Some(0.0)
            } else {
                s.trim_end_matches("deg").parse::<f32>().ok()
            }
        })
        .collect()
}

fn to_u8(v: f32) -> u8 {
    (v.clamp(0.0, 1.0) * 255.0).round() as u8
}

fn linear_to_srgb(c: f32) -> f32 {
    if c <= 0.0031308 { 12.92 * c } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 }
}

fn oklab_to_rgb(l: f32, a: f32, b: f32) -> (f32, f32, f32) {
    let l_ = l + 0.396_337_78 * a + 0.215_803_76 * b;
    let m_ = l - 0.105_561_346 * a - 0.063_854_17 * b;
    let s_ = l - 0.089_484_18 * a - 1.291_485_5 * b;
    let (l3, m3, s3) = (l_.powi(3), m_.powi(3), s_.powi(3));
    let r = 4.076_741_7 * l3 - 3.307_711_6 * m3 + 0.230_969_94 * s3;
    let g = -1.268_438 * l3 + 2.609_757_4 * m3 - 0.341_319_38 * s3;
    let bb = -0.004_196_086_3 * l3 - 0.703_418_6 * m3 + 1.707_614_7 * s3;
    (linear_to_srgb(r), linear_to_srgb(g), linear_to_srgb(bb))
}

pub fn parse(s: &str) -> Option<Rgba> {
    let s = s.trim();
    if s.is_empty() || s == "transparent" || s == "none" {
        return None;
    }
    let (fname, inner) = match (s.find('('), s.rfind(')')) {
        (Some(o), Some(c)) => (&s[..o], &s[o + 1..c]),
        _ => {
            let h = s.strip_prefix('#')?;
            if h.len() == 6 {
                return Some(Rgba {
                    r: u8::from_str_radix(&h[0..2], 16).ok()?,
                    g: u8::from_str_radix(&h[2..4], 16).ok()?,
                    b: u8::from_str_radix(&h[4..6], 16).ok()?,
                    a: 1.0,
                });
            }
            return None;
        }
    };
    match fname {
        "rgb" | "rgba" => {
            let n = nums(inner);
            if n.len() < 3 { return None; }
            Some(Rgba { r: n[0].round() as u8, g: n[1].round() as u8, b: n[2].round() as u8, a: *n.get(3).unwrap_or(&1.0) })
        }
        "oklch" => {
            let n = nums(inner);
            if n.len() < 3 { return None; }
            let (l, c, h) = (n[0], n[1], n[2].to_radians());
            let (r, g, b) = oklab_to_rgb(l, c * h.cos(), c * h.sin());
            Some(Rgba { r: to_u8(r), g: to_u8(g), b: to_u8(b), a: *n.get(3).unwrap_or(&1.0) })
        }
        "oklab" => {
            let n = nums(inner);
            if n.len() < 3 { return None; }
            let (r, g, b) = oklab_to_rgb(n[0], n[1], n[2]);
            Some(Rgba { r: to_u8(r), g: to_u8(g), b: to_u8(b), a: *n.get(3).unwrap_or(&1.0) })
        }
        "color" => {
            // color(srgb r g b / a) with 0..1 channels
            let rest = inner.trim_start_matches("srgb").trim_start_matches("display-p3");
            let n = nums(rest);
            if n.len() < 3 { return None; }
            Some(Rgba { r: to_u8(n[0]), g: to_u8(n[1]), b: to_u8(n[2]), a: *n.get(3).unwrap_or(&1.0) })
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_common_forms() {
        assert_eq!(parse("rgb(255, 0, 0)").unwrap().hex(), "#ff0000");
        assert_eq!(parse("rgba(0, 0, 0, 0.5)").unwrap().a, 0.5);
        assert!(parse("rgba(0, 0, 0, 0)").unwrap().a == 0.0);
        // Tailwind v4 white
        assert_eq!(parse("oklch(1 0 0)").unwrap().hex(), "#ffffff");
        // Tailwind v4 blue-500 = oklch(62.3% 0.214 259.815) ~ #3080ff
        let b = parse("oklch(0.623 0.214 259.815)").unwrap();
        assert!(b.dist(&parse("#3080ff").unwrap()) < 20.0, "{}", b.hex());
        assert_eq!(parse("color(srgb 1 1 1)").unwrap().hex(), "#ffffff");
    }
}

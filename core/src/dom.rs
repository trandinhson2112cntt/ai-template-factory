//! Shrink raw HTML into a compact, indented outline Claude can read cheaply.
//! Drops scripts/styles/svg internals/hidden stuff, keeps only meaningful attributes,
//! collapses wrapper chains, truncates text.
use scraper::{ElementRef, Html, Node};

const DROP: &[&str] = &[
    "script", "style", "noscript", "template", "link", "meta", "iframe", "head", "canvas", "object", "embed",
];
const KEEP_ATTRS: &[&str] = &["id", "href", "alt", "role", "aria-label", "type", "placeholder", "name"];
const MAX_TEXT: usize = 80;

pub struct ShrinkStats {
    pub input_bytes: usize,
    pub output_bytes: usize,
}

pub fn shrink(html: &str, max_bytes: usize) -> (String, ShrinkStats) {
    let doc = Html::parse_document(html);
    let mut out = String::new();
    if let Some(body) = doc.root_element().children().filter_map(ElementRef::wrap).find(|e| e.value().name() == "body") {
        walk(body, 0, &mut out);
    }
    if out.len() > max_bytes {
        // Cut on a line boundary.
        let cut = out[..max_bytes].rfind('\n').unwrap_or(max_bytes);
        out.truncate(cut);
        out.push_str("\n… (truncated)\n");
    }
    let stats = ShrinkStats { input_bytes: html.len(), output_bytes: out.len() };
    (out, stats)
}

fn is_hidden(el: &ElementRef) -> bool {
    let v = el.value();
    v.attr("hidden").is_some()
        || v.attr("aria-hidden") == Some("true")
        || v.attr("style").map(|s| s.replace(' ', "").contains("display:none")).unwrap_or(false)
}

fn own_text(el: &ElementRef) -> String {
    let mut t = String::new();
    for c in el.children() {
        if let Node::Text(tx) = c.value() {
            t.push_str(tx);
            t.push(' ');
        }
    }
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() > MAX_TEXT {
        let s: String = t.chars().take(MAX_TEXT).collect();
        format!("{s}…")
    } else {
        t
    }
}

fn element_children<'a>(el: &ElementRef<'a>) -> Vec<ElementRef<'a>> {
    el.children()
        .filter_map(ElementRef::wrap)
        .filter(|c| !DROP.contains(&c.value().name()) && !is_hidden(c))
        .collect()
}

/// CSS-in-JS / scoped-style hashes (svelte-1elxaub, css-1x2y3z, sc-AbCdE, jsx-123) carry no meaning.
fn is_generated_class(c: &str) -> bool {
    ["svelte-", "css-", "sc-", "jsx-", "emotion-", "astro-"].iter().any(|p| c.starts_with(p))
        || c.chars().filter(|ch| ch.is_ascii_digit()).count() >= 3
}

fn label(el: &ElementRef) -> String {
    let v = el.value();
    let name = v.name();
    let mut s = name.to_string();
    for a in KEEP_ATTRS {
        if let Some(val) = v.attr(a) {
            let val: String = val.chars().take(60).collect();
            s.push_str(&format!(" {a}=\"{val}\""));
        }
    }
    if name == "img" || name == "source" || name == "video" {
        if let Some(src) = v.attr("src") {
            let base = src.split('?').next().unwrap_or(src).rsplit('/').next().unwrap_or("");
            s.push_str(&format!(" src=\"…/{}\"", base.chars().take(40).collect::<String>()));
        }
    }
    // A couple of classes help Claude spot patterns (card, grid, btn) without the Tailwind noise.
    if let Some(cls) = v.attr("class") {
        let kept: Vec<&str> = cls
            .split_whitespace()
            .filter(|c| c.len() <= 24 && !c.contains(':') && !c.contains('[') && !c.contains('_') && !is_generated_class(c))
            .take(3)
            .collect();
        if !kept.is_empty() {
            s.push_str(&format!(" .{}", kept.join(".")));
        }
    }
    s
}

fn walk(el: ElementRef, depth: usize, out: &mut String) {
    let name = el.value().name();
    if name == "svg" {
        out.push_str(&format!("{}svg\n", "  ".repeat(depth)));
        return;
    }
    let kids = element_children(&el);
    let text = own_text(&el);
    // Collapse plain wrapper chains: a div/span with no text, no id/role and exactly one child.
    let is_wrapper = matches!(name, "div" | "span" | "body")
        && text.is_empty()
        && kids.len() == 1
        && el.value().attr("id").is_none()
        && el.value().attr("role").is_none();
    if is_wrapper && name != "body" {
        walk(kids[0], depth, out);
        return;
    }
    // Skip empty leaves that carry nothing.
    if kids.is_empty() && text.is_empty() && matches!(name, "div" | "span" | "p" | "br" | "hr" | "i" | "b") {
        return;
    }
    out.push_str(&"  ".repeat(depth));
    out.push_str(&label(&el));
    if !text.is_empty() {
        out.push_str(&format!(": {text}"));
    }
    out.push('\n');
    // Long repeated lists (logo walls, product grids): keep the first few children only.
    let limit = 12;
    for (i, k) in kids.iter().enumerate() {
        if i == limit {
            out.push_str(&format!("{}… +{} more <{}>\n", "  ".repeat(depth + 1), kids.len() - limit, k.value().name()));
            break;
        }
        walk(*k, depth + 1, out);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn shrinks() {
        let html = r#"<html><head><style>x{}</style></head><body><div><div><section id="hero" class="py-20 md:py-32 svelte-1elxaub hero"><h1>Hello   world</h1><script>1</script><img src="https://x.com/a/b.png?w=1" alt="A"></section></div></div></body></html>"#;
        let (o, _) = super::shrink(html, 10_000);
        assert!(o.contains("section id=\"hero\" .py-20.hero"), "{o}");
        assert!(o.contains("h1: Hello world"));
        assert!(o.contains("src=\"…/b.png\""));
        assert!(!o.contains("script"));
    }
}

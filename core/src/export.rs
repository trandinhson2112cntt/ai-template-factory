//! Export: zip a project as a ready-to-run Next.js source tree, or zip a static HTML build.
use anyhow::{Context, Result};
use std::io::Write;
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;

const SKIP_DIRS: &[&str] = &["node_modules", ".next", ".studio-export", "out", ".git"];
const SKIP_FILES: &[&str] = &[".studio-template-hash", ".studio-install.log", ".studio-preview.log", "next-env.d.ts"];

fn walk(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> Result<()> {
    for e in std::fs::read_dir(dir)? {
        let e = e?;
        let name = e.file_name().to_string_lossy().to_string();
        let p = e.path();
        if e.file_type()?.is_dir() {
            if !SKIP_DIRS.contains(&name.as_str()) {
                walk(root, &p, out)?;
            }
        } else if !SKIP_FILES.contains(&name.as_str()) && !name.ends_with(".tsbuildinfo") {
            out.push(p.strip_prefix(root)?.to_path_buf());
        }
    }
    Ok(())
}

fn rel_name(p: &Path) -> String {
    p.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/")
}

/// Zip `base_dir` (minus build output and dependencies) under `prefix/`, replacing or adding
/// files from `overlay` (zip path -> local file). Returns the number of entries.
pub fn zip_tree(base_dir: &Path, prefix: &str, overlay: &[(String, PathBuf)], dest: &Path) -> Result<usize> {
    if let Some(d) = dest.parent() {
        std::fs::create_dir_all(d)?;
    }
    let mut files = Vec::new();
    walk(base_dir, base_dir, &mut files)?;
    files.sort();
    let file = std::fs::File::create(dest).with_context(|| format!("cannot create {}", dest.display()))?;
    let mut zw = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let overlaid: std::collections::HashSet<&str> = overlay.iter().map(|(n, _)| n.as_str()).collect();
    let mut n = 0;
    for rel in files {
        let name = rel_name(&rel);
        if overlaid.contains(name.as_str()) {
            continue;
        }
        zw.start_file(format!("{prefix}/{name}"), opts)?;
        zw.write_all(&std::fs::read(base_dir.join(&rel))?)?;
        n += 1;
    }
    for (name, local) in overlay {
        zw.start_file(format!("{prefix}/{name}"), opts)?;
        zw.write_all(&std::fs::read(local).with_context(|| format!("missing {}", local.display()))?)?;
        n += 1;
    }
    zw.finish()?;
    Ok(n)
}

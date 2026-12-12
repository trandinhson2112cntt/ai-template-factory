//! Which LLM provider the app uses for Analyze and AI write.
//!
//! The sidecar (sidecar/llm.mjs) does the detection and the calls. Rust only stores the user's
//! choice in `<data_dir>/settings.json` and passes it along with every AI request:
//!   "auto"          Claude Code CLI -> Cursor Agent CLI -> Anthropic API key (first one usable)
//!   "claude-code" | "cursor-agent" | "api-key"   always use that one
//! `STUDIO_LLM_PROVIDER` overrides the stored value (handy for the CLI and evals).
use anyhow::{bail, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub const PROVIDERS: &[&str] = &["auto", "claude-code", "cursor-agent", "api-key"];

fn settings_path(data_dir: &Path) -> PathBuf {
    data_dir.join("settings.json")
}

fn read_settings(data_dir: &Path) -> Value {
    std::fs::read(settings_path(data_dir))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_else(|| json!({}))
}

/// The provider to request: env override, then the saved setting, then "auto".
pub fn preference(data_dir: &Path) -> String {
    if let Ok(p) = std::env::var("STUDIO_LLM_PROVIDER") {
        if PROVIDERS.contains(&p.as_str()) {
            return p;
        }
    }
    read_settings(data_dir)["llm_provider"]
        .as_str()
        .filter(|p| PROVIDERS.contains(p))
        .unwrap_or("auto")
        .to_string()
}

pub fn set_preference(data_dir: &Path, provider: &str) -> Result<()> {
    if !PROVIDERS.contains(&provider) {
        bail!("unknown LLM provider {provider:?}; use one of {}", PROVIDERS.join(", "));
    }
    let mut s = read_settings(data_dir);
    if !s.is_object() {
        s = json!({});
    }
    s["llm_provider"] = json!(provider);
    std::fs::create_dir_all(data_dir)?;
    std::fs::write(settings_path(data_dir), serde_json::to_vec_pretty(&s)?)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stores_and_validates_the_choice() {
        let dir = std::env::temp_dir().join(format!("studio-llm-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::env::remove_var("STUDIO_LLM_PROVIDER");
        assert_eq!(preference(&dir), "auto");
        set_preference(&dir, "cursor-agent").unwrap();
        assert_eq!(preference(&dir), "cursor-agent");
        assert!(set_preference(&dir, "gpt").is_err());
        assert_eq!(preference(&dir), "cursor-agent");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

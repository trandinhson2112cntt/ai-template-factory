//! Rust core of the AI Template Studio spike.
//! Heavy, deterministic work happens here so that Claude gets a small, clean payload:
//! - `dom`: shrink raw HTML into a compact outline
//! - `tokens`: measure design tokens from computed styles
//! - `layout`: per-section layout facts (geometry, counts, colours; no source text or images)
//! - `similarity`: screenshot similarity score between the source page and the generated site
//! - `shots`: crop / resize / compress section screenshots
//! - `cache`: SQLite cache for crawls and analyses
//! - `secrets`: API key in the OS keychain
//! - `llm`: which LLM provider to use (Claude Code CLI, Cursor Agent CLI, API key)
//! - `sidecar`: JSON-lines client for the Node/Playwright sidecar
//! - `pipeline`: glue: crawl -> prepare -> analyze
pub mod cache;
pub mod color;
pub mod dom;
pub mod export;
pub mod layout;
pub mod llm;
pub mod studio;
pub mod motion;
pub mod pipeline;
pub mod secrets;
pub mod shots;
pub mod sidecar;
pub mod similarity;
pub mod tokens;

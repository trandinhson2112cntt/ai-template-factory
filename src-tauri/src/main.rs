// Tauri shell: thin commands over studio-core. All heavy lifting is in core (Rust)
// and the Node sidecar (Playwright + Claude SDK).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use studio_core::{pipeline, secrets, sidecar};
use tauri::Manager;

#[tauri::command]
fn save_api_key(key: String) -> Result<(), String> {
    secrets::set_api_key(&key).map_err(|e| e.to_string())
}

#[tauri::command]
fn has_api_key() -> bool {
    secrets::get_api_key().is_some()
}

#[tauri::command]
async fn analyze_url(app: tauri::AppHandle, url: String, dry_run: bool, effort: Option<String>) -> Result<Value, String> {
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let opt = pipeline::Options {
        data_dir,
        node: std::env::var("STUDIO_NODE").unwrap_or_else(|_| "node".into()),
        sidecar_dir: sidecar::default_dir(),
        model: std::env::var("STUDIO_MODEL").unwrap_or_else(|_| "claude-opus-5-5".into()),
        effort: effort.unwrap_or_else(|| "medium".into()),
        dry_run,
        refresh: false,
    };
    // Crawl + image work is blocking; keep it off the UI thread.
    tauri::async_runtime::spawn_blocking(move || {
        let report = pipeline::run(&url, &opt).map_err(|e| format!("{e:#}"))?;
        let analysis = match &report.analysis_path {
            Some(p) => serde_json::from_slice::<Value>(&std::fs::read(p).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?,
            None => Value::Null,
        };
        Ok(json!({ "report": report, "analysis": analysis }))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_api_key, has_api_key, analyze_url])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// Tauri shell for the MVP: projects, editor, preview, export. All logic lives in
// studio-core (Rust) and the Node sidecar; these commands are thin wrappers.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::sync::Mutex;
use studio_core::studio::{default_template_dir, Studio, StudioConfig};
use studio_core::{secrets, sidecar};
use tauri::{Manager, State};

struct AppState(Mutex<Option<Studio>>);

fn config(app: &tauri::AppHandle) -> Result<StudioConfig, String> {
    Ok(StudioConfig {
        data_dir: app.path().app_data_dir().map_err(|e| e.to_string())?,
        template_dir: default_template_dir(),
        sidecar_dir: sidecar::default_dir(),
        node: std::env::var("STUDIO_NODE").unwrap_or_else(|_| "node".into()),
        model: std::env::var("STUDIO_MODEL").unwrap_or_else(|_| "claude-opus-5-5".into()),
        effort: "medium".into(),
        preview_port: 4377,
    })
}

/// Run `f` with the Studio on a blocking thread (crawl, npm, next build can take a while).
async fn with_studio<T: Send + 'static>(
    app: tauri::AppHandle,
    f: impl FnOnce(&mut Studio) -> anyhow::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state: State<AppState> = app.state();
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        if guard.is_none() {
            *guard = Some(Studio::new(config(&app)?).map_err(|e| format!("{e:#}"))?);
        }
        f(guard.as_mut().unwrap()).map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn save_api_key(key: String) -> Result<(), String> {
    secrets::set_api_key(&key).map_err(|e| e.to_string())
}

#[tauri::command]
fn has_api_key() -> bool {
    secrets::get_api_key().is_some()
}

/// { preference, providers: [{ id, label, installed, signedIn, available, detail }], active }
#[tauri::command]
async fn llm_status(app: tauri::AppHandle, refresh: Option<bool>) -> Result<Value, String> {
    with_studio(app, move |s| s.llm_status(refresh.unwrap_or(false))).await
}

#[tauri::command]
async fn set_llm_provider(app: tauri::AppHandle, provider: String) -> Result<Value, String> {
    with_studio(app, move |s| s.set_llm_provider(&provider)).await
}

#[tauri::command]
async fn init_runtime(app: tauri::AppHandle) -> Result<Value, String> {
    with_studio(app, |s| s.ensure_runtime()).await
}

#[tauri::command]
async fn list_projects(app: tauri::AppHandle) -> Result<Value, String> {
    with_studio(app, |s| Ok(serde_json::to_value(s.list_projects()?)?)).await
}

#[tauri::command]
async fn create_from_url(app: tauri::AppHandle, url: String, name: String) -> Result<Value, String> {
    with_studio(app, move |s| {
        let (meta, report) = s.create_from_url(&url, &name)?;
        Ok(json!({ "project": meta, "report": report }))
    })
    .await
}

#[tauri::command]
async fn create_from_ir(app: tauri::AppHandle, ir: Option<Value>, sample: Option<bool>, name: String) -> Result<Value, String> {
    with_studio(app, move |s| {
        let ir = match (ir, sample.unwrap_or(false)) {
            (Some(ir), _) => ir,
            (None, true) => serde_json::from_slice(&std::fs::read(s.cfg.template_dir.join("fixtures/shop.ui-ir.json"))?)?,
            _ => anyhow::bail!("no IR given"),
        };
        Ok(json!({ "project": s.create_from_ir(&ir, &name, None)? }))
    })
    .await
}

#[tauri::command]
async fn open_project(app: tauri::AppHandle, id: String) -> Result<Value, String> {
    with_studio(app, move |s| s.open(&id, true)).await
}

#[tauri::command]
async fn set_plugins(app: tauri::AppHandle, id: String, plugins: Vec<String>, store_api_url: Option<String>) -> Result<Value, String> {
    with_studio(app, move |s| s.set_plugins(&id, &plugins, store_api_url, true)).await
}

#[tauri::command]
async fn save_site(app: tauri::AppHandle, id: String, site: Value) -> Result<(), String> {
    with_studio(app, move |s| s.save_site(&id, &site)).await
}

#[tauri::command]
async fn save_tokens(app: tauri::AppHandle, id: String, tokens: Value) -> Result<(), String> {
    with_studio(app, move |s| s.save_tokens(&id, &tokens)).await
}

#[tauri::command]
async fn rewrite_copy(app: tauri::AppHandle, id: String, brief: String, language: Option<String>) -> Result<Value, String> {
    with_studio(app, move |s| s.rewrite_copy(&id, &brief, language.as_deref())).await
}

#[tauri::command]
async fn fill_media(app: tauri::AppHandle, id: String, mode: String, topic: Option<String>) -> Result<Value, String> {
    with_studio(app, move |s| s.fill_media(&id, &mode, topic.as_deref())).await
}

#[tauri::command]
async fn pick_media(app: tauri::AppHandle, query: String, seed: u32, aspect: Option<String>) -> Result<Value, String> {
    with_studio(app, move |s| s.pick_media(&query, seed, aspect.as_deref())).await
}

#[tauri::command]
async fn export_project(app: tauri::AppHandle, id: String, kind: String) -> Result<String, String> {
    let dest = app.path().download_dir().ok().filter(|d| d.is_dir());
    with_studio(app, move |s| {
        let p = if kind == "static" { s.export_static(&id, dest.as_deref())? } else { s.export_source(&id, dest.as_deref())? };
        Ok(p.to_string_lossy().to_string())
    })
    .await
}

fn main() {
    tauri::Builder::default()
        .manage(AppState(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            save_api_key, has_api_key, llm_status, set_llm_provider, init_runtime, list_projects, create_from_url, create_from_ir, fill_media, pick_media,
            open_project, set_plugins, save_site, save_tokens, rewrite_copy, export_project
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

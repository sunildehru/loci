use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use mnemoteca_core::{indexer, Card, CardDetail, Hit, Shelf, Stats, Store};
use serde::Serialize;
use tauri::{Emitter, Manager, State};

pub struct AppState {
    store: Arc<Mutex<Store>>,
    indexing: Arc<AtomicBool>,
    cancel: Arc<AtomicBool>,
}

#[derive(Serialize)]
struct LibraryState {
    shelves: Vec<Shelf>,
    stats: Stats,
    recent: Vec<Card>,
}

#[derive(Serialize)]
struct IndexOutcome {
    shelf_id: i64,
    indexed: usize,
    updated: usize,
    skipped: usize,
    removed: usize,
    by_kind: std::collections::HashMap<String, usize>,
    errors: Vec<String>,
    duration_ms: u128,
    cancelled: bool,
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[tauri::command]
fn library_state(state: State<'_, AppState>) -> Result<LibraryState, String> {
    let store = state.store.lock().map_err(err)?;
    Ok(LibraryState {
        shelves: store.shelves().map_err(err)?,
        stats: store.stats().map_err(err)?,
        recent: store.recent(12).map_err(err)?,
    })
}

#[tauri::command]
fn add_shelf(state: State<'_, AppState>, name: String, path: String) -> Result<Vec<Shelf>, String> {
    let store = state.store.lock().map_err(err)?;
    store.add_shelf(&name, &path).map_err(err)?;
    store.shelves().map_err(err)
}

#[tauri::command]
fn remove_shelf(state: State<'_, AppState>, id: i64) -> Result<Vec<Shelf>, String> {
    let store = state.store.lock().map_err(err)?;
    store.remove_shelf(id).map_err(err)?;
    store.shelves().map_err(err)
}

#[tauri::command]
async fn index_shelf(app: tauri::AppHandle, id: i64) -> Result<IndexOutcome, String> {
    let (store, indexing, cancel) = {
        let state = app.state::<AppState>();
        if state.indexing.swap(true, Ordering::SeqCst) {
            return Err("An index run is already in progress".into());
        }
        state.cancel.store(false, Ordering::SeqCst);
        (
            Arc::clone(&state.store),
            Arc::clone(&state.indexing),
            Arc::clone(&state.cancel),
        )
    };

    let emitter = app.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        let store = store.lock().map_err(err)?;
        let shelf = store
            .shelf(id)
            .map_err(err)?
            .ok_or_else(|| "Shelf not found".to_string())?;
        let report = indexer::index_shelf(&store, &shelf, &cancel, |p| {
            let _ = emitter.emit("index://progress", p);
        })
        .map_err(err)?;
        Ok::<IndexOutcome, String>(IndexOutcome {
            shelf_id: report.shelf_id,
            indexed: report.indexed,
            updated: report.updated,
            skipped: report.skipped,
            removed: report.removed,
            by_kind: report.by_kind,
            errors: report.errors,
            duration_ms: report.duration_ms,
            cancelled: report.cancelled,
        })
    })
    .await
    .map_err(err)?;

    indexing.store(false, Ordering::SeqCst);
    outcome
}

#[tauri::command]
fn cancel_index(state: State<'_, AppState>) -> bool {
    state.cancel.store(true, Ordering::SeqCst);
    true
}

#[tauri::command]
fn search(
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<Hit>, String> {
    let store = state.store.lock().map_err(err)?;
    store.search(&query, limit.unwrap_or(40)).map_err(err)
}

#[tauri::command]
fn get_card(state: State<'_, AppState>, id: i64) -> Result<Option<CardDetail>, String> {
    let store = state.store.lock().map_err(err)?;
    store.card(id).map_err(err)
}

#[tauri::command]
fn recent_cards(state: State<'_, AppState>, limit: Option<usize>) -> Result<Vec<Card>, String> {
    let store = state.store.lock().map_err(err)?;
    store.recent(limit.unwrap_or(40)).map_err(err)
}

#[tauri::command]
fn stats(state: State<'_, AppState>) -> Result<Stats, String> {
    let store = state.store.lock().map_err(err)?;
    store.stats().map_err(err)
}

#[tauri::command]
fn open_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            std::fs::create_dir_all(&dir).ok();
            let db = dir.join("library.db");
            let store = Store::open(&db).unwrap_or_else(|e| {
                eprintln!("[mnemoteca] could not open {}: {e}", db.display());
                Store::in_memory().expect("in-memory store must open")
            });
            app.manage(AppState {
                store: Arc::new(Mutex::new(store)),
                indexing: Arc::new(AtomicBool::new(false)),
                cancel: Arc::new(AtomicBool::new(false)),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library_state,
            add_shelf,
            remove_shelf,
            index_shelf,
            cancel_index,
            search,
            get_card,
            stats,
            recent_cards,
            open_path,
            reveal_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mnemoteca");
}

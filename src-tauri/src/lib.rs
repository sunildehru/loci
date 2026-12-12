use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};

use mnemoteca_core::{
    indexer, models, Card, CardDetail, Library, Ocr, SearchResult, Shelf, Stats, Store,
    TextEmbedder, Vectors, Visual,
};

mod curation;
mod desktop;
mod explore;
mod privacy;
mod settings;
mod watch;
use serde::Serialize;
use tauri::{Emitter, Manager, State};

pub struct AppState {
    library: Arc<Library>,
    indexing: Arc<AtomicBool>,
    cancel: Arc<AtomicBool>,
    watcher: watch::Watcher,
    downloading: Arc<AtomicBool>,
    models_dir: PathBuf,
    ocr: RwLock<Arc<Ocr>>,
    visual: RwLock<Option<Arc<Visual>>>,
    visual_loaded: AtomicBool,
    text: RwLock<Option<Arc<TextEmbedder>>>,
    text_loaded: AtomicBool,
    logs_dir: PathBuf,
    // Flushes buffered log lines on shutdown; must outlive the app.
    _log_guard: Option<tracing_appender::non_blocking::WorkerGuard>,
}

#[derive(Serialize)]
struct LibraryState {
    shelves: Vec<Shelf>,
    stats: Stats,
    recent: Vec<Card>,
}

#[derive(Serialize, Clone)]
pub(crate) struct IndexOutcome {
    shelf_id: i64,
    indexed: usize,
    updated: usize,
    skipped: usize,
    removed: usize,
    moved: usize,
    by_kind: std::collections::HashMap<String, usize>,
    embedded: usize,
    errors: Vec<String>,
    duration_ms: u128,
    cancelled: bool,
}

#[derive(Serialize)]
struct ModelStatus {
    paddle: bool,
    visual: bool,
    ocr_engine: Option<String>,
    engines: Vec<String>,
    paddle_bytes: u64,
    visual_bytes: u64,
    embedded_images: i64,
    text: bool,
    text_bytes: u64,
    text_vectors: i64,
    chunks: i64,
}

pub(crate) fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// Every database/inference operation runs off the webview thread, including
// reads waiting for an indexing transaction to release the database mutex.
pub(crate) async fn blocking<T, F>(app: tauri::AppHandle, job: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(&AppState) -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(move || job(&app.state::<AppState>()))
        .await
        .map_err(err)?
}

// Reset busy flags on all return paths, including unwinding worker panics.
pub(crate) struct BusyGuard(Arc<AtomicBool>);
impl BusyGuard {
    pub(crate) fn acquire(flag: &Arc<AtomicBool>, message: &str) -> Result<Self, String> {
        flag.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map_err(|_| message.to_string())?;
        Ok(Self(Arc::clone(flag)))
    }
}
impl Drop for BusyGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Load a model once, lazily. Searches take the read lock on the fast path;
/// only the first caller (or a reload) takes the write lock.
fn lazy<T>(
    slot: &RwLock<Option<Arc<T>>>,
    loaded: &AtomicBool,
    load: impl FnOnce() -> Option<T>,
) -> Option<Arc<T>> {
    if loaded.load(Ordering::SeqCst) {
        return slot.read().ok()?.clone();
    }
    let mut guard = slot.write().ok()?;
    if !loaded.load(Ordering::SeqCst) {
        *guard = load().map(Arc::new);
        loaded.store(true, Ordering::SeqCst);
    }
    guard.clone()
}

pub(crate) fn ensure_visual(state: &AppState) -> Option<Arc<Visual>> {
    lazy(&state.visual, &state.visual_loaded, || {
        Visual::load(&state.models_dir)
    })
}

pub(crate) fn ensure_text(state: &AppState) -> Option<Arc<TextEmbedder>> {
    lazy(&state.text, &state.text_loaded, || {
        TextEmbedder::load(&state.models_dir)
    })
}

fn stats_for(state: &AppState, store: &Store) -> Result<Stats, String> {
    let mut stats = store.stats().map_err(err)?;
    let ocr = state.ocr.read().map_err(err)?.clone();
    stats.ocr_engine = ocr.active_engine().map(|e| e.as_str().to_string());
    stats.ocr = stats.ocr_engine.is_some();
    Ok(stats)
}

#[tauri::command]
async fn library_state(app: tauri::AppHandle) -> Result<LibraryState, String> {
    blocking(app, |state| {
        let store = state.library.read();
        Ok(LibraryState {
            shelves: store.shelves().map_err(err)?,
            stats: stats_for(state, &store)?,
            recent: store.recent(12).map_err(err)?,
        })
    })
    .await
}

#[tauri::command]
async fn add_shelf(
    app: tauri::AppHandle,
    name: String,
    path: String,
) -> Result<Vec<Shelf>, String> {
    let scope = app.asset_protocol_scope();
    blocking(app, move |state| {
        let store = state.library.write();
        store.add_shelf(&name, &path).map_err(err)?;
        scope.allow_directory(&path, true).map_err(err)?;
        let shelves = store.shelves().map_err(err)?;
        drop(store);
        watch::sync(state);
        Ok(shelves)
    })
    .await
}

#[tauri::command]
async fn remove_shelf(app: tauri::AppHandle, id: i64) -> Result<Vec<Shelf>, String> {
    blocking(app, move |state| {
        let store = state.library.write();
        store.remove_shelf(id).map_err(err)?;
        let shelves = store.shelves().map_err(err)?;
        drop(store);
        watch::sync(state);
        Ok(shelves)
    })
    .await
}

#[tauri::command]
async fn index_shelf(app: tauri::AppHandle, id: i64) -> Result<IndexOutcome, String> {
    let emitter = app.clone();
    // Reserve the run before scheduling so concurrent IPC calls cannot queue it.
    let busy = BusyGuard::acquire(
        &app.state::<AppState>().indexing,
        "An index run is already in progress",
    )?;
    app.state::<AppState>()
        .cancel
        .store(false, Ordering::SeqCst);
    blocking(app, move |state| {
        let _busy = busy;
        run_index(state, id, &emitter)
    })
    .await
}

/// One index run on the calling (blocking) thread. The caller holds the
/// `indexing` busy flag. Shared by the command and the file watcher.
pub(crate) fn run_index(
    state: &AppState,
    id: i64,
    emitter: &tauri::AppHandle,
) -> Result<IndexOutcome, String> {
    let ocr = state.ocr.read().map_err(err)?.clone();
    let visual = ensure_visual(state);
    let text = ensure_text(state);
    let store = state.library.write();
    let shelf = store
        .shelf(id)
        .map_err(err)?
        .ok_or_else(|| "Shelf not found".to_string())?;
    let threads = settings::load(state).index_threads;
    let mut pipeline = indexer::Pipeline::new(&ocr);
    if threads > 0 {
        pipeline = pipeline.with_threads(threads);
    }
    if let Some(visual) = visual.as_deref() {
        pipeline = pipeline.with_visual(visual);
    }
    if let Some(text) = text.as_deref() {
        pipeline = pipeline.with_text(text);
    }
    let report = indexer::index_shelf(&store, &shelf, &state.cancel, pipeline, |p| {
        let _ = emitter.emit("index://progress", p);
    })
    .map_err(err)?;
    Ok(IndexOutcome {
        shelf_id: report.shelf_id,
        indexed: report.indexed,
        updated: report.updated,
        skipped: report.skipped,
        removed: report.removed,
        moved: report.moved,
        by_kind: report.by_kind,
        embedded: report.embedded,
        errors: report.errors,
        duration_ms: report.duration_ms,
        cancelled: report.cancelled,
    })
}

#[tauri::command]
fn cancel_index(state: State<'_, AppState>) -> bool {
    state.cancel.store(true, Ordering::SeqCst);
    true
}

/// Search with the query language; every loaded model adds its channel.
#[tauri::command]
async fn search(
    app: tauri::AppHandle,
    query: String,
    limit: Option<usize>,
    shelf_id: Option<i64>,
    kind: Option<String>,
) -> Result<SearchResult, String> {
    blocking(app, move |state| {
        let started = std::time::Instant::now();
        let parsed = mnemoteca_core::query::Query::parse(&query);
        let semantic = parsed.semantic_text();
        let (image_vec, text_vec) = if semantic.is_empty() {
            (None, None)
        } else {
            (
                ensure_visual(state).and_then(|v| v.embed_text(&semantic)),
                ensure_text(state).and_then(|t| t.embed_query(&semantic)),
            )
        };
        let store = state.library.read();
        let result = store
            .search_full(
                &query,
                Vectors {
                    image: image_vec.as_deref(),
                    text: text_vec.as_deref(),
                },
                limit.unwrap_or(40),
                shelf_id,
                kind.as_deref(),
            )
            .map_err(err)?;
        // Timing and counts only; the query text is never logged.
        tracing::debug!(
            hits = result.hits.len(),
            relaxed = result.relaxed,
            ms = started.elapsed().as_millis() as u64,
            "search"
        );
        Ok(result)
    })
    .await
}

#[tauri::command]
async fn get_card(app: tauri::AppHandle, id: i64) -> Result<Option<CardDetail>, String> {
    blocking(app, move |state| state.library.read().card(id).map_err(err)).await
}

#[tauri::command]
async fn recent_cards(
    app: tauri::AppHandle,
    limit: Option<usize>,
    shelf_id: Option<i64>,
) -> Result<Vec<Card>, String> {
    blocking(app, move |state| {
        let store = state.library.read();
        match shelf_id {
            Some(id) => store.recent_for_shelf(limit.unwrap_or(40), id).map_err(err),
            None => store.recent(limit.unwrap_or(40)).map_err(err),
        }
    })
    .await
}

#[tauri::command]
async fn stats(app: tauri::AppHandle) -> Result<Stats, String> {
    blocking(app, |state| {
        let store = state.library.read();
        stats_for(state, &store)
    })
    .await
}

#[tauri::command]
async fn model_status(app: tauri::AppHandle) -> Result<ModelStatus, String> {
    blocking(app, |state| {
        // Never hold the OCR lock while acquiring the database lock: library
        // state takes these in the opposite order.
        let ocr = state.ocr.read().map_err(err)?.clone();
        let ocr_engine = ocr.active_engine().map(|e| e.as_str().to_string());
        let engines = ocr
            .engines()
            .iter()
            .map(|e| e.as_str().to_string())
            .collect();
        let (embedded_images, (text_vectors, chunks)) = {
            let store = state.library.read();
            (
                store.visual_count().map_err(err)?,
                store.text_vector_counts().map_err(err)?,
            )
        };
        Ok(ModelStatus {
            paddle: ocr.engines().iter().any(|e| e.as_str() == "paddleocr"),
            visual: ensure_visual(state).is_some(),
            ocr_engine,
            engines,
            paddle_bytes: models::total_bytes(models::PADDLE),
            visual_bytes: models::total_bytes(models::VISUAL),
            embedded_images,
            text: ensure_text(state).is_some(),
            text_bytes: models::total_bytes(models::TEXT),
            text_vectors,
            chunks,
        })
    })
    .await
}

/// Download/verify and reload on a worker. Serialize downloads because bundle
/// files use fixed .part names; two requests must not overwrite each other.
#[tauri::command]
async fn download_models(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    let files = match kind.as_str() {
        "ocr" => models::PADDLE,
        "visual" => models::VISUAL,
        "text" => models::TEXT,
        other => return Err(format!("unknown model bundle: {other}")),
    };
    let busy = BusyGuard::acquire(
        &app.state::<AppState>().downloading,
        "A model download is already in progress",
    )?;
    let emitter = app.clone();
    blocking(app, move |state| {
        let _busy = busy;
        models::ensure(&state.models_dir, files, |p| {
            let _ = emitter.emit("models://progress", p);
        })
        .map_err(err)?;
        if kind == "ocr" {
            let ocr = Arc::new(Ocr::new(&state.models_dir));
            if !ocr.engines().iter().any(|e| e.as_str() == "paddleocr") {
                return Err("OCR models downloaded but the ONNX recognizer could not load".into());
            }
            *state.ocr.write().map_err(err)? = ocr;
        } else if kind == "text" {
            let text = TextEmbedder::load(&state.models_dir)
                .map(Arc::new)
                .ok_or_else(|| {
                    "Text model downloaded but the ONNX encoder could not load".to_string()
                })?;
            *state.text.write().map_err(err)? = Some(text);
            state.text_loaded.store(true, Ordering::SeqCst);
        } else {
            let visual = Visual::load(&state.models_dir)
                .map(Arc::new)
                .ok_or_else(|| {
                    "Visual models downloaded but the ONNX encoder could not load".to_string()
                })?;
            let mut slot = state.visual.write().map_err(err)?;
            *slot = Some(visual);
            state.visual_loaded.store(true, Ordering::SeqCst);
        }
        Ok(())
    })
    .await
}

/// Embed older photos with short database lock scopes and cancellation support.
#[tauri::command]
async fn visual_index(
    app: tauri::AppHandle,
    limit: Option<usize>,
    shelf_id: Option<i64>,
) -> Result<usize, String> {
    let busy = BusyGuard::acquire(
        &app.state::<AppState>().indexing,
        "An index run is already in progress",
    )?;
    app.state::<AppState>()
        .cancel
        .store(false, Ordering::SeqCst);
    let emitter = app.clone();
    blocking(app, move |state| {
        let _busy = busy;
        let visual = ensure_visual(state)
            .ok_or_else(|| "visual models are not downloaded or could not load".to_string())?;
        let cards = state
            .library
            .read()
            .cards_missing_visual_scoped(limit.unwrap_or(5000), shelf_id)
            .map_err(err)?;
        let total = cards.len();
        let mut done = 0usize;
        let mut processed = 0usize;
        for (i, card) in cards.iter().enumerate() {
            if state.cancel.load(Ordering::SeqCst) {
                break;
            }
            if let Some(vec) = visual.embed_image(std::path::Path::new(&card.path)) {
                state
                    .library
                    .write()
                    .put_visual(card.id, &vec)
                    .map_err(err)?;
                done += 1;
            }
            processed = i + 1;
            if i % 8 == 0 {
                let _ = emitter.emit(
                    "visual://progress",
                    serde_json::json!({ "done": processed, "total": total }),
                );
            }
        }
        let _ = emitter.emit(
            "visual://progress",
            serde_json::json!({ "done": processed, "total": total }),
        );
        Ok(done)
    })
    .await
}

/// Embed passages that predate the text model, in batches, cancellable.
#[tauri::command]
async fn text_index(
    app: tauri::AppHandle,
    limit: Option<usize>,
    shelf_id: Option<i64>,
) -> Result<usize, String> {
    let busy = BusyGuard::acquire(
        &app.state::<AppState>().indexing,
        "An index run is already in progress",
    )?;
    app.state::<AppState>()
        .cancel
        .store(false, Ordering::SeqCst);
    let emitter = app.clone();
    blocking(app, move |state| {
        let _busy = busy;
        let model = ensure_text(state)
            .ok_or_else(|| "the text model is not downloaded or could not load".to_string())?;
        let chunks = state
            .library
            .read()
            .chunks_missing_vectors(limit.unwrap_or(50_000), shelf_id)
            .map_err(err)?;
        let total = chunks.len();
        let mut done = 0usize;
        for batch in chunks.chunks(32) {
            if state.cancel.load(Ordering::SeqCst) {
                break;
            }
            let texts: Vec<String> = batch.iter().map(|(_, b)| b.clone()).collect();
            if let Some(vectors) = model.embed_batch(&texts) {
                let store = state.library.write();
                for ((id, _), v) in batch.iter().zip(&vectors) {
                    // A passage replaced mid-run simply has no row to attach to.
                    let _ = store.put_chunk_vector(*id, v);
                }
            }
            done += batch.len();
            let _ = emitter.emit(
                "text://progress",
                serde_json::json!({ "done": done, "total": total }),
            );
        }
        Ok(done)
    })
    .await
}

/// Open a card's file with the system default app. The webview sends a card
/// id; the path is resolved and confined to the card's shelf here.
#[tauri::command]
async fn open_card(app: tauri::AppHandle, id: i64) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let opener = app.clone();
    let path = blocking(app, move |state| {
        state.library.read().card_path_in_shelf(id).map_err(err)
    })
    .await?;
    opener
        .opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(err)
}

#[tauri::command]
async fn reveal_card(app: tauri::AppHandle, id: i64) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let opener = app.clone();
    let path = blocking(app, move |state| {
        state.library.read().card_path_in_shelf(id).map_err(err)
    })
    .await?;
    opener.opener().reveal_item_in_dir(path).map_err(err)
}

/// Local, rotating log files in `<app data>/logs` (7 days kept). Nothing is
/// sent anywhere. `MNEMOTECA_LOG` overrides the filter (e.g. `debug`).
fn init_logging(dir: &std::path::Path) -> Option<tracing_appender::non_blocking::WorkerGuard> {
    use tracing_subscriber::{fmt, prelude::*, EnvFilter};
    let appender = tracing_appender::rolling::Builder::new()
        .rotation(tracing_appender::rolling::Rotation::DAILY)
        .filename_prefix("mnemoteca")
        .filename_suffix("log")
        .max_log_files(7)
        .build(dir)
        .ok()?;
    let (writer, guard) = tracing_appender::non_blocking(appender);
    let filter = EnvFilter::try_from_env("MNEMOTECA_LOG")
        .unwrap_or_else(|_| EnvFilter::new("info,ort=warn"));
    tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer().with_writer(writer).with_ansi(false))
        .try_init()
        .ok()?;
    log_panics();
    Some(guard)
}

/// Write every panic to the local log before the default hook runs: the
/// ones a reader hits inside the indexer's per-file guard (which otherwise
/// leave only "a reader crashed") and any that would end the app. Stays on
/// this machine like the rest of the log.
fn log_panics() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let location = info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_default();
        let thread = std::thread::current();
        tracing::error!(
            thread = thread.name().unwrap_or("unnamed"),
            %location,
            message = redact_panic(panic_text(info.payload())),
            "panic"
        );
        default(info);
    }));
}

/// A panic message fit for the log: quoted spans (`…`, "…", and one-character
/// '…' quotes, as std's slicing panics print them) are blanked, since they
/// may hold a search or a file's text, and the rest is capped at 240 chars.
fn redact_panic(message: &str) -> String {
    let chars: Vec<char> = message.chars().collect();
    let mut out = String::with_capacity(message.len().min(256));
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        let close = match c {
            '`' | '"' => chars[i + 1..]
                .iter()
                .position(|&x| x == c)
                .map(|n| i + 1 + n),
            // A char literal like 'é', not an apostrophe in "can't".
            '\'' if chars.get(i + 2) == Some(&'\'') => Some(i + 2),
            _ => None,
        };
        match close {
            Some(end) => {
                out.push(c);
                out.push('…');
                out.push(c);
                i = end + 1;
            }
            None => {
                out.push(c);
                i += 1;
            }
        }
    }
    if out.chars().count() > 240 {
        out = out.chars().take(240).collect::<String>() + "…";
    }
    out
}

/// A panic payload as text: panics carry a &str or a String, anything else is opaque.
fn panic_text(payload: &(dyn std::any::Any + Send)) -> &str {
    payload
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
        .unwrap_or("non-text panic payload")
}

#[cfg(test)]
mod panic_tests {
    use super::panic_text;

    #[test]
    fn panic_payloads_read_as_text() {
        let s: Box<dyn std::any::Any + Send> = Box::new("index out of bounds");
        assert_eq!(panic_text(s.as_ref()), "index out of bounds");
        let owned: Box<dyn std::any::Any + Send> = Box::new(String::from("bad page 3"));
        assert_eq!(panic_text(owned.as_ref()), "bad page 3");
        let other: Box<dyn std::any::Any + Send> = Box::new(42u8);
        assert_eq!(panic_text(other.as_ref()), "non-text panic payload");
        // What catch_unwind hands back from a real panic.
        let caught = std::panic::catch_unwind(|| panic!("reader {} failed", 7)).unwrap_err();
        assert_eq!(panic_text(caught.as_ref()), "reader 7 failed");
    }

    /// Panic messages can quote the text being processed, which may be a
    /// search or a file's contents; the log keeps the shape, not the text.
    #[test]
    fn logged_panics_do_not_carry_quoted_text() {
        let secret = String::from("canción de la renta 950 EUR");
        // std (1.100) quotes only the character it cut through.
        let caught = std::panic::catch_unwind(|| secret[..6].len()).unwrap_err();
        let raw = panic_text(caught.as_ref()).to_string();
        assert!(raw.contains("'ó'"), "{raw}");
        let logged = super::redact_panic(&raw);
        assert!(
            !logged.contains('ó') && logged.contains("is not a char boundary"),
            "{logged}"
        );
        // Parsers commonly panic with the data they choked on, Debug-quoted.
        let caught =
            std::panic::catch_unwind(|| panic!("unexpected token in {secret:?}")).unwrap_err();
        let logged = super::redact_panic(panic_text(caught.as_ref()));
        assert_eq!(logged, "unexpected token in \"…\"");
        let caught = std::panic::catch_unwind(|| panic!("bad field `{secret}` at 3")).unwrap_err();
        assert_eq!(
            super::redact_panic(panic_text(caught.as_ref())),
            "bad field `…` at 3"
        );
        // Apostrophes are prose, not quotes.
        assert_eq!(
            super::redact_panic("can't read page 2"),
            "can't read page 2"
        );
        assert!(super::redact_panic(&"x".repeat(1000)).chars().count() <= 241);
    }
}

#[derive(Serialize)]
struct Diagnostics {
    version: &'static str,
    os: &'static str,
    arch: &'static str,
    schema: i64,
    shelves: i64,
    cards: i64,
    chunks: i64,
    embedded_images: i64,
    ocr_engines: Vec<String>,
    visual_model: bool,
    index_threads: usize,
    logs_dir: String,
}

/// A redacted system report for bug reports: versions, capabilities and
/// counts only. No paths inside shelves, no queries, no file names.
#[tauri::command]
async fn diagnostics(app: tauri::AppHandle) -> Result<Diagnostics, String> {
    blocking(app, |state| {
        let ocr = state.ocr.read().map_err(err)?.clone();
        let store = state.library.read();
        let stats = store.stats().map_err(err)?;
        Ok(Diagnostics {
            version: env!("CARGO_PKG_VERSION"),
            os: std::env::consts::OS,
            arch: std::env::consts::ARCH,
            schema: store.schema_version().map_err(err)?,
            shelves: stats.shelves,
            cards: stats.cards,
            chunks: stats.chunks,
            embedded_images: stats.visual,
            ocr_engines: ocr
                .engines()
                .iter()
                .map(|e| e.as_str().to_string())
                .collect(),
            visual_model: state.visual_loaded.load(Ordering::SeqCst)
                && state.visual.read().map(|v| v.is_some()).unwrap_or(false),
            index_threads: indexer::default_threads(),
            logs_dir: state.logs_dir.display().to_string(),
        })
    })
    .await
}

#[tauri::command]
fn open_logs(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(state.logs_dir.to_string_lossy(), None::<&str>)
        .map_err(err)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let models_dir = dir.join("models");
            let logs_dir = dir.join("logs");
            std::fs::create_dir_all(&logs_dir)?;
            let log_guard = init_logging(&logs_dir);
            tracing::info!(version = env!("CARGO_PKG_VERSION"), "Mnemoteca starting");
            // Surface persistence failures instead of silently losing a library
            // in an in-memory fallback that looks like a successful startup.
            privacy::apply_staged_restore(&dir.join("library.db"))?;
            let library = Library::open(&dir.join("library.db"), 3)?;
            for shelf in library.read().shelves()? {
                app.asset_protocol_scope()
                    .allow_directory(&shelf.path, true)?;
            }
            app.manage(AppState {
                watcher: watch::Watcher::new(app.handle().clone()),
                library: Arc::new(library),
                indexing: Arc::new(AtomicBool::new(false)),
                cancel: Arc::new(AtomicBool::new(false)),
                downloading: Arc::new(AtomicBool::new(false)),
                ocr: RwLock::new(Arc::new(Ocr::new(&models_dir))),
                visual: RwLock::new(None),
                visual_loaded: AtomicBool::new(false),
                text: RwLock::new(None),
                text_loaded: AtomicBool::new(false),
                models_dir,
                logs_dir,
                _log_guard: log_guard,
            });
            {
                let state = app.state::<AppState>();
                let langs = settings::load(&state).tesseract_languages;
                if langs != "eng" {
                    let ocr = Ocr::new(&state.models_dir).with_tesseract_languages(&langs);
                    if let Ok(mut slot) = state.ocr.write() {
                        *slot = Arc::new(ocr);
                    }
                }
                watch::sync(&state);
            }
            desktop::setup(app)?;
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
            model_status,
            download_models,
            visual_index,
            open_card,
            reveal_card,
            diagnostics,
            open_logs,
            text_index,
            curation::card_extras,
            curation::set_tags,
            curation::set_note,
            curation::all_tags,
            curation::collections,
            curation::create_collection,
            curation::rename_collection,
            curation::delete_collection,
            curation::add_to_collection,
            curation::remove_from_collection,
            curation::collection_cards,
            curation::shelf_rules,
            curation::set_shelf_rules,
            settings::get_settings,
            settings::set_setting,
            settings::get_ui_state,
            settings::set_ui_state,
            desktop::set_tray_labels,
            privacy::forget_card,
            privacy::export_library,
            privacy::stage_restore,
            explore::ask,
            explore::related,
            explore::duplicates,
            explore::timeline,
            explore::activity_days,
            explore::month_cards,
            explore::places,
            explore::on_this_day,
            watch::watched_shelves
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mnemoteca");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn busy_guard_releases_after_error_and_rejects_overlap() {
        let flag = Arc::new(AtomicBool::new(false));
        {
            let _guard = BusyGuard::acquire(&flag, "busy").unwrap();
            assert!(BusyGuard::acquire(&flag, "busy").is_err());
        }
        assert!(BusyGuard::acquire(&flag, "busy").is_ok());
        assert!(!flag.load(Ordering::SeqCst));
    }
}

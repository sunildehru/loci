//! Live file watching. Each shelf whose rules ask for it gets a debounced
//! OS watcher; bursts of changes are coalesced per shelf and turned into an
//! ordinary incremental index run (unchanged files are skipped by their
//! fingerprints), so a save costs a walk plus the changed files only.
//!
//! Runs never overlap a manual one: if the indexer is busy the shelf stays
//! pending and is retried.

use crate::{err, run_index, AppState, BusyGuard};
use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{new_debouncer, DebounceEventResult, Debouncer, RecommendedCache};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager};

type Handle = Debouncer<RecommendedWatcher, RecommendedCache>;

pub struct Watcher {
    active: Mutex<HashMap<i64, (PathBuf, Handle)>>,
    dirty: Sender<i64>,
}

impl Watcher {
    pub fn new(app: tauri::AppHandle) -> Self {
        let (tx, rx) = channel::<i64>();
        std::thread::Builder::new()
            .name("mnemoteca-watch".into())
            .spawn(move || {
                let mut pending: HashSet<i64> = HashSet::new();
                loop {
                    match rx.recv_timeout(Duration::from_secs(3)) {
                        Ok(id) => {
                            pending.insert(id);
                            // Let a burst settle before scanning.
                            continue;
                        }
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                    pending.retain(|id| !refresh(&app, *id));
                }
            })
            .expect("start the file watcher thread");
        Self {
            active: Mutex::new(HashMap::new()),
            dirty: tx,
        }
    }
}

/// Re-index one shelf if the indexer is free. Returns true when handled
/// (ran or no longer exists) and false to retry later.
fn refresh(app: &tauri::AppHandle, id: i64) -> bool {
    let state = app.state::<AppState>();
    let Ok(_busy) = BusyGuard::acquire(&state.indexing, "busy") else {
        return false;
    };
    state
        .cancel
        .store(false, std::sync::atomic::Ordering::SeqCst);
    let _ = app.emit("watch://started", id);
    match run_index(&state, id, app) {
        Ok(outcome) => {
            tracing::info!(
                shelf = id,
                indexed = outcome.indexed,
                updated = outcome.updated,
                removed = outcome.removed,
                "watched shelf refreshed"
            );
            let _ = app.emit("watch://finished", outcome);
        }
        Err(error) => tracing::warn!(shelf = id, %error, "watched refresh failed"),
    }
    true
}

/// Start/stop watchers so they match each shelf's `watch` rule. Call after
/// startup and whenever shelves or their rules change.
pub fn sync(state: &AppState) {
    let wanted: Vec<(i64, PathBuf)> = {
        let store = state.library.read();
        match store.shelves() {
            Ok(shelves) => shelves
                .into_iter()
                .filter(|s| store.shelf_rules(s.id).map(|r| r.watch).unwrap_or(false))
                .map(|s| (s.id, PathBuf::from(s.path)))
                .collect(),
            Err(error) => {
                tracing::warn!(%error, "could not list shelves for watching");
                return;
            }
        }
    };
    let Ok(mut active) = state.watcher.active.lock() else {
        return;
    };
    active.retain(|id, (path, _)| wanted.iter().any(|(w, p)| w == id && p == path));
    for (id, path) in wanted {
        if active.contains_key(&id) {
            continue;
        }
        let tx = state.watcher.dirty.clone();
        let debouncer = new_debouncer(
            Duration::from_secs(2),
            None,
            move |result: DebounceEventResult| {
                if let Ok(events) = result {
                    if events.iter().any(|e| !e.kind.is_access()) {
                        let _ = tx.send(id);
                    }
                }
            },
        );
        match debouncer {
            Ok(mut debouncer) => match debouncer.watch(&path, RecursiveMode::Recursive) {
                Ok(()) => {
                    tracing::info!(shelf = id, "watching shelf");
                    active.insert(id, (path, debouncer));
                }
                Err(error) => tracing::warn!(shelf = id, error = %err(error), "cannot watch shelf"),
            },
            Err(error) => tracing::warn!(error = %err(error), "file watcher unavailable"),
        }
    }
}

/// Shelves with a live watcher right now (not merely the rule).
#[tauri::command]
pub fn watched_shelves(state: tauri::State<'_, AppState>) -> Vec<i64> {
    let mut ids: Vec<i64> = state
        .watcher
        .active
        .lock()
        .map(|a| a.keys().copied().collect())
        .unwrap_or_default();
    ids.sort_unstable();
    ids
}

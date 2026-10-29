//! Filesystem walker that turns a shelf folder into indexed cards.

use crate::store::{Shelf, Store};
use crate::text::{self, Kind};
use crate::{Result};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use walkdir::{DirEntry, WalkDir};

const SKIP_DIRS: &[&str] = &[
    ".git", "node_modules", "target", "dist", "build", ".venv", "venv", "__pycache__",
    ".cache", ".next", ".idea", ".vscode", "vendor", "Pods",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Progress {
    pub seen: usize,
    pub indexed: usize,
    pub skipped: usize,
    pub current: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct IndexReport {
    pub shelf_id: i64,
    pub indexed: usize,
    pub updated: usize,
    pub skipped: usize,
    pub removed: usize,
    pub errors: Vec<String>,
    pub duration_ms: u128,
    pub cancelled: bool,
}

fn is_hidden(entry: &DirEntry) -> bool {
    entry
        .file_name()
        .to_str()
        .map(|s| s.starts_with('.') && s.len() > 1)
        .unwrap_or(false)
}

fn should_descend(entry: &DirEntry) -> bool {
    // The shelf root itself may live in a dot-folder (e.g. a temp dir); never prune it.
    if entry.depth() == 0 {
        return true;
    }
    if entry.file_type().is_file() {
        // Files are never descended into, but must still be yielded.
        return !is_hidden(entry);
    }
    let name = entry.file_name().to_string_lossy();
    if SKIP_DIRS.iter().any(|d| name.eq_ignore_ascii_case(d)) {
        return false;
    }
    !is_hidden(entry)
}

/// Index every supported file under `shelf.path`, replacing chunks in place and
/// forgetting cards whose files have disappeared.
pub fn index_shelf<F>(
    store: &Store,
    shelf: &Shelf,
    cancel: &AtomicBool,
    mut on_progress: F,
) -> Result<IndexReport>
where
    F: FnMut(Progress),
{
    let started = std::time::Instant::now();
    let root = Path::new(&shelf.path);
    if !root.is_dir() {
        return Err(crate::Error::Invalid(format!(
            "shelf folder is missing: {}",
            shelf.path
        )));
    }

    let mut report = IndexReport {
        shelf_id: shelf.id,
        ..Default::default()
    };
    let mut progress = Progress::default();
    let mut keep: Vec<String> = Vec::new();

    let walker = WalkDir::new(root)
        .max_depth(16)
        .follow_links(false)
        .into_iter()
        .filter_entry(should_descend);

    for entry in walker.filter_map(|e| e.ok()) {
        if cancel.load(Ordering::Relaxed) {
            report.cancelled = true;
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        progress.seen += 1;

        let path = entry.path();
        let path_str = path.display().to_string();
        let kind = text::classify(path);
        if kind == Kind::Skipped {
            report.skipped += 1;
            continue;
        }

        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(e) => {
                report.errors.push(format!("{path_str}: {e}"));
                continue;
            }
        };
        if meta.len() > text::MAX_BYTES {
            report.skipped += 1;
            continue;
        }

        let body = match text::extract(path, kind) {
            Ok(Some(body)) => body,
            Ok(None) => {
                report.skipped += 1;
                continue;
            }
            Err(e) => {
                report.errors.push(format!("{path_str}: {e}"));
                continue;
            }
        };

        let chunks = text::chunk(&body);
        if chunks.is_empty() {
            report.skipped += 1;
            continue;
        }

        let title = text::title_for(path, &body);
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);

        match store.put_card(
            shelf.id,
            &path_str,
            &title,
            &text::extension(path),
            meta.len() as i64,
            modified,
            &body,
            &chunks,
        ) {
            Ok(true) => {
                report.indexed += 1;
                progress.indexed += 1;
            }
            Ok(false) => {
                report.updated += 1;
                progress.indexed += 1;
            }
            Err(e) => report.errors.push(format!("{path_str}: {e}")),
        }
        keep.push(path_str.clone());

        if progress.seen % 20 == 0 {
            progress.current = path_str;
            on_progress(progress.clone());
        }
    }

    if !report.cancelled {
        report.removed = store.forget_missing(shelf.id, &keep)?;
        store.touch_shelf(shelf.id)?;
    }

    progress.current.clear();
    on_progress(progress);
    report.duration_ms = started.elapsed().as_millis();
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn indexes_a_folder_and_forgets_deleted_files() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("outage.md");
        let mut f = std::fs::File::create(&a).unwrap();
        writeln!(f, "# Outage prediction\n\nSolar plus battery scheduling.").unwrap();
        std::fs::write(dir.path().join("ignore.png"), b"\x89PNG").unwrap();

        let store = Store::in_memory().unwrap();
        store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();

        let report = index_shelf(&store, &shelf, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(report.indexed, 1);
        assert_eq!(report.skipped, 1);

        std::fs::remove_file(&a).unwrap();
        let report = index_shelf(&store, &shelf, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(report.removed, 1);
        assert_eq!(store.stats().unwrap().cards, 0);
    }

    #[test]
    fn honours_cancellation() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.md"), "# A\n\nSome reasonably long body text here.").unwrap();
        let store = Store::in_memory().unwrap();
        store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();

        let flag = AtomicBool::new(true);
        let report = index_shelf(&store, &shelf, &flag, |_| {}).unwrap();
        assert!(report.cancelled);
        assert_eq!(report.indexed, 0);
    }
}

//! Filesystem walker that turns a shelf folder into indexed cards.
//!
//! Every file is kept: text-bearing formats are extracted, images get OCR when
//! available, media and archives are listed by name, and unknown binaries are
//! scanned for printable text. Nothing is silently dropped.

use crate::extract;
use crate::store::{Shelf, Store};
use crate::Result;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::AtomicBool;
use walkdir::{DirEntry, WalkDir};

const SKIP_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".venv",
    "venv",
    "__pycache__",
    ".cache",
    ".next",
    ".idea",
    ".vscode",
    "vendor",
    "Pods",
    ".Trash",
    "Library",
    "AppData",
    "System Volume Information",
    "$RECYCLE.BIN",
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
    pub by_kind: HashMap<String, usize>,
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

/// Index every file under `shelf.path`, replacing chunks in place and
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
        if extract::check_cancel(cancel) {
            report.cancelled = true;
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        progress.seen += 1;

        let path = entry.path();
        let path_str = path.display().to_string();
        let format = extract::classify(path);
        let category = format.category();

        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(e) => {
                report.errors.push(format!("{path_str}: {e}"));
                continue;
            }
        };
        let limit = if category == extract::Category::Image {
            extract::MAX_IMAGE_BYTES
        } else {
            extract::MAX_BYTES
        };
        if meta.len() > limit {
            report.skipped += 1;
            report.errors.push(format!("{path_str}: file is too large"));
            continue;
        }

        let extracted = match extract::extract(path, format) {
            Ok(e) => e,
            Err(e) => {
                report.errors.push(format!("{path_str}: {e}"));
                continue;
            }
        };

        // Text-free files (photos without OCR, video, empty archives) are still
        // cards: their name and kind become the searchable body.
        let mut body = extracted.text.clone().unwrap_or_default();
        let name_text = extract::name_tokens(path);
        if body.trim().is_empty() {
            body = format!(
                "{name_text}\n\n{} file · {} · {}\n{path_str}",
                category.as_str(),
                human_size(meta.len()),
                category.as_str(),
            );
        } else if category == extract::Category::Image {
            // Keep the file name searchable alongside the OCR text.
            body = format!("{name_text}\n\n{body}");
        }
        let chunks = crate::text::chunk(&body);
        if chunks.is_empty() {
            report.skipped += 1;
            continue;
        }

        let title = if category == extract::Category::Image || category == extract::Category::Media
        {
            pretty_name(path)
        } else {
            crate::text::title_for(path, &body)
        };
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let meta_json = serde_json::to_string(&extracted.meta).unwrap_or_else(|_| "{}".into());

        match store.put_card(
            shelf.id,
            &path_str,
            &title,
            &extract::extension(path),
            category.as_str(),
            &meta_json,
            meta.len() as i64,
            modified,
            &body,
            &chunks,
        ) {
            Ok(true) => {
                report.indexed += 1;
                progress.indexed += 1;
                *report.by_kind.entry(category.as_str().into()).or_default() += 1;
            }
            Ok(false) => {
                report.updated += 1;
                progress.indexed += 1;
            }
            Err(e) => report.errors.push(format!("{path_str}: {e}")),
        }
        keep.push(path_str.clone());

        if progress.seen % 10 == 0 {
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

fn pretty_name(path: &Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .map(|s| s.replace(['_', '-'], " "))
        .unwrap_or_else(|| "Untitled".into())
}

fn human_size(bytes: u64) -> String {
    const UNITS: &[&str] = &["B", "KB", "MB", "GB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", UNITS[unit])
    }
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
        std::fs::write(dir.path().join("photo.png"), b"\x89PNG").unwrap();

        let store = Store::in_memory().unwrap();
        store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();

        let report = index_shelf(&store, &shelf, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(report.indexed, 2, "text and photo both become cards");
        assert_eq!(store.stats().unwrap().by_kind.get("image"), Some(&1));

        std::fs::remove_file(&a).unwrap();
        let report = index_shelf(&store, &shelf, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(report.removed, 1);
        assert_eq!(store.stats().unwrap().cards, 1);
    }

    #[test]
    fn indexes_unknown_binary_by_name() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("strange.custombin"), vec![0u8; 64]).unwrap();
        let store = Store::in_memory().unwrap();
        store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();
        index_shelf(&store, &shelf, &AtomicBool::new(false), |_| {}).unwrap();
        let hits = store.search("strange", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].kind, "file");
    }

    #[test]
    fn honours_cancellation() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(
            dir.path().join("a.md"),
            "# A\n\nSome reasonably long body text here.",
        )
        .unwrap();
        let store = Store::in_memory().unwrap();
        store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();

        let flag = AtomicBool::new(true);
        let report = index_shelf(&store, &shelf, &flag, |_| {}).unwrap();
        assert!(report.cancelled);
        assert_eq!(report.indexed, 0);
    }
}

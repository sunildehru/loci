//! Filesystem walker that turns a shelf folder into indexed cards.
//!
//! Every file is kept: text-bearing formats are extracted, photos get EXIF,
//! OCR and (when the visual model is loaded) a CLIP embedding, media and
//! archives are listed by name, and unknown binaries are scanned for
//! printable text. Nothing is silently dropped.

use crate::extract;
use crate::ocr::Ocr;
use crate::store::ShelfRules;
use crate::store::{Shelf, Store};
use crate::textembed::TextEmbedder;
use crate::visual::Visual;
use crate::Result;
use ignore::{DirEntry, WalkBuilder};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::AtomicBool;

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

/// Everything an indexing run may use beyond the store itself.
#[derive(Clone, Copy)]
pub struct Pipeline<'a> {
    pub ocr: &'a Ocr,
    pub visual: Option<&'a Visual>,
    /// Learned passage embeddings; skipped (and backfillable) when absent.
    pub text: Option<&'a TextEmbedder>,
    /// Worker threads for extraction, OCR and embedding. Writes stay on the
    /// calling thread, so this never adds database contention.
    pub threads: usize,
}

impl<'a> Pipeline<'a> {
    pub fn new(ocr: &'a Ocr) -> Self {
        Self {
            ocr,
            visual: None,
            text: None,
            threads: default_threads(),
        }
    }

    pub fn with_visual(mut self, visual: &'a Visual) -> Self {
        self.visual = Some(visual);
        self
    }

    pub fn with_text(mut self, text: &'a TextEmbedder) -> Self {
        self.text = Some(text);
        self
    }

    pub fn with_threads(mut self, threads: usize) -> Self {
        self.threads = threads.max(1);
        self
    }
}

/// Leave one core for the interface and the writer.
pub fn default_threads() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().saturating_sub(1).clamp(1, 8))
        .unwrap_or(2)
}

// Bump when extraction/preprocessing changes. Model-set changes also invalidate
// fingerprints through the pinned manifest, without hashing model files here.
// v2 (0.4): every card also records a content hash (and photos a dHash) for
// duplicate detection, so existing cards are processed once more.
// v3: scanned-PDF titles skip "[page N]" markers.
const INDEX_VERSION: &str = "index-v3";

fn recognition_signature(
    pipeline: Pipeline<'_>,
    engines: &[crate::ocr::Engine],
    rules: &ShelfRules,
) -> String {
    // EXIF privacy choices change what a photo card stores, so they are part
    // of the photo fingerprint: toggling one re-processes the shelf's photos.
    let mut signature = format!(
        "{INDEX_VERSION}:{}:ocr={}:engines={engines:?}:tess={}:visual={}:gps={}{}:camera={}",
        env!("CARGO_PKG_VERSION"),
        pipeline.ocr.is_enabled(),
        pipeline.ocr.tesseract_languages(),
        pipeline.visual.is_some(),
        rules.store_gps,
        if rules.round_gps { "~" } else { "" },
        rules.store_camera,
    );
    for file in crate::models::PADDLE.iter().chain(crate::models::VISUAL) {
        signature.push(':');
        signature.push_str(file.sha256);
    }
    signature
}

fn modified_ns(meta: &std::fs::Metadata) -> Option<String> {
    meta.modified()
        .ok()
        .map(|time| match time.duration_since(std::time::UNIX_EPOCH) {
            Ok(duration) => duration.as_nanos().to_string(),
            Err(error) => format!("-{}", error.duration().as_nanos()),
        })
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Progress {
    pub seen: usize,
    pub indexed: usize,
    pub skipped: usize,
    /// Files the walk sent for (re)processing; known once the walk ends.
    pub queued: usize,
    pub failed: usize,
    pub current: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct IndexReport {
    pub shelf_id: i64,
    pub indexed: usize,
    pub updated: usize,
    pub skipped: usize,
    pub removed: usize,
    /// Cards that followed a renamed or moved file instead of being re-created.
    pub moved: usize,
    pub by_kind: HashMap<String, usize>,
    /// Photos that received a visual embedding in this pass.
    pub embedded: usize,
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
    if entry.file_type().is_some_and(|t| t.is_file()) {
        // Files are never descended into, but must still be yielded.
        return !is_hidden(entry);
    }
    let name = entry.file_name().to_string_lossy();
    if SKIP_DIRS.iter().any(|d| name.eq_ignore_ascii_case(d)) {
        return false;
    }
    !is_hidden(entry)
}

/// A file the walk decided must be (re)processed.
struct Job {
    path: std::path::PathBuf,
    path_str: String,
    format: extract::Format,
    category: extract::Category,
    size: u64,
    modified: i64,
    stamp: Option<String>,
    signature: String,
}

/// Everything about a file that can be computed without the database.
struct Prepared {
    job: Job,
    title: String,
    body: String,
    chunks: Vec<String>,
    meta_json: String,
    ocr_ok: bool,
    embedding: Option<Vec<f32>>,
    /// One per chunk, or None when the text model is absent or failed.
    chunk_vectors: Option<Vec<Vec<f32>>>,
    content_hash: Option<String>,
    dhash: Option<u64>,
}

/// Index every file under `shelf.path`, replacing chunks in place and
/// forgetting cards whose files have disappeared.
///
/// Three stages: a sequential walk that skips unchanged files, a parallel
/// prepare stage (extraction, OCR, CLIP) on `pipeline.threads` workers, and
/// sequential writes on the calling thread, in whatever order files finish.
pub fn index_shelf<F>(
    store: &Store,
    shelf: &Shelf,
    cancel: &AtomicBool,
    pipeline: Pipeline<'_>,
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
    tracing::info!(
        shelf = shelf.id,
        threads = pipeline.threads,
        "index run started"
    );
    // Resolve availability (including a recovered Paddle load) once per run.
    // Include all fallback engines, not just the preferred recognizer.
    let engines = pipeline.ocr.engines();
    let rules = store.shelf_rules(shelf.id)?;
    let excludes = exclude_set(&rules)?;
    let image_signature = recognition_signature(pipeline, &engines, &rules);
    let mut progress = Progress::default();
    let mut keep: Vec<String> = Vec::new();
    let mut jobs: Vec<Job> = Vec::new();

    let walk_root = root.to_path_buf();
    let walk_excludes = excludes.clone();
    let walker = WalkBuilder::new(root)
        .max_depth(Some(16))
        .follow_links(false)
        // Hidden files are handled by should_descend, which spares the root.
        .hidden(false)
        .parents(false)
        .require_git(false)
        .git_global(false)
        .git_ignore(rules.use_gitignore)
        .git_exclude(rules.use_gitignore)
        .ignore(rules.use_gitignore)
        .filter_entry(move |entry| {
            should_descend(entry) && !excluded(&walk_excludes, &walk_root, entry.path())
        })
        .build();

    // Stage 1: walk. Cheap per file, so it stays sequential.
    let mut traversal_failed = false;
    for entry in walker {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                report.errors.push(error.to_string());
                traversal_failed = true;
                continue;
            }
        };
        if extract::check_cancel(cancel) {
            report.cancelled = true;
            break;
        }
        if !entry.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        progress.seen += 1;

        let path = entry.path();
        let path_str = path.display().to_string();
        // An observed file is not missing merely because extraction failed.
        keep.push(path_str.clone());
        let format = extract::classify(path);
        let category = format.category();

        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(e) => {
                report.errors.push(format!("{path_str}: {e}"));
                continue;
            }
        };
        let mut limit = if category == extract::Category::Image {
            extract::MAX_IMAGE_BYTES
        } else {
            extract::MAX_BYTES
        };
        if rules.max_file_mb > 0 {
            limit = limit.min(u64::from(rules.max_file_mb) * 1024 * 1024);
        }
        if meta.len() > limit {
            report.skipped += 1;
            report.errors.push(format!("{path_str}: file is too large"));
            continue;
        }

        let stamp = modified_ns(&meta);
        let signature = if category == extract::Category::Image {
            image_signature.as_str()
        } else {
            INDEX_VERSION
        };
        if let Some(stamp) = &stamp {
            if store.index_unchanged(shelf.id, &path_str, meta.len() as i64, stamp, signature)? {
                report.skipped += 1;
                progress.skipped += 1;
                if progress.seen % 25 == 0 {
                    progress.current = path_str;
                    on_progress(progress.clone());
                }
                continue;
            }
        }
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        jobs.push(Job {
            path: path.to_path_buf(),
            path_str,
            format,
            category,
            size: meta.len(),
            modified,
            stamp,
            signature: signature.to_string(),
        });
    }
    progress.queued = jobs.len();
    on_progress(progress.clone());

    // Cheap text formats first, so most of the library is searchable early;
    // photos (OCR, CLIP) trail behind.
    jobs.sort_by_key(|j| j.category == extract::Category::Image);

    // Stages 2 and 3: prepare in parallel, write here as results arrive.
    if !report.cancelled && !jobs.is_empty() {
        let pool = rayon::ThreadPoolBuilder::new()
            .num_threads(pipeline.threads)
            .thread_name(|i| format!("mnemoteca-index-{i}"))
            .build()
            .map_err(|e| crate::Error::Invalid(format!("could not start indexing workers: {e}")))?;
        let (tx, rx) = std::sync::mpsc::sync_channel::<std::result::Result<Prepared, String>>(64);
        std::thread::scope(|scope| -> Result<()> {
            scope.spawn(move || {
                use rayon::prelude::*;
                pool.install(|| {
                    jobs.into_par_iter().for_each_with(tx, |tx, job| {
                        if extract::check_cancel(cancel) {
                            return;
                        }
                        let path = job.path_str.clone();
                        // A panicking third-party parser (PDF, Office, image
                        // codecs) costs one file, not the whole scan.
                        let prepared =
                            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                                prepare(job, pipeline, &rules)
                            }))
                            .unwrap_or_else(|_| {
                                tracing::warn!(%path, "a reader crashed on this file");
                                Err(format!("{path}: the reader crashed on this file"))
                            });
                        let _ = tx.send(prepared);
                    });
                });
            });
            for prepared in rx {
                match prepared {
                    Ok(prepared) => write_prepared(
                        store,
                        shelf,
                        prepared,
                        pipeline,
                        &engines,
                        &mut report,
                        &mut progress,
                    ),
                    Err(e) => report.errors.push(e),
                }
                if (progress.indexed + progress.failed) % 10 == 0 {
                    on_progress(progress.clone());
                }
            }
            Ok(())
        })?;
        if extract::check_cancel(cancel) {
            report.cancelled = true;
        }
    }

    if !report.cancelled {
        if !traversal_failed {
            report.removed = store.forget_missing(shelf.id, &keep)?;
        }
        store.touch_shelf(shelf.id)?;
    }

    progress.current.clear();
    on_progress(progress);
    report.duration_ms = started.elapsed().as_millis();
    tracing::info!(
        shelf = shelf.id,
        indexed = report.indexed,
        updated = report.updated,
        skipped = report.skipped,
        removed = report.removed,
        embedded = report.embedded,
        errors = report.errors.len(),
        cancelled = report.cancelled,
        threads = pipeline.threads,
        ms = report.duration_ms as u64,
        "index run finished"
    );
    for error in report.errors.iter().take(20) {
        tracing::debug!(shelf = shelf.id, %error, "index error");
    }
    Ok(report)
}

/// Extraction, OCR and embedding for one file. Touches no database state.
fn prepare(
    job: Job,
    pipeline: Pipeline<'_>,
    rules: &ShelfRules,
) -> std::result::Result<Prepared, String> {
    let path = job.path.as_path();
    let category = job.category;
    let mut extracted = extract::extract(path, job.format, pipeline.ocr)
        .map_err(|e| format!("{}: {e}", job.path_str))?;
    apply_privacy(&mut extracted.meta, rules);

    // Text-free files (photos without OCR, video, empty archives) are still
    // cards: their name and kind become the searchable body.
    let mut body = extracted.text.clone().unwrap_or_default();
    let name_text = extract::name_tokens(path);
    // EXIF words ("Canon EOS R6", "f/2.8", a capture date) are searchable
    // even when the photo has no recognizable text.
    let exif_text = exif_summary(&extracted.meta);
    if body.trim().is_empty() {
        body = format!(
            "{name_text}\n\n{} file · {} · {}\n{}\n{exif_text}",
            category.as_str(),
            human_size(job.size),
            category.as_str(),
            job.path_str,
        );
    } else if category == extract::Category::Image {
        // Keep the file name and camera details alongside the OCR text.
        body = format!("{name_text}\n\n{body}\n{exif_text}");
    }
    let chunks = crate::text::chunk(&body);

    let title = if category == extract::Category::Image || category == extract::Category::Media {
        pretty_name(path)
    } else {
        crate::text::title_for(path, &body)
    };
    // put_visual records availability only once the vector is persisted.
    let embedding = match (pipeline.visual, category) {
        (Some(visual), extract::Category::Image) => visual.embed_image(path),
        _ => None,
    };
    let chunk_vectors = pipeline.text.and_then(|model| {
        let mut out = Vec::with_capacity(chunks.len());
        for batch in chunks.chunks(16) {
            out.extend(model.embed_batch(batch)?);
        }
        Some(out)
    });
    let meta_json = serde_json::to_string(&extracted.meta).unwrap_or_else(|_| "{}".into());
    let content_hash = crate::store::similar::file_sha256(path);
    let dhash = if category == extract::Category::Image {
        crate::store::similar::dhash(path)
    } else {
        None
    };
    Ok(Prepared {
        chunk_vectors,
        content_hash,
        dhash,
        title,
        body,
        chunks,
        meta_json,
        ocr_ok: extracted.meta.ocr == Some(true),
        embedding,
        job,
    })
}

fn write_prepared(
    store: &Store,
    shelf: &Shelf,
    prepared: Prepared,
    pipeline: Pipeline<'_>,
    engines: &[crate::ocr::Engine],
    report: &mut IndexReport,
    progress: &mut Progress,
) {
    let Prepared {
        job,
        title,
        body,
        chunks,
        meta_json,
        ocr_ok,
        embedding,
        chunk_vectors,
        content_hash,
        dhash,
    } = prepared;
    let path = job.path.as_path();
    let category = job.category;
    progress.current = job.path_str.clone();
    if chunks.is_empty() {
        report.skipped += 1;
        progress.skipped += 1;
        return;
    }
    // A renamed or moved file keeps its card (and its tags and notes).
    if let Some(hash) = content_hash.as_deref() {
        match store.moved_card(shelf.id, hash, &job.path_str) {
            Ok(Some(id)) => {
                if let Err(e) = store.move_card(id, &job.path_str) {
                    report.errors.push(format!("{}: {e}", job.path_str));
                } else {
                    report.moved += 1;
                }
            }
            Ok(None) => {}
            Err(e) => report.errors.push(format!("{}: {e}", job.path_str)),
        }
    }
    match store.put_card(
        shelf.id,
        &job.path_str,
        &title,
        &extract::extension(path),
        category.as_str(),
        &meta_json,
        job.size as i64,
        job.modified,
        &body,
        &chunks,
    ) {
        Ok((new, card_id)) => {
            progress.indexed += 1;
            if new {
                report.indexed += 1;
                *report.by_kind.entry(category.as_str().into()).or_default() += 1;
            } else {
                report.updated += 1;
            }
            let mut retry = job.format == extract::Format::Image && !engines.is_empty() && !ocr_ok;
            if category == extract::Category::Image
                && pipeline.visual.is_some()
                && embedding.is_none()
            {
                retry = true;
            }
            if let Err(e) = store.set_fingerprints(card_id, content_hash.as_deref(), dhash) {
                report.errors.push(format!("{}: {e}", job.path_str));
            }
            if let Some(vectors) = &chunk_vectors {
                if let Err(e) = store.put_chunk_vectors(card_id, vectors) {
                    report.errors.push(format!("{}: {e}", job.path_str));
                }
            }
            if let Some(vec) = &embedding {
                match store.put_visual(card_id, vec) {
                    Ok(()) => report.embedded += 1,
                    Err(e) => {
                        retry = true;
                        report.errors.push(format!("{}: {e}", job.path_str));
                    }
                }
            }
            // Never certify a snapshot if the file changed while being
            // read, or if its high-resolution timestamp is unavailable.
            if let (Some(stamp), Ok(after)) = (&job.stamp, std::fs::metadata(path)) {
                if after.len() == job.size && modified_ns(&after).as_ref() == Some(stamp) {
                    if let Err(e) = store.put_index_fingerprint(
                        card_id,
                        job.size as i64,
                        stamp,
                        &job.signature,
                        retry,
                    ) {
                        report.errors.push(format!("{}: {e}", job.path_str));
                    }
                }
            }
        }
        Err(e) => {
            progress.failed += 1;
            report.errors.push(format!("{}: {e}", job.path_str));
        }
    }
}

/// Drop or coarsen EXIF fields the shelf's rules do not want stored. Runs
/// before the searchable body is built, so redacted words are never indexed.
pub fn apply_privacy(meta: &mut extract::Meta, rules: &ShelfRules) {
    if !rules.store_gps {
        meta.gps = None;
    } else if rules.round_gps {
        if let Some(gps) = meta.gps.as_mut() {
            gps.lat = (gps.lat * 100.0).round() / 100.0;
            gps.lon = (gps.lon * 100.0).round() / 100.0;
        }
    }
    if !rules.store_camera {
        meta.camera = None;
        meta.lens = None;
        meta.iso = None;
        meta.exposure = None;
        meta.aperture = None;
        meta.focal = None;
    }
}

/// Exclude patterns as a GlobSet over paths relative to the shelf root. A
/// pattern without a slash matches at any depth, like .gitignore.
fn exclude_set(rules: &ShelfRules) -> Result<Option<globset::GlobSet>> {
    if rules.exclude.is_empty() {
        return Ok(None);
    }
    let mut builder = globset::GlobSetBuilder::new();
    for raw in &rules.exclude {
        let p = raw.trim().trim_start_matches("./").trim_end_matches('/');
        if p.is_empty() {
            continue;
        }
        let anchored = if p.contains('/') {
            p.to_string()
        } else {
            format!("**/{p}")
        };
        for pattern in [anchored.clone(), format!("{anchored}/**")] {
            builder.add(
                globset::Glob::new(&pattern).map_err(|e| {
                    crate::Error::Invalid(format!("bad exclude pattern {raw:?}: {e}"))
                })?,
            );
        }
    }
    builder
        .build()
        .map(Some)
        .map_err(|e| crate::Error::Invalid(format!("bad exclude patterns: {e}")))
}

fn excluded(set: &Option<globset::GlobSet>, root: &Path, path: &Path) -> bool {
    let Some(set) = set else { return false };
    let Ok(rel) = path.strip_prefix(root) else {
        return false;
    };
    if rel.as_os_str().is_empty() {
        return false;
    }
    // Match with forward slashes on every platform.
    let rel = rel.to_string_lossy().replace('\\', "/");
    set.is_match(rel.as_str())
}

/// Human-readable EXIF line(s) for the searchable body.
fn exif_summary(meta: &extract::Meta) -> String {
    let mut parts: Vec<String> = Vec::new();
    if let Some(c) = &meta.camera {
        parts.push(c.clone());
    }
    if let Some(l) = &meta.lens {
        parts.push(l.clone());
    }
    if let Some(a) = &meta.aperture {
        parts.push(a.clone());
    }
    if let Some(e) = &meta.exposure {
        parts.push(e.clone());
    }
    if let Some(i) = meta.iso {
        parts.push(format!("ISO {i}"));
    }
    if let Some(f) = &meta.focal {
        parts.push(f.clone());
    }
    parts.join(" · ")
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

        let report = index_shelf(
            &store,
            &shelf,
            &AtomicBool::new(false),
            Pipeline::new(&Ocr::disabled()),
            |_| {},
        )
        .unwrap();
        assert_eq!(report.indexed, 2, "text and photo both become cards");
        assert_eq!(store.stats().unwrap().by_kind.get("image"), Some(&1));

        std::fs::remove_file(&a).unwrap();
        let report = index_shelf(
            &store,
            &shelf,
            &AtomicBool::new(false),
            Pipeline::new(&Ocr::disabled()),
            |_| {},
        )
        .unwrap();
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
        index_shelf(
            &store,
            &shelf,
            &AtomicBool::new(false),
            Pipeline::new(&Ocr::disabled()),
            |_| {},
        )
        .unwrap();
        let hits = store.search("strange", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].kind, "file");
    }

    #[test]
    fn parallel_workers_index_every_file_exactly_once() {
        let dir = tempfile::tempdir().unwrap();
        for i in 0..120 {
            std::fs::write(
                dir.path().join(format!("note-{i}.md")),
                format!(
                    "# Note {i}

marker{i} shared body text"
                ),
            )
            .unwrap();
        }
        let store = Store::in_memory().unwrap();
        store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();
        let mut last = Progress::default();
        let report = index_shelf(
            &store,
            &shelf,
            &AtomicBool::new(false),
            Pipeline::new(&Ocr::disabled()).with_threads(4),
            |p| last = p,
        )
        .unwrap();
        assert_eq!(report.indexed, 120);
        assert_eq!(last.queued, 120);
        assert_eq!(last.indexed, 120);
        assert_eq!(store.stats().unwrap().cards, 120);
        assert_eq!(store.search("marker77", 5).unwrap().len(), 1);

        // A second pass finds nothing to do.
        let again = index_shelf(
            &store,
            &shelf,
            &AtomicBool::new(false),
            Pipeline::new(&Ocr::disabled()).with_threads(4),
            |_| {},
        )
        .unwrap();
        assert_eq!(again.skipped, 120);
        assert_eq!(again.indexed + again.updated, 0);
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
        let report = index_shelf(
            &store,
            &shelf,
            &flag,
            Pipeline::new(&Ocr::disabled()),
            |_| {},
        )
        .unwrap();
        assert!(report.cancelled);
        assert_eq!(report.indexed, 0);
    }
}

#[cfg(test)]
#[path = "indexer_tests.rs"]
mod regression_tests;

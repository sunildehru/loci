//! Mnemoteca core: a local-first library index.
//!
//! Text is chunked, stored in SQLite, indexed with FTS5 for lexical retrieval,
//! and re-ranked with a deterministic hashed-embedding sketch so that near-miss
//! phrasing still surfaces. Photos carry EXIF and, when a recognizer is
//! available, OCR text; optionally a CLIP vector lets them be found by what
//! they show. Nothing leaves the machine.

pub mod exif;
pub mod extract;
pub mod indexer;
pub mod library;
pub mod models;
pub mod ocr;
pub mod query;
pub mod semantic;
pub mod store;
pub mod text;
pub mod textembed;
pub mod visual;

pub use extract::{Category, Extracted, Format};
pub use indexer::{index_shelf, IndexReport, Pipeline, Progress};
pub use library::Library;
pub use ocr::{Engine, Ocr};
pub use store::answer::{Answer, Sentence, Source};
pub use store::search::{SearchResult, Vectors};
pub use store::similar::DuplicateGroup;
pub use store::timeline::{DayBucket, MonthBucket, Place};
pub use store::{Card, CardDetail, Collection, Hit, Shelf, ShelfRules, Stats, Store};
pub use textembed::TextEmbedder;
pub use visual::Visual;

/// Errors surfaced to the UI. Every variant has a human-readable message that
/// can be shown verbatim in an error toast.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("could not open the library: {0}")]
    Open(String),
    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("could not read {path}: {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
    #[error("{0}")]
    Invalid(String),
}

pub type Result<T> = std::result::Result<T, Error>;

pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// A folder that exists on every platform, for tests whose shelf root only
/// needs to pass the existence check (`/tmp` does not exist on Windows).
#[cfg(test)]
pub(crate) fn test_root() -> String {
    std::env::temp_dir().to_string_lossy().into_owned()
}

#[cfg(test)]
mod relevance_tests;

#[cfg(test)]
mod property_tests;

#[cfg(test)]
pub(crate) use store::answer::split_sentences as answer_split;

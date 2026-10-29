//! Text extraction and chunking.
//!
//! V1 handles plain text, Markdown, source code and PDFs. Images and video are
//! recognised but skipped with a recorded reason, so the UI can tell the user
//! exactly what was not indexed rather than silently dropping it.

use std::path::Path;

pub const MAX_BYTES: u64 = 24 * 1024 * 1024;
pub const CHUNK_TARGET: usize = 900;
pub const CHUNK_OVERLAP: usize = 120;

/// Extensions we can read as UTF-8 text.
pub const TEXT_EXTS: &[&str] = &[
    "md", "markdown", "mdx", "txt", "rst", "org", "log", "csv", "tsv", "json", "jsonl",
    "yaml", "yml", "toml", "ini", "conf", "html", "htm", "xml", "css", "scss", "rs", "py",
    "ts", "tsx", "js", "jsx", "go", "java", "kt", "c", "h", "cpp", "hpp", "cs", "rb", "php",
    "sh", "bash", "zsh", "sql", "swift", "lua", "r", "jl", "ex", "exs", "vue", "svelte",
];

pub const PDF_EXTS: &[&str] = &["pdf"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Text,
    Pdf,
    Skipped,
}

pub fn classify(path: &Path) -> Kind {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if TEXT_EXTS.contains(&ext.as_str()) {
        Kind::Text
    } else if PDF_EXTS.contains(&ext.as_str()) {
        Kind::Pdf
    } else {
        Kind::Skipped
    }
}

pub fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

/// Read a file into plain text. Returns `Ok(None)` when the format is
/// recognised but contains no extractable text (e.g. a scanned PDF).
pub fn extract(path: &Path, kind: Kind) -> crate::Result<Option<String>> {
    match kind {
        Kind::Text => {
            let bytes = std::fs::read(path).map_err(|source| crate::Error::Io {
                path: path.display().to_string(),
                source,
            })?;
            let text = String::from_utf8_lossy(&bytes).into_owned();
            if looks_binary(&text) {
                return Ok(None);
            }
            Ok(Some(normalise(&text)))
        }
        Kind::Pdf => match pdf_extract::extract_text(path) {
            Ok(text) if text.trim().len() > 24 => Ok(Some(normalise(&text))),
            _ => Ok(None),
        },
        Kind::Skipped => Ok(None),
    }
}

/// A crude but effective binary guard: too many NULs or replacement characters
/// means we are looking at bytes, not prose.
fn looks_binary(text: &str) -> bool {
    if text.is_empty() {
        return true;
    }
    let sample = text.chars().take(4096);
    let mut bad = 0usize;
    let mut total = 0usize;
    for c in sample {
        total += 1;
        if c == '\0' || c == '\u{FFFD}' {
            bad += 1;
        }
    }
    total > 0 && bad * 20 > total
}

pub fn normalise(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut blank_run = 0usize;
    for line in text.replace("\r\n", "\n").replace('\r', "\n").split('\n') {
        let trimmed = line.trim_end();
        if trimmed.is_empty() {
            blank_run += 1;
            if blank_run > 1 {
                continue;
            }
        } else {
            blank_run = 0;
        }
        out.push_str(trimmed);
        out.push('\n');
    }
    out.trim().to_string()
}

/// Split text into overlapping chunks on paragraph boundaries where possible,
/// falling back to hard splits for very long paragraphs (dumps, logs, code).
pub fn chunk(text: &str) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut current = String::new();

    let flush = |current: &mut String, chunks: &mut Vec<String>| {
        let trimmed = current.trim();
        if trimmed.len() >= 24 {
            chunks.push(trimmed.to_string());
        }
        current.clear();
    };

    for para in text.split("\n\n") {
        let para = para.trim();
        if para.is_empty() {
            continue;
        }
        if para.len() > CHUNK_TARGET * 2 {
            flush(&mut current, &mut chunks);
            for piece in hard_split(para) {
                chunks.push(piece);
            }
            continue;
        }
        if !current.is_empty() && current.len() + para.len() + 2 > CHUNK_TARGET {
            let tail = overlap_tail(&current);
            flush(&mut current, &mut chunks);
            current.push_str(&tail);
        }
        if !current.is_empty() {
            current.push_str("\n\n");
        }
        current.push_str(para);
    }
    flush(&mut current, &mut chunks);

    if chunks.is_empty() && !text.trim().is_empty() {
        chunks.push(text.trim().chars().take(CHUNK_TARGET).collect());
    }
    chunks
}

fn hard_split(para: &str) -> Vec<String> {
    let mut out = Vec::new();
    let chars: Vec<char> = para.chars().collect();
    let step = CHUNK_TARGET - CHUNK_OVERLAP;
    let mut start = 0;
    while start < chars.len() {
        let end = (start + CHUNK_TARGET).min(chars.len());
        let piece: String = chars[start..end].iter().collect();
        if piece.trim().len() >= 24 {
            out.push(piece.trim().to_string());
        }
        if end == chars.len() {
            break;
        }
        start += step;
    }
    out
}

fn overlap_tail(current: &str) -> String {
    if current.len() <= CHUNK_OVERLAP {
        return String::new();
    }
    let cut = current.len() - CHUNK_OVERLAP;
    let boundary = current[cut..]
        .find(['.', '!', '?', '\n'])
        .map(|i| cut + i + 1)
        .unwrap_or(cut);
    current[boundary..].trim_start().to_string()
}

/// A one-line preview for list rows.
pub fn excerpt(text: &str, limit: usize) -> String {
    let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= limit {
        return flat;
    }
    let truncated: String = flat.chars().take(limit).collect();
    format!("{}…", truncated.trim_end())
}

/// Title is the first meaningful line (Markdown heading, or first sentence),
/// falling back to the file name.
pub fn title_for(path: &Path, text: &str) -> String {
    for line in text.lines().take(12) {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let stripped = line.trim_start_matches('#').trim();
        if stripped.len() >= 3 {
            return stripped.chars().take(120).collect();
        }
    }
    path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn classifies_by_extension() {
        assert_eq!(classify(&PathBuf::from("a.md")), Kind::Text);
        assert_eq!(classify(&PathBuf::from("a.PDF")), Kind::Pdf);
        assert_eq!(classify(&PathBuf::from("a.png")), Kind::Skipped);
    }

    #[test]
    fn normalises_blank_lines() {
        assert_eq!(normalise("a\n\n\n\nb\r\n"), "a\n\nb");
    }

    #[test]
    fn chunks_respect_target_and_overlap() {
        let para = "Sentence number one. ".repeat(120);
        let chunks = chunk(&para);
        assert!(chunks.len() >= 2);
        assert!(chunks.iter().all(|c| c.chars().count() <= CHUNK_TARGET * 2));
    }

    #[test]
    fn short_text_survives() {
        let chunks = chunk("A short note that is definitely long enough to keep.");
        assert_eq!(chunks.len(), 1);
    }

    #[test]
    fn title_prefers_heading() {
        let t = title_for(&PathBuf::from("/tmp/x.md"), "# Outage prediction notes\nbody");
        assert_eq!(t, "Outage prediction notes");
    }

    #[test]
    fn excerpt_truncates_on_char_boundary() {
        let e = excerpt("héllo wörld again", 6);
        assert!(e.ends_with('…'));
        assert!(e.chars().count() <= 7, "got {:?}", e);
    }
}

//! Text normalisation, chunking and titles. Format-specific extraction lives
//! in [`crate::extract`].

use std::path::Path;

pub const CHUNK_TARGET: usize = 900;
pub const CHUNK_OVERLAP: usize = 120;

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
        // "[page 3]" markers from scanned-PDF OCR are structure, not titles.
        let marker = stripped.starts_with("[page ") && stripped.ends_with(']');
        if stripped.len() >= 3 && !marker {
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
    fn page_markers_are_not_titles() {
        let title = title_for(
            &PathBuf::from("/x/warranty-scan.pdf"),
            "[page 1]
WARRANTY CERTIFICATE
Dishwasher",
        );
        assert_eq!(title, "WARRANTY CERTIFICATE");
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
        let t = title_for(
            &PathBuf::from("/tmp/x.md"),
            "# Outage prediction notes\nbody",
        );
        assert_eq!(t, "Outage prediction notes");
    }

    #[test]
    fn excerpt_truncates_on_char_boundary() {
        let e = excerpt("héllo wörld again", 6);
        assert!(e.ends_with('…'));
        assert!(e.chars().count() <= 7, "got {:?}", e);
    }
}

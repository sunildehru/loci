//! Universal extraction: every file in a shelf becomes a searchable card.
//!
//! Formats with structure (Office, EPUB, RTF, HTML) are unwrapped into plain
//! text; photos get dimensions, full EXIF (camera, lens, capture date, GPS)
//! and text through the tiered OCR pipeline in [`crate::ocr`]. Anything else
//! is scanned for printable runs ("strings") so even proprietary or unknown
//! binaries stay findable by name and content.

use crate::exif::{self, ExifData};
use crate::ocr::Ocr;
use std::io::Read;
use std::path::Path;
use std::sync::atomic::AtomicBool;

pub const MAX_BYTES: u64 = 24 * 1024 * 1024;
pub const MAX_IMAGE_BYTES: u64 = 64 * 1024 * 1024;
pub const CHUNK_TARGET: usize = 900;
pub const CHUNK_OVERLAP: usize = 120;

/// Coarse category used by the UI for icons, filters and colour.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Category {
    Doc,
    Code,
    Pdf,
    Image,
    Sheet,
    Slide,
    Media,
    Archive,
    File,
}

impl Category {
    pub fn as_str(self) -> &'static str {
        match self {
            Category::Doc => "doc",
            Category::Code => "code",
            Category::Pdf => "pdf",
            Category::Image => "image",
            Category::Sheet => "sheet",
            Category::Slide => "slide",
            Category::Media => "media",
            Category::Archive => "archive",
            Category::File => "file",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Text(Category),
    Pdf,
    Zip(Office),
    Rtf,
    Html,
    Image,
    Media,
    Archive,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Office {
    Docx,
    Pptx,
    Xlsx,
    Odf,
    Epub,
}

impl Format {
    pub fn category(self) -> Category {
        match self {
            Format::Text(c) => c,
            Format::Pdf => Category::Pdf,
            Format::Zip(Office::Docx) | Format::Rtf | Format::Html => Category::Doc,
            Format::Zip(Office::Pptx) => Category::Slide,
            Format::Zip(Office::Xlsx) => Category::Sheet,
            Format::Zip(Office::Odf) | Format::Zip(Office::Epub) => Category::Doc,
            Format::Image => Category::Image,
            Format::Media => Category::Media,
            Format::Archive => Category::Archive,
            Format::Unknown => Category::File,
        }
    }
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct Meta {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pages: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ocr: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scanned: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub entries: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    /// Which engine read the text, e.g. "apple-vision" or "paddleocr".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ocr_engine: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub camera: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lens: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub iso: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exposure: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aperture: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focal: Option<String>,
    /// EXIF capture time (Unix seconds), not the file's modification time.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taken_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gps: Option<exif::Gps>,
    /// True once a visual embedding has been computed for this card.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub visual: Option<bool>,
}

#[derive(Debug, Clone, Default)]
pub struct Extracted {
    /// Extracted text, if any. `None` means the file was understood but has no
    /// readable text (e.g. a photo without OCR, or a video).
    pub text: Option<String>,
    pub meta: Meta,
    /// Human-readable note for the UI ("needs OCR", "no text layer").
    pub note: Option<String>,
}

const CODE_EXTS: &[&str] = &[
    "rs", "py", "ts", "tsx", "js", "jsx", "go", "java", "kt", "kts", "c", "h", "cpp", "cc", "cxx",
    "hpp", "cs", "rb", "php", "sh", "bash", "zsh", "fish", "sql", "swift", "lua", "r", "jl", "ex",
    "exs", "vue", "svelte", "dart", "scala", "clj", "hs", "ml", "zig", "toml", "yaml", "yml",
    "json", "jsonl", "css", "scss", "less", "html", "htm", "xml", "ini", "conf", "env", "lock",
    "gradle", "cmake",
];

const DOC_EXTS: &[&str] = &[
    "md", "markdown", "mdx", "txt", "rst", "org", "log", "tex", "adoc", "textile",
];

const IMAGE_EXTS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "heic", "heif", "avif", "ico",
];

const MEDIA_EXTS: &[&str] = &[
    "mp4", "mov", "mkv", "avi", "webm", "m4v", "mp3", "wav", "m4a", "flac", "ogg", "aac",
];

const ARCHIVE_EXTS: &[&str] = &[
    "zip", "tar", "gz", "tgz", "7z", "rar", "bz2", "xz", "dmg", "iso",
];

const HTML_EXTS: &[&str] = &["html", "htm", "xhtml"];

pub fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

pub fn classify(path: &Path) -> Format {
    let ext = extension(path);
    match ext.as_str() {
        "pdf" => Format::Pdf,
        "docx" | "docm" => Format::Zip(Office::Docx),
        "pptx" | "pptm" => Format::Zip(Office::Pptx),
        "xlsx" | "xlsm" => Format::Zip(Office::Xlsx),
        "odt" | "ott" | "odp" | "odg" => Format::Zip(Office::Odf),
        "epub" => Format::Zip(Office::Epub),
        "rtf" | "doc" => Format::Rtf,
        "csv" | "tsv" => Format::Text(Category::Sheet),
        "svg" => Format::Text(Category::Image),
        _ if HTML_EXTS.contains(&ext.as_str()) => Format::Html,
        _ if IMAGE_EXTS.contains(&ext.as_str()) => Format::Image,
        _ if MEDIA_EXTS.contains(&ext.as_str()) => Format::Media,
        _ if ARCHIVE_EXTS.contains(&ext.as_str()) => Format::Archive,
        _ if CODE_EXTS.contains(&ext.as_str()) => Format::Text(Category::Code),
        _ if DOC_EXTS.contains(&ext.as_str()) => Format::Text(Category::Doc),
        _ => Format::Unknown,
    }
}

/// Formats whose content is text even without an extension we know.
fn looks_like_text(bytes: &[u8]) -> bool {
    if bytes.is_empty() {
        return true;
    }
    let sample = &bytes[..bytes.len().min(8192)];
    let bad = sample.iter().filter(|b| **b == 0 || (**b < 9)).count();
    bad * 50 < sample.len()
}

pub fn extract(path: &Path, format: Format, ocr: &Ocr) -> crate::Result<Extracted> {
    let ext = extension(path);
    match format {
        Format::Text(_category) => {
            let bytes = std::fs::read(path).map_err(|source| crate::Error::Io {
                path: path.display().to_string(),
                source,
            })?;
            if !looks_like_text(&bytes) {
                return Ok(strings_fallback(&bytes));
            }
            let text = String::from_utf8_lossy(&bytes).into_owned();
            let text = if HTML_EXTS.contains(&ext.as_str()) {
                strip_html(&text)
            } else {
                crate::text::normalise(&text)
            };
            Ok(Extracted {
                text: Some(text),
                ..Default::default()
            })
        }
        Format::Pdf => extract_pdf(path, ocr),
        Format::Zip(office) => extract_zip(path, office),
        Format::Rtf => extract_rtf(path),
        Format::Html => {
            let bytes = std::fs::read(path).map_err(|source| crate::Error::Io {
                path: path.display().to_string(),
                source,
            })?;
            let text = strip_html(&String::from_utf8_lossy(&bytes));
            Ok(Extracted {
                text: Some(text),
                ..Default::default()
            })
        }
        Format::Image => extract_image(path, ocr),
        Format::Media => Ok(Extracted {
            note: Some("video and audio are listed but not transcribed".into()),
            ..Default::default()
        }),
        Format::Archive => extract_archive(path),
        Format::Unknown => {
            let meta = std::fs::metadata(path).ok();
            let size = meta.map(|m| m.len()).unwrap_or(0);
            if size > MAX_BYTES {
                return Ok(Extracted {
                    note: Some("file is too large to scan".into()),
                    ..Default::default()
                });
            }
            let bytes = std::fs::read(path).map_err(|source| crate::Error::Io {
                path: path.display().to_string(),
                source,
            })?;
            if looks_like_text(&bytes) {
                let text = String::from_utf8_lossy(&bytes).into_owned();
                return Ok(Extracted {
                    text: Some(crate::text::normalise(&text)),
                    ..Default::default()
                });
            }
            Ok(strings_fallback(&bytes))
        }
    }
}

fn extract_pdf(path: &Path, ocr: &Ocr) -> crate::Result<Extracted> {
    match pdf_extract::extract_text(path) {
        Ok(text) if text.trim().len() > 24 => Ok(Extracted {
            text: Some(crate::text::normalise(&text)),
            meta: Meta {
                scanned: Some(false),
                ..Default::default()
            },
            ..Default::default()
        }),
        _ => Ok(ocr_scanned_pdf(path, ocr)),
    }
}

/// Scanned PDFs nearly always store each page as one embedded image. Pull
/// those out (JPEG as-is, 8-bit Flate gray/RGB re-encoded as PNG), run the
/// normal OCR chain on each, and join the pages. No PDF renderer needed.
const MAX_SCANNED_PAGES: usize = 40;

fn ocr_scanned_pdf(path: &Path, ocr: &Ocr) -> Extracted {
    let mut meta = Meta {
        scanned: Some(true),
        ..Default::default()
    };
    if !ocr.is_enabled() || ocr.engines().is_empty() {
        return Extracted {
            meta,
            note: Some("no text layer — likely a scan (no OCR engine available)".into()),
            ..Default::default()
        };
    }
    let pages = match pdf_page_images(path, MAX_SCANNED_PAGES) {
        Ok(pages) => pages,
        Err(error) => {
            tracing::debug!(path = %path.display(), %error, "could not read scanned PDF images");
            Vec::new()
        }
    };
    meta.pages = Some(pages.len() as u32);
    let mut text = String::new();
    for (i, page) in pages.iter().enumerate() {
        if let Some(read) = ocr.recognize(page.path()) {
            if !read.text.trim().is_empty() {
                meta.ocr = Some(true);
                meta.ocr_engine = Some(read.engine.as_str().to_string());
                text.push_str(&format!(
                    "[page {}]
{}

",
                    i + 1,
                    read.text.trim()
                ));
            }
        }
    }
    if text.is_empty() {
        return Extracted {
            meta,
            note: Some("no text layer — likely a scan, and OCR found no text".into()),
            ..Default::default()
        };
    }
    Extracted {
        text: Some(text),
        meta,
        ..Default::default()
    }
}

/// A page image written to a temp file, deleted on drop.
pub(crate) struct PageImage(std::path::PathBuf);

impl PageImage {
    pub(crate) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for PageImage {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

pub(crate) fn pdf_page_images(
    path: &Path,
    limit: usize,
) -> std::result::Result<Vec<PageImage>, String> {
    use lopdf::{Document, Object};
    let doc = Document::load(path).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    let stamp = std::process::id();
    for (page_no, page_id) in doc.get_pages() {
        if out.len() >= limit {
            break;
        }
        let Ok(images) = doc.get_page_images(page_id) else {
            continue;
        };
        // The largest image on the page is the scan; ignore logos/stamps.
        let Some(img) = images.iter().max_by_key(|i| i.width * i.height) else {
            continue;
        };
        if img.width < 200 || img.height < 200 {
            continue;
        }
        let filters: Vec<String> = img.filters.clone().unwrap_or_default();
        let file =
            std::env::temp_dir().join(format!("mnemoteca-pdf-{stamp}-{page_no}-{}", out.len()));
        let written =
            if filters.iter().any(|f| f == "DCTDecode") {
                let file = file.with_extension("jpg");
                std::fs::write(&file, img.content).map(|_| file).ok()
            } else {
                let decoded = match doc.get_object(img.id) {
                    Ok(Object::Stream(stream)) => stream.decompressed_content().ok(),
                    _ => None,
                };
                let color = img.color_space.as_deref().unwrap_or("");
                let bits = img.bits_per_component.unwrap_or(8);
                match (decoded, color, bits) {
                    (Some(raw), "DeviceGray", 8) => {
                        image::GrayImage::from_raw(img.width as u32, img.height as u32, raw)
                            .and_then(|buf| {
                                let file = file.with_extension("png");
                                buf.save(&file).ok().map(|_| file)
                            })
                    }
                    (Some(raw), "DeviceRGB", 8) => {
                        image::RgbImage::from_raw(img.width as u32, img.height as u32, raw)
                            .and_then(|buf| {
                                let file = file.with_extension("png");
                                buf.save(&file).ok().map(|_| file)
                            })
                    }
                    _ => None,
                }
            };
        if let Some(file) = written {
            out.push(PageImage(file));
        }
    }
    Ok(out)
}

fn extract_image(path: &Path, ocr: &Ocr) -> crate::Result<Extracted> {
    let mut meta = Meta::default();
    let data = exif::read(path);
    if let Ok((w, h)) = image::image_dimensions(path) {
        // Phone photos are stored landscape and flagged for rotation; report
        // the dimensions as the viewer will actually show them.
        let rotated = data.as_ref().map(ExifData::swaps_axes).unwrap_or(false);
        if rotated {
            meta.width = Some(h);
            meta.height = Some(w);
        } else {
            meta.width = Some(w);
            meta.height = Some(h);
        }
    }
    if let Some(exif) = &data {
        meta.camera = exif.camera.clone();
        meta.lens = exif.lens.clone();
        meta.iso = exif.iso;
        meta.exposure = exif.exposure.clone();
        meta.aperture = exif.aperture.clone();
        meta.focal = exif.focal.clone();
        meta.taken_at = exif.taken_at;
        meta.gps = exif.gps.clone();
    }
    let recognised = ocr.recognize(path);
    meta.ocr = Some(recognised.is_some());
    meta.ocr_engine = recognised.as_ref().map(|r| r.engine.as_str().to_string());
    Ok(Extracted {
        text: recognised.map(|r| r.text),
        meta,
        note: None,
    })
}

fn extract_archive(path: &Path) -> crate::Result<Extracted> {
    let file = std::fs::File::open(path).map_err(|source| crate::Error::Io {
        path: path.display().to_string(),
        source,
    })?;
    let mut names: Vec<String> = Vec::new();
    if let Ok(mut archive) = zip::ZipArchive::new(file) {
        for i in 0..archive.len().min(2000) {
            if let Ok(entry) = archive.by_index(i) {
                names.push(entry.name().to_string());
            }
        }
    }
    if names.is_empty() {
        return Ok(Extracted {
            note: Some("archive contents not readable".into()),
            ..Default::default()
        });
    }
    let text = format!("Archive contents:\n{}", names.join("\n"));
    Ok(Extracted {
        text: Some(text),
        meta: Meta {
            entries: Some(names.len() as u32),
            ..Default::default()
        },
        note: None,
    })
}

fn extract_zip(path: &Path, office: Office) -> crate::Result<Extracted> {
    let file = std::fs::File::open(path).map_err(|source| crate::Error::Io {
        path: path.display().to_string(),
        source,
    })?;
    let mut archive = match zip::ZipArchive::new(file) {
        Ok(a) => a,
        Err(_) => {
            return Ok(Extracted {
                note: Some("file is not a valid Office document".into()),
                ..Default::default()
            })
        }
    };

    let mut meta = Meta::default();
    let mut parts: Vec<(String, String)> = Vec::new();

    let wanted = |name: &str| -> Option<u32> {
        match office {
            Office::Docx => (name == "word/document.xml").then_some(0),
            Office::Pptx => name
                .strip_prefix("ppt/slides/slide")
                .and_then(|s| s.strip_suffix(".xml"))
                .and_then(|n| n.parse::<u32>().ok()),
            Office::Xlsx => {
                if name == "xl/sharedStrings.xml" {
                    Some(0)
                } else {
                    name.strip_prefix("xl/worksheets/sheet")
                        .and_then(|s| s.strip_suffix(".xml"))
                        .and_then(|n| n.parse::<u32>().ok())
                }
            }
            Office::Odf => (name == "content.xml").then_some(0),
            Office::Epub => {
                (name.ends_with(".xhtml") || name.ends_with(".html") || name.ends_with(".htm"))
                    .then_some(0)
            }
        }
    };

    for i in 0..archive.len() {
        let mut entry = match archive.by_index(i) {
            Ok(e) => e,
            Err(_) => continue,
        };
        let name = entry.name().to_string();
        if office == Office::Docx && name == "docProps/core.xml" {
            let mut s = String::new();
            let _ = entry.read_to_string(&mut s);
            meta.author = tag_text(&s, "dc:creator");
            continue;
        }
        let Some(ord) = wanted(&name) else { continue };
        if entry.size() > 12 * 1024 * 1024 {
            continue;
        }
        let mut xml = String::new();
        if entry.read_to_string(&mut xml).is_err() {
            continue;
        }
        let text = match office {
            Office::Docx => xml_to_text(&xml, "w:p", &["w:t", "w:tab"]),
            Office::Pptx => xml_to_text(&xml, "a:p", &["a:t"]),
            Office::Xlsx => xlsx_sheet_text(&xml),
            Office::Odf => xml_to_text(&xml, "text:p", &["text:span"]),
            Office::Epub => strip_html(&xml),
        };
        let text = crate::text::normalise(&text);
        if text.trim().is_empty() {
            continue;
        }
        parts.push((format!("{ord:04}"), text));
    }

    if office == Office::Pptx {
        meta.pages = Some(parts.len() as u32);
    }
    if parts.is_empty() {
        return Ok(Extracted {
            meta,
            note: Some("document contains no readable text".into()),
            ..Default::default()
        });
    }
    parts.sort_by(|a, b| a.0.cmp(&b.0));
    let joined = parts
        .into_iter()
        .map(|(_, t)| t)
        .collect::<Vec<_>>()
        .join("\n\n");
    Ok(Extracted {
        text: Some(joined),
        meta,
        note: None,
    })
}

/// Minimal XML-to-text: emits text nodes, breaks paragraphs on the given
/// closing tag, honours tabs and line breaks.
fn xml_to_text(xml: &str, para_end: &str, _inline: &[&str]) -> String {
    let mut out = String::with_capacity(xml.len() / 3);
    let mut chars = xml.chars();
    let mut in_tag = false;
    let mut tag = String::new();
    for c in chars.by_ref() {
        match c {
            '<' => {
                in_tag = true;
                tag.clear();
            }
            '>' if in_tag => {
                in_tag = false;
                let t = tag.trim();
                if t.starts_with("/w:p") || t.starts_with("/a:p") || t.starts_with("/text:p") {
                    out.push('\n');
                } else if t.starts_with("w:tab") || t.starts_with("text:tab") {
                    out.push('\t');
                } else if t.starts_with("w:br") || t.starts_with("a:br") {
                    out.push('\n');
                } else if t.starts_with("/w:tc") || t.starts_with("/text:table-cell") {
                    out.push_str(" | ");
                } else if t.starts_with("w:p ") || t.starts_with("a:p ") || t.starts_with("text:p ")
                {
                    out.push('\n');
                }
            }
            _ if in_tag => tag.push(c),
            _ => out.push(c),
        }
        let _ = para_end;
    }
    decode_entities(&out)
}

fn xlsx_sheet_text(xml: &str) -> String {
    // Cell values live in <v>…</v> and inline strings in <t>…</t>; one row per
    // <row>, cells joined by tabs.
    let mut out = String::new();
    let mut current = String::new();
    let mut capture: Option<char> = None;
    let mut chars = xml.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '<' => {
                let mut tag = String::new();
                while let Some(&n) = chars.peek() {
                    chars.next();
                    if n == '>' {
                        break;
                    }
                    tag.push(n);
                }
                let t = tag.trim();
                if t.starts_with("v") || t.starts_with("t>") || t.starts_with("t ") {
                    capture = Some('v');
                } else if t.starts_with("/v") || t.starts_with("/t") {
                    if capture.take().is_some() {
                        out.push_str(current.trim());
                        out.push('\t');
                        current.clear();
                    }
                } else if t.starts_with("/row") {
                    out.push('\n');
                } else if t.starts_with("/c")
                    && !out.ends_with('\t')
                    && !out.ends_with('\n')
                    && !out.is_empty()
                {
                    out.push('\t');
                }
            }
            _ => {
                if capture.is_some() {
                    current.push(c);
                }
            }
        }
    }
    decode_entities(&out)
}

fn strip_html(html: &str) -> String {
    let mut out = String::with_capacity(html.len() / 2);
    let mut chars = html.chars();
    let mut in_tag = false;
    let mut tag = String::new();
    let mut skip = 0u32; // inside <script>/<style>
    for c in chars.by_ref() {
        if c == '<' {
            in_tag = true;
            tag.clear();
            continue;
        }
        if in_tag {
            if c == '>' {
                in_tag = false;
                let t = tag.trim().to_ascii_lowercase();
                if t.starts_with("script") || t.starts_with("style") {
                    skip += 1;
                } else if t.starts_with("/script") || t.starts_with("/style") {
                    skip = skip.saturating_sub(1);
                } else if t.starts_with("br")
                    || t.starts_with("p")
                    || t.starts_with("div")
                    || t.starts_with("li")
                    || t.starts_with("h1")
                    || t.starts_with("h2")
                    || t.starts_with("h3")
                    || t.starts_with("tr")
                {
                    out.push('\n');
                } else if t.starts_with("td") || t.starts_with("th") {
                    out.push('\t');
                }
                tag.clear();
            } else {
                tag.push(c);
            }
            continue;
        }
        if skip == 0 {
            out.push(c);
        }
    }
    crate::text::normalise(&decode_entities(&out))
}

fn decode_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}

fn tag_text(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let start = xml.find(&open)?;
    let after = xml[start..].find('>')? + start + 1;
    let end = xml[after..].find(&close)? + after;
    let text = decode_entities(xml[after..end].trim());
    (!text.is_empty()).then_some(text)
}

fn extract_rtf(path: &Path) -> crate::Result<Extracted> {
    let bytes = std::fs::read(path).map_err(|source| crate::Error::Io {
        path: path.display().to_string(),
        source,
    })?;
    // Old binary .doc starts with D0 CF 11 E0; RTF starts with "{\rtf".
    if bytes.starts_with(b"{\\rtf") {
        let text = strip_rtf(&String::from_utf8_lossy(&bytes));
        return Ok(Extracted {
            text: Some(crate::text::normalise(&text)),
            ..Default::default()
        });
    }
    Ok(strings_fallback(&bytes))
}

fn strip_rtf(rtf: &str) -> String {
    let mut out = String::new();
    let mut depth = 0i32;
    let mut skip_group = 0i32;
    let mut chars = rtf.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '{' => {
                depth += 1;
                // Skip metadata groups entirely.
                let rest: String = chars.clone().take(8).collect();
                let r = rest.to_ascii_lowercase();
                if r.starts_with("\\fonttbl")
                    || r.starts_with("\\colortbl")
                    || r.starts_with("\\stylesheet")
                    || r.starts_with("\\info")
                    || r.starts_with("\\*")
                {
                    skip_group = depth;
                }
            }
            '}' => {
                if skip_group == depth {
                    skip_group = 0;
                }
                depth -= 1;
            }
            '\\' => {
                if skip_group > 0 {
                    // consume control word
                    while let Some(&n) = chars.peek() {
                        if n.is_ascii_alphabetic() || n == '-' || n.is_ascii_digit() {
                            chars.next();
                        } else {
                            break;
                        }
                    }
                    if let Some(&n) = chars.peek() {
                        if n == ' ' {
                            chars.next();
                        }
                    }
                    continue;
                }
                let mut word = String::new();
                while let Some(&n) = chars.peek() {
                    if n.is_ascii_alphabetic() {
                        word.push(n);
                        chars.next();
                    } else {
                        break;
                    }
                }
                if word == "par" || word == "line" {
                    out.push('\n');
                } else if word == "tab" {
                    out.push('\t');
                } else if word == "u" {
                    let mut num = String::new();
                    while let Some(&n) = chars.peek() {
                        if n.is_ascii_digit() || n == '-' {
                            num.push(n);
                            chars.next();
                        } else {
                            break;
                        }
                    }
                    if let Ok(v) = num.parse::<i32>() {
                        if let Some(ch) = char::from_u32(v as u32) {
                            out.push(ch);
                        }
                    }
                    chars.next(); // skip fallback char
                } else {
                    // skip control word + optional space
                    while let Some(&n) = chars.peek() {
                        if n.is_ascii_digit() || n == '-' {
                            chars.next();
                        } else {
                            break;
                        }
                    }
                    if let Some(&n) = chars.peek() {
                        if n == ' ' {
                            chars.next();
                        }
                    }
                }
            }
            '\r' | '\n' => {}
            _ if skip_group == 0 => out.push(c),
            _ => {}
        }
    }
    out
}

/// Printable-run scanner: keeps runs of >= 16 readable characters from binary
/// files, which recovers text from old `.doc`, `.pages`, `.indd`, databases, etc.
fn strings_fallback(bytes: &[u8]) -> Extracted {
    let mut out = String::new();
    let mut run = String::new();
    for &b in bytes.iter().take(16 * 1024 * 1024) {
        let ok = (32..=126).contains(&b) || b >= 160;
        if ok {
            run.push(b as char);
        } else {
            if run.len() >= 16 && has_letters(&run) {
                out.push_str(&run);
                out.push('\n');
            }
            run.clear();
            if b == b'\n' {
                out.push('\n');
            }
        }
        if out.len() > 2_000_000 {
            break;
        }
    }
    if run.len() >= 16 && has_letters(&run) {
        out.push_str(&run);
    }
    if out.trim().len() < 32 {
        return Extracted {
            note: Some("no readable text found".into()),
            ..Default::default()
        };
    }
    Extracted {
        text: Some(crate::text::normalise(&out)),
        ..Default::default()
    }
}

fn has_letters(s: &str) -> bool {
    s.chars().filter(|c| c.is_alphabetic()).count() * 3 > s.len()
}

/// Tokens from a file name, used as the searchable body for media and other
/// text-free files so they remain findable.
pub fn name_tokens(path: &Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .map(|s| s.replace(['_', '-'], " "))
        .unwrap_or_default()
}

pub fn note_ocr_available() -> bool {
    crate::ocr::tesseract::available()
}

/// Used by the indexer to stop long scans promptly.
pub fn check_cancel(cancel: &AtomicBool) -> bool {
    cancel.load(std::sync::atomic::Ordering::Relaxed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn classifies_common_formats() {
        assert_eq!(
            classify(&PathBuf::from("a.docx")),
            Format::Zip(Office::Docx)
        );
        assert_eq!(
            classify(&PathBuf::from("a.PPTX")),
            Format::Zip(Office::Pptx)
        );
        assert_eq!(
            classify(&PathBuf::from("a.xlsx")),
            Format::Zip(Office::Xlsx)
        );
        assert_eq!(classify(&PathBuf::from("a.png")), Format::Image);
        assert_eq!(classify(&PathBuf::from("a.mp4")), Format::Media);
        assert_eq!(classify(&PathBuf::from("a.py")).category(), Category::Code);
        assert_eq!(
            classify(&PathBuf::from("a.csv")).category(),
            Category::Sheet
        );
        assert_eq!(classify(&PathBuf::from("a.unknownext")), Format::Unknown);
    }

    #[test]
    fn xml_to_text_breaks_paragraphs() {
        let xml = r#"<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r><w:r><w:t xml:space="preserve"> world</w:t></w:r></w:p><w:p><w:r><w:t>Second &amp; last</w:t></w:r></w:p></w:body></w:document>"#;
        let text = xml_to_text(xml, "w:p", &[]);
        assert!(text.contains("Hello world"));
        assert!(text.contains("Second & last"));
    }

    #[test]
    fn strips_html_and_entities() {
        let text = strip_html("<p>Hello &amp; <b>bye</b></p><script>evil()</script>");
        assert_eq!(text, "Hello & bye");
    }

    #[test]
    fn strings_recovers_text_from_binary() {
        let mut bytes = vec![0u8, 1, 2, 3];
        bytes.extend_from_slice(b"Recovered sentence from an old binary document.");
        bytes.push(0);
        let e = strings_fallback(&bytes);
        assert!(e.text.unwrap().contains("Recovered sentence"));
    }

    #[test]
    fn extracts_docx_from_a_real_zip() {
        use std::io::Write;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.docx");
        let file = std::fs::File::create(&path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let opts = zip::write::SimpleFileOptions::default();
        zip.start_file("word/document.xml", opts).unwrap();
        zip.write_all(br#"<w:document><w:body><w:p><w:r><w:t>Quarterly review</w:t></w:r></w:p><w:p><w:r><w:t>Hiring plan for next spring.</w:t></w:r></w:p></w:body></w:document>"#).unwrap();
        zip.finish().unwrap();

        let e = extract(&path, classify(&path), &Ocr::disabled()).unwrap();
        let text = e.text.expect("docx text");
        assert!(text.contains("Quarterly review"));
        assert!(text.contains("Hiring plan"));
    }

    #[test]
    fn rtf_strips_control_words() {
        let rtf = r"{\rtf1\ansi{\fonttbl\f0 Arial;}\f0 Hello \b bold\b0  world.\par Second line.}";
        let text = strip_rtf(rtf);
        assert!(text.contains("Hello"));
        assert!(text.contains("Second line."));
        assert!(!text.contains("fonttbl"));
    }
}

#[cfg(test)]
#[path = "pdf_tests.rs"]
mod pdf_tests;

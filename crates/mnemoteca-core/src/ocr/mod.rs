//! Tiered text recognition.
//!
//! Mnemoteca prefers the best engine the machine can offer, in this order:
//!
//! 1. the operating system's own OCR — Apple Vision on macOS, the Windows
//!    Media OCR engine on Windows. Both are free, fast and already installed.
//! 2. PaddleOCR (PP-OCRv4 detection + English recognition, ~16 MB of ONNX
//!    models) downloaded on request. Strong on photos, signs and screenshots.
//! 3. a `tesseract` binary on `PATH`, if the user has one.
//!
//! If none is available the photo still becomes a card, searchable by name,
//! folder and EXIF.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

pub mod paddle;
pub mod tesseract;

#[cfg(target_os = "macos")]
mod apple;
#[cfg(windows)]
mod windows;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum Engine {
    AppleVision,
    WindowsMedia,
    Paddle,
    Tesseract,
}

impl Engine {
    pub fn as_str(self) -> &'static str {
        match self {
            Engine::AppleVision => "apple-vision",
            Engine::WindowsMedia => "windows-media",
            Engine::Paddle => "paddleocr",
            Engine::Tesseract => "tesseract",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Engine::AppleVision => "Apple Vision",
            Engine::WindowsMedia => "Windows OCR",
            Engine::Paddle => "PaddleOCR",
            Engine::Tesseract => "Tesseract",
        }
    }
}

#[derive(Debug, Clone)]
pub struct OcrText {
    pub text: String,
    pub engine: Engine,
}

/// Recognizer facade shared by every indexing run.
type ModelStamp = Vec<Option<(u64, Option<std::time::SystemTime>)>>;

pub struct Ocr {
    model_dir: PathBuf,
    enabled: bool,
    paddle: OnceLock<Mutex<paddle::Paddle>>,
    paddle_attempt: Mutex<Option<ModelStamp>>,
    tesseract_languages: String,
}

/// Tesseract language codes: `eng`, `chi_sim`, joined with `+`.
pub fn valid_tesseract_languages(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 120
        && value
            .split('+')
            .all(|l| !l.is_empty() && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
}

impl Ocr {
    /// `model_dir` is where downloaded models live (e.g. app-data/models).
    pub fn new(model_dir: impl Into<PathBuf>) -> Self {
        Self {
            model_dir: model_dir.into(),
            enabled: true,
            paddle: OnceLock::new(),
            paddle_attempt: Mutex::new(None),
            tesseract_languages: "eng".into(),
        }
    }

    /// Languages for the Tesseract tier (default `eng`). Invalid values are
    /// ignored so a bad setting can never reach the command line.
    pub fn with_tesseract_languages(mut self, languages: &str) -> Self {
        if valid_tesseract_languages(languages) {
            self.tesseract_languages = languages.to_string();
        }
        self
    }

    pub fn tesseract_languages(&self) -> &str {
        &self.tesseract_languages
    }

    /// No recognition at all — used by tests and when the user turns OCR off.
    pub fn disabled() -> Self {
        Self {
            enabled: false,
            ..Self::new("")
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    pub fn model_dir(&self) -> &Path {
        &self.model_dir
    }

    fn paddle(&self) -> Option<&Mutex<paddle::Paddle>> {
        if let Some(engine) = self.paddle.get() {
            return Some(engine);
        }
        // Retry failed loads only when model availability changes. Metadata
        // checks are cheap; checksum verification happens only on a new load.
        let stamp: ModelStamp = crate::models::PADDLE
            .iter()
            .map(|file| {
                std::fs::metadata(crate::models::path_for(&self.model_dir, file))
                    .ok()
                    .map(|m| (m.len(), m.modified().ok()))
            })
            .collect();
        let mut attempted = self.paddle_attempt.lock().ok()?;
        if let Some(engine) = self.paddle.get() {
            return Some(engine);
        }
        if attempted.as_ref() == Some(&stamp) {
            return None;
        }
        *attempted = Some(stamp);
        let engine = paddle::Paddle::load(&self.model_dir)?;
        let _ = self.paddle.set(Mutex::new(engine));
        self.paddle.get()
    }

    /// The engine that would handle a photo right now, if any.
    pub fn active_engine(&self) -> Option<Engine> {
        if !self.enabled {
            return None;
        }
        if native_available() {
            return Some(native_engine());
        }
        if self.paddle().is_some() {
            return Some(Engine::Paddle);
        }
        if tesseract::available() {
            return Some(Engine::Tesseract);
        }
        None
    }

    /// Every engine usable on this machine, best first.
    pub fn engines(&self) -> Vec<Engine> {
        let mut out = Vec::new();
        if !self.enabled {
            return out;
        }
        if native_available() {
            out.push(native_engine());
        }
        if self.paddle().is_some() {
            out.push(Engine::Paddle);
        }
        if tesseract::available() {
            out.push(Engine::Tesseract);
        }
        out
    }

    pub fn recognize(&self, path: &Path) -> Option<OcrText> {
        if !self.enabled {
            return None;
        }
        if let Some(text) = native_recognize(path) {
            let text = clean(&text);
            if !text.is_empty() {
                return Some(OcrText {
                    text,
                    engine: native_engine(),
                });
            }
        }
        if let Some(engine) = self.paddle() {
            let text = engine.lock().ok().and_then(|mut e| e.recognize(path));
            if let Some(text) = text {
                let text = clean(&text);
                if !text.is_empty() {
                    return Some(OcrText {
                        text,
                        engine: Engine::Paddle,
                    });
                }
            }
        }
        if let Some(text) = tesseract::recognize(path, &self.tesseract_languages) {
            let text = clean(&text);
            if !text.is_empty() {
                return Some(OcrText {
                    text,
                    engine: Engine::Tesseract,
                });
            }
        }
        None
    }
}

/// Minimum amount of alphabetic content before OCR output is worth keeping.
pub fn clean(text: &str) -> String {
    let trimmed = text.trim();
    if trimmed.chars().filter(|c| c.is_alphabetic()).count() < 3 {
        return String::new();
    }
    crate::text::normalise(trimmed)
}

#[cfg(target_os = "macos")]
fn native_engine() -> Engine {
    Engine::AppleVision
}

#[cfg(windows)]
fn native_engine() -> Engine {
    Engine::WindowsMedia
}

#[cfg(not(any(target_os = "macos", windows)))]
fn native_engine() -> Engine {
    Engine::Paddle
}

#[cfg(target_os = "macos")]
fn native_available() -> bool {
    apple::available()
}

#[cfg(windows)]
fn native_available() -> bool {
    windows::available()
}

#[cfg(not(any(target_os = "macos", windows)))]
fn native_available() -> bool {
    false
}

#[cfg(target_os = "macos")]
fn native_recognize(path: &Path) -> Option<String> {
    apple::recognize(path)
}

#[cfg(windows)]
fn native_recognize(path: &Path) -> Option<String> {
    windows::recognize(path)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn native_recognize(_path: &Path) -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tesseract_languages_are_validated_before_reaching_the_command_line() {
        assert!(valid_tesseract_languages("eng+deu+chi_sim"));
        for bad in ["", "eng;rm -rf /", "eng +deu", "eng++deu", "--psm"] {
            assert!(!valid_tesseract_languages(bad), "{bad}");
        }
        let ocr = Ocr::new("").with_tesseract_languages("eng --oem 0");
        assert_eq!(ocr.tesseract_languages(), "eng");
        let ocr = Ocr::new("").with_tesseract_languages("por+eng");
        assert_eq!(ocr.tesseract_languages(), "por+eng");
    }

    #[test]
    fn facade_retries_after_models_become_available() {
        let Ok(source) = std::env::var("MNEMOTECA_PADDLE_DIR") else {
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        let ocr = Ocr::new(dir.path());
        assert!(ocr.paddle().is_none());
        assert!(ocr.paddle().is_none());
        for file in crate::models::PADDLE {
            std::fs::copy(
                crate::models::path_for(Path::new(&source), file),
                crate::models::path_for(dir.path(), file),
            )
            .unwrap();
        }
        assert!(ocr.paddle().is_some());
        let path = dir.path().join("sign.png");
        paddle::tests::render_text(&path, "HELLO");
        assert!(ocr.recognize(&path).unwrap().text.contains("HELLO"));
    }
}

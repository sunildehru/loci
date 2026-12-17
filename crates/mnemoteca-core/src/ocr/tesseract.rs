//! Tesseract through the system binary, when one is installed.

use std::path::Path;
use std::sync::OnceLock;

pub fn available() -> bool {
    static AVAILABLE: OnceLock<bool> = OnceLock::new();
    *AVAILABLE.get_or_init(|| {
        std::process::Command::new("tesseract")
            .arg("--version")
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    })
}

/// `languages` is Tesseract's `-l` value, e.g. `eng` or `eng+deu+por`;
/// each needs its traineddata installed.
pub fn recognize(path: &Path, languages: &str) -> Option<String> {
    if !available() {
        return None;
    }
    let out = std::process::Command::new("tesseract")
        .arg(path)
        .arg("stdout")
        .args(["-l", languages, "--psm", "3"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

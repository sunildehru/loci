//! Windows Media OCR (`Windows.Media.Ocr`) through WinRT.
//!
//! The OCR engine is part of Windows 10 and later and recognises the user's
//! installed languages, so no model download is needed. WinRT needs a COM
//! apartment, so every WinRT call runs on a dedicated worker thread that
//! initializes a multi-threaded apartment; every failure is reported as
//! `None`.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use windows::core::HSTRING;
use windows::Graphics::Imaging::BitmapDecoder;
use windows::Media::Ocr::OcrEngine;
use windows::Storage::{FileAccessMode, StorageFile};
use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
use windows::Win32::System::Com::{CoIncrementMTAUsage, CoInitializeEx, COINIT_MULTITHREADED};

/// Initialize the multi-threaded COM apartment for the *calling* thread.
///
/// COM apartments are per-thread, so this runs on every worker thread rather
/// than once per process; the call is idempotent. `RPC_E_CHANGED_MODE` means
/// the thread already lives in another apartment, which WinRT still accepts.
fn com_ready() -> bool {
    // The multi-threaded apartment only lives while some thread is in it.
    // Each call here runs on a short-lived scratch thread, so without a
    // process-wide reference the MTA is torn down when the probe thread
    // exits - while windows-rs keeps the OcrEngine activation factory in a
    // static cache. The next TryCreateFromUserProfileLanguages then called
    // through a dangling factory and crashed the process with an access
    // violation on the first photo indexed on Windows.
    static MTA: OnceLock<bool> = OnceLock::new();
    let pinned = *MTA.get_or_init(|| {
        // SAFETY: no preconditions; the returned cookie is intentionally
        // never passed to CoDecrementMTAUsage, keeping the MTA for the
        // lifetime of the process.
        unsafe { CoIncrementMTAUsage() }.is_ok()
    });
    if !pinned {
        return false;
    }
    // SAFETY: a null `pvreserved` is the documented way to initialize COM.
    let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    hr.is_ok() || hr == RPC_E_CHANGED_MODE
}

/// Run `f` on a scratch thread and hand back its result, or `None` if the
/// thread could not be started or panicked.
fn on_worker<T: Send + 'static>(
    name: &str,
    f: impl FnOnce() -> Option<T> + Send + 'static,
) -> Option<T> {
    std::thread::Builder::new()
        .name(name.to_string())
        .spawn(f)
        .ok()?
        .join()
        .ok()?
}

/// True when an OCR engine exists for the user's profile languages. Cached:
/// creating the engine probes installed language packs. The probe runs off the
/// caller's thread so its COM apartment is never touched.
pub fn available() -> bool {
    static AVAILABLE: OnceLock<bool> = OnceLock::new();
    *AVAILABLE.get_or_init(|| {
        on_worker("mnemoteca-ocr-probe", || {
            Some(com_ready() && OcrEngine::TryCreateFromUserProfileLanguages().is_ok())
        })
        .unwrap_or(false)
    })
}

/// Recognize text in the image at `path`, one recognized line per line.
pub fn recognize(path: &Path) -> Option<String> {
    if !available() {
        return None;
    }
    let path: PathBuf = path.to_path_buf();
    on_worker("mnemoteca-ocr", move || recognize_on_worker(&path))
}

/// The blocking part: one async WinRT round-trip per step, each `.join()`ed.
fn recognize_on_worker(path: &Path) -> Option<String> {
    if !com_ready() {
        return None;
    }
    let file = StorageFile::GetFileFromPathAsync(&hstring_path(path))
        .ok()?
        .join()
        .ok()?;
    let stream = file.OpenAsync(FileAccessMode::Read).ok()?.join().ok()?;
    let decoder = BitmapDecoder::CreateAsync(&stream).ok()?.join().ok()?;
    let bitmap = decoder.GetSoftwareBitmapAsync().ok()?.join().ok()?;
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().ok()?;
    let result = engine.RecognizeAsync(&bitmap).ok()?.join().ok()?;
    Some(result.Text().ok()?.to_string())
}

/// Paths on Windows are UTF-16, so feed the raw code units to `HSTRING`
/// rather than a lossy `str`.
fn hstring_path(path: &Path) -> HSTRING {
    use std::os::windows::ffi::OsStrExt;

    let wide: Vec<u16> = path.as_os_str().encode_wide().collect();
    HSTRING::from_wide(&wide)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Regression: probing on one scratch thread and recognising on another
    /// used to crash the whole process (STATUS_ACCESS_VIOLATION) once the
    /// probe thread had exited. Needs a Windows OCR language pack.
    #[test]
    fn recognition_survives_the_probe_thread_exiting() {
        if !available() {
            eprintln!("skipping: no Windows OCR language installed");
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("hello.png");
        crate::ocr::paddle::tests::render_text(&path, "HELLO");
        for _ in 0..3 {
            let text = recognize(&path).expect("Windows OCR returned nothing");
            assert!(text.contains("HELLO"), "got {text:?}");
        }
    }
}

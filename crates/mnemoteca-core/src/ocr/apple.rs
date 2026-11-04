//! Apple Vision text recognition, available since macOS 10.15.
//!
//! One `VNRecognizeTextRequest` per image: accurate recognition level,
//! automatic language detection and language correction, no custom words.
//! The request runs synchronously inside an autorelease pool and every
//! failure — missing file, undecodable image, no Vision runtime — is
//! reported as `None`.

use std::path::Path;
use std::sync::OnceLock;

use objc2::rc::autoreleasepool;
use objc2::runtime::{AnyClass, AnyObject};
use objc2::AnyThread;
use objc2_foundation::{NSArray, NSDictionary, NSString, NSUTF8StringEncoding, NSURL};
use objc2_vision::{
    VNImageOption, VNImageRequestHandler, VNRecognizeTextRequest, VNRequest,
    VNRequestTextRecognitionLevel,
};

/// Vision's text recognizer shipped with macOS 10.15, so the presence of the
/// class is the version check. Cached: class lookup is cheap but this is called
/// for every candidate photo.
pub fn available() -> bool {
    static AVAILABLE: OnceLock<bool> = OnceLock::new();
    *AVAILABLE.get_or_init(|| AnyClass::get(c"VNRecognizeTextRequest").is_some())
}

/// Recognize text in the image at `path`, one observation per line.
pub fn recognize(path: &Path) -> Option<String> {
    if !available() {
        return None;
    }
    autoreleasepool(|_| {
        let path = ns_string_from_path(path)?;
        let url = NSURL::fileURLWithPath(&path);
        let options = NSDictionary::<VNImageOption, AnyObject>::new();
        // SAFETY: `url` points at an existing file URL and an empty options
        // dictionary is explicitly allowed by the initializer.
        let handler = unsafe {
            VNImageRequestHandler::initWithURL_options(
                VNImageRequestHandler::alloc(),
                &url,
                &options,
            )
        };

        let request = VNRecognizeTextRequest::new();
        request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
        request.setAutomaticallyDetectsLanguage(true);
        request.setUsesLanguageCorrection(true);

        let requests = NSArray::from_slice(&[&*request as &VNRequest]);
        handler.performRequests_error(&requests).ok()?;

        let observations = request.results()?;
        let mut lines = Vec::with_capacity(observations.count());
        for observation in observations.iter() {
            if let Some(candidate) = observation.topCandidates(1).firstObject() {
                lines.push(candidate.string().to_string());
            }
        }
        Some(lines.join("\n"))
    })
}

/// Build an `NSString` from raw path bytes so non-UTF-8 names survive; the
/// initializer validates the encoding and returns `None` for invalid input.
fn ns_string_from_path(path: &Path) -> Option<objc2::rc::Retained<NSString>> {
    use std::os::unix::ffi::OsStrExt;

    let bytes = path.as_os_str().as_bytes();
    let ptr = std::ptr::NonNull::new(bytes.as_ptr() as *mut std::ffi::c_void)?;
    // SAFETY: `ptr`/`bytes.len()` describe a live, valid buffer for the call;
    // NSString copies the bytes.
    unsafe {
        NSString::initWithBytes_length_encoding(
            NSString::alloc(),
            ptr,
            bytes.len(),
            NSUTF8StringEncoding,
        )
    }
}

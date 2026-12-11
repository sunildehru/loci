//! Optional model downloads.
//!
//! Mnemoteca ships no models in the installer. The heavy, optional parts — the
//! OCR recognizer and the visual encoder — are fetched on request into the
//! app's data directory, verified against a pinned SHA-256, and reused from
//! then on. Every URL is public and every file is checked before use, so a
//! corrupted or tampered download can never reach the index.

use crate::Result;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy)]
pub struct ModelFile {
    pub name: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
    pub bytes: u64,
}

#[derive(Debug, Clone, Default, serde::Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct DownloadProgress {
    pub file: String,
    pub file_index: usize,
    pub file_count: usize,
    pub done: u64,
    pub total: u64,
}

pub const PADDLE: &[ModelFile] = &[
    ModelFile {
        name: "paddle-det.onnx",
        url:
            "https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv4/ch_PP-OCRv4_det_infer.onnx",
        sha256: "d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9",
        bytes: 4_745_517,
    },
    ModelFile {
        name: "paddle-rec-en.onnx",
        url:
            "https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv3/en_PP-OCRv3_rec_infer.onnx",
        sha256: "ef7abd8bd3629ae57ea2c28b425c1bd258a871b93fd2fe7c433946ade9b5d9ea",
        bytes: 8_967_018,
    },
];

pub const VISUAL: &[ModelFile] = &[
    ModelFile {
        name: "clip-vision.onnx",
        url: "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx",
        sha256: "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299",
        bytes: 89_117_001,
    },
    ModelFile {
        name: "clip-text.onnx",
        url: "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/text_model_quantized.onnx",
        sha256: "73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a",
        bytes: 64_504_507,
    },
    ModelFile {
        name: "clip-tokenizer.json",
        url: "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/tokenizer.json",
        sha256: "f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd",
        bytes: 2_224_119,
    },
];

/// BAAI bge-small-en-v1.5 (MIT), int8-quantised ONNX export by Xenova.
/// 384-d sentence embeddings for meaning-based passage retrieval.
pub const TEXT: &[ModelFile] = &[
    ModelFile {
        name: "text-bge-small.onnx",
        url:
            "https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/main/onnx/model_quantized.onnx",
        sha256: "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4",
        bytes: 34_014_426,
    },
    ModelFile {
        name: "text-bge-tokenizer.json",
        url: "https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/main/tokenizer.json",
        sha256: "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66",
        bytes: 711_396,
    },
];

pub fn path_for(dir: &Path, file: &ModelFile) -> PathBuf {
    dir.join(file.name)
}

/// True when every file matches both its expected size and pinned checksum.
pub fn ready(dir: &Path, files: &[ModelFile]) -> bool {
    files.iter().all(|f| verified(&path_for(dir, f), f))
}

fn verified(path: &Path, expected: &ModelFile) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    if !file
        .metadata()
        .map(|m| m.is_file() && m.len() == expected.bytes)
        .unwrap_or(false)
    {
        return false;
    }
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => hasher.update(&buf[..n]),
            Err(_) => return false,
        }
    }
    format!("{:x}", hasher.finalize()) == expected.sha256
}

pub fn total_bytes(files: &[ModelFile]) -> u64 {
    files.iter().map(|f| f.bytes).sum()
}

/// Download and verify every missing file. `on_progress` is called at most a
/// few times per second while bytes arrive.
pub fn ensure<F>(dir: &Path, files: &[ModelFile], mut on_progress: F) -> Result<()>
where
    F: FnMut(DownloadProgress),
{
    std::fs::create_dir_all(dir).map_err(|source| crate::Error::Io {
        path: dir.display().to_string(),
        source,
    })?;
    let total: u64 = total_bytes(files);
    let mut done: u64 = files
        .iter()
        .filter(|f| ready(dir, std::slice::from_ref(f)))
        .map(|f| f.bytes)
        .sum();

    for (index, file) in files.iter().enumerate() {
        if ready(dir, std::slice::from_ref(file)) {
            continue;
        }
        let target = path_for(dir, file);
        let part = target.with_extension("part");
        tracing::info!(
            model = file.name,
            bytes = file.bytes,
            "downloading model file"
        );
        let response = ureq::get(file.url)
            .call()
            .map_err(|e| crate::Error::Invalid(format!("could not download {}: {e}", file.name)))?;
        let mut reader = response.into_reader();
        let mut out = std::fs::File::create(&part).map_err(|source| crate::Error::Io {
            path: part.display().to_string(),
            source,
        })?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 64 * 1024];
        let mut last_emit = std::time::Instant::now();
        loop {
            let n = reader.read(&mut buf).map_err(|e| {
                crate::Error::Invalid(format!("download of {} failed: {e}", file.name))
            })?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
            out.write_all(&buf[..n])
                .map_err(|source| crate::Error::Io {
                    path: part.display().to_string(),
                    source,
                })?;
            done += n as u64;
            if last_emit.elapsed().as_millis() > 120 {
                last_emit = std::time::Instant::now();
                on_progress(DownloadProgress {
                    file: file.name.into(),
                    file_index: index,
                    file_count: files.len(),
                    done,
                    total,
                });
            }
        }
        drop(out);
        let digest = format!("{:x}", hasher.finalize());
        if digest != file.sha256 {
            let _ = std::fs::remove_file(&part);
            return Err(crate::Error::Invalid(format!(
                "{} failed its checksum; the download may be corrupted",
                file.name
            )));
        }
        std::fs::rename(&part, &target).map_err(|source| crate::Error::Io {
            path: target.display().to_string(),
            source,
        })?;
        on_progress(DownloadProgress {
            file: file.name.into(),
            file_index: index,
            file_count: files.len(),
            done,
            total,
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: ModelFile = ModelFile {
        name: "model.bin",
        url: "unused",
        sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        bytes: 3,
    };

    #[test]
    fn readiness_rejects_same_size_corruption() {
        let dir = tempfile::tempdir().unwrap();
        let files = [FIXTURE];
        assert!(!ready(dir.path(), &files));
        std::fs::write(path_for(dir.path(), &FIXTURE), b"abc").unwrap();
        assert!(ready(dir.path(), &files));
        std::fs::write(path_for(dir.path(), &FIXTURE), b"abd").unwrap();
        assert!(!ready(dir.path(), &files));
    }
}

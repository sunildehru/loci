//! Learned sentence embeddings for passages (optional model).
//!
//! Vectors are L2-normalised, then stored int8-quantised (one byte per
//! dimension plus a 4-byte scale), cutting a 384-d vector from 1,536 to 388
//! bytes so a brute-force scan over a large library stays fast.

use crate::models;
use ort::session::{builder::GraphOptimizationLevel, Session};
use std::path::Path;
use std::sync::Mutex;
use tokenizers::{PaddingParams, PaddingStrategy, Tokenizer, TruncationParams};

pub const DIM: usize = 384;
/// Passages are chunked near 900 characters; 256 word pieces covers them
/// and keeps CPU inference fast.
const MAX_TOKENS: usize = 256;
/// bge retrieval instruction, prepended to queries (not passages).
const QUERY_PREFIX: &str = "Represent this sentence for searching relevant passages: ";

pub struct TextEmbedder {
    session: Mutex<Session>,
    tokenizer: Tokenizer,
}

impl TextEmbedder {
    pub fn load(dir: &Path) -> Option<Self> {
        if !models::ready(dir, models::TEXT) {
            return None;
        }
        let path = models::path_for(dir, &models::TEXT[0]);
        let session = (|| -> Result<Session, String> {
            Session::builder(crate::ocr::paddle::environment())
                .map_err(|e| e.to_string())?
                .with_optimization_level(GraphOptimizationLevel::Level3)
                .map_err(|e| e.to_string())?
                .with_intra_threads(2)
                .map_err(|e| e.to_string())?
                .commit_from_file(&path)
                .map_err(|e| e.to_string())
        })();
        let session = match session {
            Ok(s) => s,
            Err(error) => {
                tracing::warn!(%error, "could not load the text embedding model");
                return None;
            }
        };
        let mut tokenizer = Tokenizer::from_file(models::path_for(dir, &models::TEXT[1])).ok()?;
        tokenizer
            .with_truncation(Some(TruncationParams {
                max_length: MAX_TOKENS,
                ..Default::default()
            }))
            .ok()?;
        tokenizer.with_padding(Some(PaddingParams {
            strategy: PaddingStrategy::BatchLongest,
            ..Default::default()
        }));
        Some(Self {
            session: Mutex::new(session),
            tokenizer,
        })
    }

    /// Query vector (with the bge retrieval instruction).
    pub fn embed_query(&self, text: &str) -> Option<Vec<f32>> {
        self.embed_batch(&[format!("{QUERY_PREFIX}{text}")])?
            .into_iter()
            .next()
    }

    /// Passage vectors, one per input, in order. CLS pooling, normalised.
    pub fn embed_batch(&self, texts: &[String]) -> Option<Vec<Vec<f32>>> {
        if texts.is_empty() {
            return Some(Vec::new());
        }
        let encodings = self
            .tokenizer
            .encode_batch(texts.iter().map(String::as_str).collect::<Vec<_>>(), true)
            .ok()?;
        let batch = encodings.len();
        let seq = encodings.first()?.get_ids().len();
        if seq == 0 {
            return None;
        }
        let mut ids = Vec::with_capacity(batch * seq);
        let mut mask = Vec::with_capacity(batch * seq);
        let mut types = Vec::with_capacity(batch * seq);
        for e in &encodings {
            ids.extend(e.get_ids().iter().map(|&x| x as i64));
            mask.extend(e.get_attention_mask().iter().map(|&x| x as i64));
            types.extend(e.get_type_ids().iter().map(|&x| x as i64));
        }
        let mut session = self.session.lock().ok()?;
        let outputs = session
            .run(ort::inputs![
                "input_ids" => ort::value::Tensor::from_array(([batch, seq], ids)).ok()?,
                "attention_mask" => ort::value::Tensor::from_array(([batch, seq], mask)).ok()?,
                "token_type_ids" => ort::value::Tensor::from_array(([batch, seq], types)).ok()?
            ])
            .ok()?;
        let (shape, values) = outputs[0].try_extract_tensor::<f32>().ok()?;
        if shape.len() != 3 || shape[2] as usize != DIM {
            return None;
        }
        let stride = seq * DIM;
        Some(
            (0..batch)
                .map(|b| normalise(values[b * stride..b * stride + DIM].to_vec()))
                .collect(),
        )
    }
}

fn normalise(mut v: Vec<f32>) -> Vec<f32> {
    let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if n > 0.0 {
        v.iter_mut().for_each(|x| *x /= n);
    }
    v
}

/// Quantise a normalised vector: `[scale f32 LE][i8; dim]`.
pub fn quantize(v: &[f32]) -> Vec<u8> {
    let max = v.iter().fold(0f32, |m, x| m.max(x.abs()));
    let scale = if max > 0.0 { max / 127.0 } else { 1.0 };
    let mut out = Vec::with_capacity(4 + v.len());
    out.extend_from_slice(&scale.to_le_bytes());
    out.extend(
        v.iter()
            .map(|x| (x / scale).round().clamp(-127.0, 127.0) as i8 as u8),
    );
    out
}

pub fn dequantize(b: &[u8]) -> Vec<f32> {
    if b.len() < 4 {
        return Vec::new();
    }
    let scale = f32::from_le_bytes([b[0], b[1], b[2], b[3]]);
    b[4..].iter().map(|x| (*x as i8) as f32 * scale).collect()
}

/// Cosine between a normalised f32 query and a quantised stored vector.
pub fn cosine_q8(q: &[f32], b: &[u8]) -> f32 {
    if b.len() != q.len() + 4 {
        return 0.0;
    }
    let scale = f32::from_le_bytes([b[0], b[1], b[2], b[3]]);
    let (mut dot, mut norm) = (0f32, 0f32);
    for (x, byte) in q.iter().zip(&b[4..]) {
        let y = (*byte as i8) as f32 * scale;
        dot += x * y;
        norm += y * y;
    }
    if norm <= 0.0 {
        0.0
    } else {
        dot / norm.sqrt()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs only with MNEMOTECA_TEXT_DIR pointing at verified model files.
    #[test]
    fn related_passages_score_higher_than_unrelated_ones() {
        let Ok(dir) = std::env::var("MNEMOTECA_TEXT_DIR") else {
            eprintln!("skipping: MNEMOTECA_TEXT_DIR is not set");
            return;
        };
        let model = TextEmbedder::load(Path::new(&dir)).expect("text model must load");
        let q = model
            .embed_query("how much did I pay for the laptop")
            .unwrap();
        let docs = model
            .embed_batch(&[
                "Invoice: MacBook Air, total 1,299.00 EUR, paid by card".into(),
                "Recipe: slow-cooked lentil soup with cumin".into(),
            ])
            .unwrap();
        let sim = |d: &[f32]| q.iter().zip(d).map(|(a, b)| a * b).sum::<f32>();
        let (related, unrelated) = (sim(&docs[0]), sim(&docs[1]));
        eprintln!("related {related:.3} unrelated {unrelated:.3}");
        assert!(related > unrelated + 0.1);
        assert!(related >= crate::store::search::SEMANTIC_FLOOR);
        assert!(unrelated < crate::store::search::SEMANTIC_FLOOR);
        assert!(cosine_q8(&q, &quantize(&docs[0])) > 0.0);
    }

    #[test]
    fn quantisation_preserves_cosine_closely() {
        let a = normalise((0..384).map(|i| ((i * 7919) % 113) as f32 - 56.0).collect());
        let b = normalise(
            (0..384)
                .map(|i| ((i * 104729) % 97) as f32 - 48.0)
                .collect(),
        );
        let exact: f32 = a.iter().zip(&b).map(|(x, y)| x * y).sum();
        let approx = cosine_q8(&a, &quantize(&b));
        assert!((exact - approx).abs() < 0.01, "{exact} vs {approx}");
        assert!((cosine_q8(&a, &quantize(&a)) - 1.0).abs() < 0.01);
        assert_eq!(dequantize(&quantize(&a)).len(), 384);
        assert_eq!(cosine_q8(&a, &[0, 0]), 0.0);
    }
}

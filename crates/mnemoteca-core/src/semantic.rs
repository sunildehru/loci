//! Deterministic, model-free text sketching used to re-rank lexical hits.
//!
//! This is the upgrade seam of the engine: [`Embedder`] is the only thing the
//! store and UI know about. [`HashedEmbedder`] ships in v1 because it is fast,
//! offline, dependency-free and stable across machines. Swapping in an ONNX
//! sentence-transformer later means implementing this one trait.

pub const DIMS: usize = 384;

pub trait Embedder: Send + Sync {
    fn embed(&self, text: &str) -> Vec<f32>;
    fn name(&self) -> &'static str;
}

#[derive(Debug, Default, Clone, Copy)]
pub struct HashedEmbedder;

impl HashedEmbedder {
    pub fn new() -> Self {
        Self
    }
}

impl Embedder for HashedEmbedder {
    fn name(&self) -> &'static str {
        "hashed-384"
    }

    fn embed(&self, text: &str) -> Vec<f32> {
        let mut v = vec![0f32; DIMS];
        let tokens: Vec<String> = tokenize(text);
        for tok in &tokens {
            let h = fnv1a(tok.as_bytes()) % DIMS as u64;
            v[h as usize] += 1.0;
        }
        for pair in tokens.windows(2) {
            let mut joined = String::with_capacity(pair[0].len() + pair[1].len() + 1);
            joined.push_str(&pair[0]);
            joined.push('_');
            joined.push_str(&pair[1]);
            let h = fnv1a(joined.as_bytes()) % DIMS as u64;
            v[h as usize] += 0.55;
        }
        l2_normalise(&mut v);
        v
    }
}

fn tokenize(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            for lower in ch.to_lowercase() {
                cur.push(lower);
            }
        } else if !cur.is_empty() {
            if cur.len() > 1 {
                out.push(std::mem::take(&mut cur));
            } else {
                cur.clear();
            }
        }
    }
    if cur.len() > 1 {
        out.push(cur);
    }
    out
}

fn l2_normalise(v: &mut [f32]) {
    let norm: f32 = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm > f32::EPSILON {
        for x in v.iter_mut() {
            *x /= norm;
        }
    }
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in bytes {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

pub fn to_bytes(v: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(v.len() * 4);
    for f in v {
        out.extend_from_slice(&f.to_le_bytes());
    }
    out
}

pub fn from_bytes(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect()
}

/// Cosine similarity for already-normalised vectors, so it reduces to a dot product.
pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b.iter()).map(|(x, y)| x * y).sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn similar_texts_score_higher_than_unrelated() {
        let e = HashedEmbedder::new();
        let q = e.embed("outage prediction for home energy");
        let near = e.embed("predicting power outages at home with solar and battery");
        let far = e.embed("quantum chromodynamics lecture notes on gluon scattering");
        assert!(cosine(&q, &near) > cosine(&q, &far));
    }

    #[test]
    fn round_trips_through_bytes() {
        let e = HashedEmbedder::new();
        let v = e.embed("a library for your memory");
        let back = from_bytes(&to_bytes(&v));
        assert_eq!(v.len(), back.len());
        assert!((v[0] - back[0]).abs() < 1e-6);
    }

    #[test]
    fn empty_text_is_zero_vector() {
        let v = HashedEmbedder::new().embed("");
        assert!(v.iter().all(|x| *x == 0.0));
    }
}

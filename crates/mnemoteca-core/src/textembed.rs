//! Learned sentence embeddings for passages (optional model).
//!
//! Vectors are L2-normalised, then stored int8-quantised (one byte per
//! dimension plus a 4-byte scale), cutting a 384-d vector from 1,536 to 388
//! bytes so a brute-force scan over a large library stays fast.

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

    fn normalise(mut v: Vec<f32>) -> Vec<f32> {
        let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
        v.iter_mut().for_each(|x| *x /= n);
        v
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

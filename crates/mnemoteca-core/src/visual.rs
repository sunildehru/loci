//! Visual memory: CLIP embeddings that let a photo be found by what it shows.
//!
//! The image encoder turns a picture into a 512-dimensional vector; the text
//! encoder turns a query into the same space. Cosine similarity between the
//! two is what "a photo of a receipt" searches. Models are optional (~150 MB)
//! and only loaded when they have been downloaded.

use crate::models;
use image::{imageops::FilterType, DynamicImage, RgbImage};
use ort::session::{builder::GraphOptimizationLevel, Session};
use std::path::Path;
use std::sync::Mutex;
use tokenizers::{PaddingParams, PaddingStrategy, Tokenizer, TruncationParams};

const SIZE: u32 = 224;
const DIM: usize = 512;
const MEAN: [f32; 3] = [0.481_454_66, 0.457_827_5, 0.408_210_73];
const STD: [f32; 3] = [0.268_629_54, 0.261_302_6, 0.275_777_1];

pub struct Visual {
    vision: Mutex<Session>,
    text: Mutex<Session>,
    tokenizer: Tokenizer,
}

impl Visual {
    pub fn load(dir: &Path) -> Option<Self> {
        if !models::ready(dir, models::VISUAL) {
            return None;
        }
        let vision = session(&models::path_for(dir, &models::VISUAL[0]))?;
        let text = session(&models::path_for(dir, &models::VISUAL[1]))?;
        let mut tokenizer = Tokenizer::from_file(models::path_for(dir, &models::VISUAL[2])).ok()?;
        let pad = tokenizer.token_to_id("<|endoftext|>").unwrap_or(0);
        tokenizer
            .with_truncation(Some(TruncationParams {
                max_length: 77,
                ..Default::default()
            }))
            .ok()?;
        tokenizer.with_padding(Some(PaddingParams {
            strategy: PaddingStrategy::Fixed(77),
            pad_id: pad,
            pad_type_id: 0,
            pad_token: "<|endoftext|>".into(),
            ..Default::default()
        }));
        Some(Self {
            vision: Mutex::new(vision),
            text: Mutex::new(text),
            tokenizer,
        })
    }

    /// 512-d L2-normalised vector for a photo, honouring EXIF rotation.
    pub fn embed_image(&self, path: &Path) -> Option<Vec<f32>> {
        let img = image::open(path).ok()?;
        let orientation = crate::exif::read(path)
            .and_then(|e| e.orientation)
            .and_then(|o| image::metadata::Orientation::from_exif(o as u8))
            .unwrap_or(image::metadata::Orientation::NoTransforms);
        let mut img = img;
        img.apply_orientation(orientation);
        let rgb = to_rgb(&img);
        let square = center_square(&rgb, SIZE);
        let mut data = vec![0f32; 3 * (SIZE * SIZE) as usize];
        let plane = (SIZE * SIZE) as usize;
        for (x, y, px) in square.enumerate_pixels() {
            let i = y as usize * SIZE as usize + x as usize;
            for c in 0..3 {
                data[c * plane + i] = (px[c] as f32 / 255.0 - MEAN[c]) / STD[c];
            }
        }
        let mut session = self.vision.lock().ok()?;
        let outputs = session
            .run(ort::inputs!["pixel_values" => ort::value::Tensor::from_array(([1usize, 3, SIZE as usize, SIZE as usize], data)).ok()?])
            .ok()?;
        let (shape, values) = outputs[0].try_extract_tensor::<f32>().ok()?;
        if shape.last().copied()? as usize != DIM {
            return None;
        }
        Some(normalise(values.to_vec()))
    }

    /// 512-d vector for a phrase, in the same space as [`embed_image`].
    pub fn embed_text(&self, query: &str) -> Option<Vec<f32>> {
        let encoding = self.tokenizer.encode(query, true).ok()?;
        let ids: Vec<i64> = encoding.get_ids().iter().map(|&i| i as i64).collect();
        if ids.is_empty() {
            return None;
        }
        let mut session = self.text.lock().ok()?;
        let outputs = session
            .run(ort::inputs!["input_ids" => ort::value::Tensor::from_array(([1usize, ids.len()], ids)).ok()?])
            .ok()?;
        let (shape, values) = outputs[0].try_extract_tensor::<f32>().ok()?;
        if shape.last().copied()? as usize != DIM {
            return None;
        }
        Some(normalise(values.to_vec()))
    }
}

fn session(path: &Path) -> Option<Session> {
    // Each builder step returns its own error type; flatten them to text.
    let built = (|| -> std::result::Result<Session, String> {
        Session::builder(crate::ocr::paddle::environment())
            .map_err(|e| e.to_string())?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .map_err(|e| e.to_string())?
            .with_intra_threads(2)
            .map_err(|e| e.to_string())?
            .commit_from_file(path)
            .map_err(|e| e.to_string())
    })();
    match built {
        Ok(session) => Some(session),
        Err(error) => {
            tracing::warn!(model = %path.display(), %error, "could not load ONNX model");
            None
        }
    }
}

fn to_rgb(img: &DynamicImage) -> RgbImage {
    match img {
        DynamicImage::ImageRgb8(b) => b.clone(),
        other => other.to_rgb8(),
    }
}

/// Resize the short side to `size`, then crop the centre square.
fn center_square(img: &RgbImage, size: u32) -> RgbImage {
    let (w, h) = img.dimensions();
    let scale = size as f32 / w.min(h) as f32;
    let nw = (w as f32 * scale).round().max(size as f32) as u32;
    let nh = (h as f32 * scale).round().max(size as f32) as u32;
    let resized = image::imageops::resize(img, nw, nh, FilterType::Lanczos3);
    let x = (nw - size) / 2;
    let y = (nh - size) / 2;
    image::imageops::crop_imm(&resized, x, y, size, size).to_image()
}

fn normalise(mut v: Vec<f32>) -> Vec<f32> {
    let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm > 1e-6 {
        for x in &mut v {
            *x /= norm;
        }
    }
    v
}

pub fn to_bytes(v: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(v.len() * 4);
    for x in v {
        out.extend_from_slice(&x.to_le_bytes());
    }
    out
}

pub fn from_bytes(b: &[u8]) -> Vec<f32> {
    let (words, _) = b.as_chunks::<4>();
    words.iter().map(|w| f32::from_le_bytes(*w)).collect()
}

pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    #[test]
    fn vectors_round_trip_through_bytes() {
        let v = vec![0.5f32, -0.25, 0.125];
        assert_eq!(from_bytes(&to_bytes(&v)), v);
    }

    #[test]
    fn cosine_prefers_aligned_vectors() {
        let a = vec![1.0, 0.0];
        assert!((cosine(&a, &a) - 1.0).abs() < 1e-6);
        assert!(cosine(&a, &[0.0, 1.0]).abs() < 1e-6);
    }

    /// Runs only when `MNEMOTECA_CLIP_DIR` points at the three model files.
    #[test]
    fn matching_caption_scores_higher_than_unrelated_text() {
        let Ok(dir) = std::env::var("MNEMOTECA_CLIP_DIR") else {
            eprintln!("skipping: MNEMOTECA_CLIP_DIR not set");
            return;
        };
        let visual = Visual::load(Path::new(&dir)).expect("requested CLIP models must load");
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("receipt.png");
        render_receipt(&path);
        let img = visual.embed_image(&path).expect("image embedding");
        let good = visual.embed_text("a photo of a paper receipt").unwrap();
        let bad = visual.embed_text("a mountain landscape at sunset").unwrap();
        assert!(
            cosine(&img, &good) > cosine(&img, &bad),
            "receipt {} vs landscape {}",
            cosine(&img, &good),
            cosine(&img, &bad)
        );
    }

    pub(crate) fn render_receipt(path: &Path) {
        use ab_glyph::{Font, FontVec, PxScale, ScaleFont};
        let font_data = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/fixtures/fonts/Inter-Regular.otf"
        ))
        .expect("bundled Inter font");
        let font = FontVec::try_from_vec(font_data).unwrap();
        let scale = PxScale::from(18.0);
        let scaled = font.as_scaled(scale);
        let mut img = RgbImage::from_pixel(320, 420, image::Rgb([248, 246, 240]));
        let lines = [
            "NORTH STAR CAFE",
            "2x espresso   7.50",
            "1x croissant  4.25",
            "TOTAL        11.75",
            "Thank you!",
        ];
        for (row, line) in lines.iter().enumerate() {
            let mut x = 24f32;
            let y = 40.0 + row as f32 * 40.0;
            for ch in line.chars() {
                let id = font.glyph_id(ch);
                let glyph = id.with_scale_and_position(scale, ab_glyph::point(x, y));
                x += scaled.h_advance(id);
                if let Some(outlined) = font.outline_glyph(glyph) {
                    let b = outlined.px_bounds();
                    outlined.draw(|dx, dy, coverage| {
                        let px = b.min.x as i32 + dx as i32;
                        let py = b.min.y as i32 + dy as i32;
                        if px >= 0
                            && py >= 0
                            && (px as u32) < img.width()
                            && (py as u32) < img.height()
                        {
                            let bg = *img.get_pixel(px as u32, py as u32);
                            let color = bg.0.map(|v| {
                                (v as f32 * (1.0 - coverage) + 30.0 * coverage).round() as u8
                            });
                            img.put_pixel(px as u32, py as u32, image::Rgb(color));
                        }
                    });
                }
            }
        }
        img.save(path).unwrap();
    }
}

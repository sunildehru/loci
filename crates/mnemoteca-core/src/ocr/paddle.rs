//! PaddleOCR through ONNX Runtime: PP-OCRv4 mobile text detection and the
//! English PP-OCRv3 recognizer (~14 MB of models, downloaded on request).
//!
//! Detection produces a probability map; connected components of that map
//! become text boxes, which are un-clipped, cropped and passed to the
//! recognizer one line at a time. Decoding is greedy CTC.

use crate::models;
use image::{imageops::FilterType, RgbImage};
use ort::session::{builder::GraphOptimizationLevel, Session};
use std::path::Path;

const DET_LIMIT: u32 = 1280;
const DET_THRESHOLD: f32 = 0.3;
const MIN_AREA: usize = 12;
const UNCLIP: f32 = 1.6;
const REC_HEIGHT: u32 = 48;
const REC_MAX_WIDTH: u32 = 640;

/// The 95 printable characters the English recognizer was trained on,
/// in output order (index 0 of the logits is CTC blank).
const DICT: &str = "0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~!\"#$%&'()*+,-./ ";

const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
const STD: [f32; 3] = [0.229, 0.224, 0.225];

pub struct Paddle {
    det: Session,
    rec: Session,
}

impl Paddle {
    pub fn load(dir: &Path) -> Option<Self> {
        if !models::ready(dir, models::PADDLE) {
            return None;
        }
        let env = environment();
        let det = Session::builder(env)
            .ok()?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .ok()?
            .with_intra_threads(2)
            .ok()?
            .commit_from_file(models::path_for(dir, &models::PADDLE[0]))
            .ok()?;
        let rec = Session::builder(env)
            .ok()?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .ok()?
            .with_intra_threads(2)
            .ok()?
            .commit_from_file(models::path_for(dir, &models::PADDLE[1]))
            .ok()?;
        Some(Self { det, rec })
    }

    pub fn recognize(&mut self, path: &Path) -> Option<String> {
        let image = open_rgb(path)?;
        let boxes = self.detect(&image)?;
        if boxes.is_empty() {
            return None;
        }
        let mut lines = Vec::with_capacity(boxes.len());
        for b in boxes {
            if let Some(line) = self.read_line(&image, b) {
                lines.push(line);
            }
        }
        let text = lines.join("\n");
        (!text.trim().is_empty()).then_some(text)
    }

    /// Probability-map detection → list of boxes in original image pixels.
    fn detect(&mut self, image: &RgbImage) -> Option<Vec<[f32; 4]>> {
        let (w, h) = image.dimensions();
        let scale = (DET_LIMIT as f32 / w.max(h) as f32).min(1.0);
        let nw = (((w as f32 * scale) / 32.0).ceil() as u32 * 32).max(32);
        let nh = (((h as f32 * scale) / 32.0).ceil() as u32 * 32).max(32);
        let resized = image::imageops::resize(image, nw, nh, FilterType::Triangle);
        let input = tensor_from(&resized, &MEAN, &STD);
        let outputs = self
            .det
            .run(ort::inputs!["x" => ort::value::Tensor::from_array(([1usize, 3, nh as usize, nw as usize], input)).ok()?])
            .ok()?;
        let (shape, data) = outputs[0].try_extract_tensor::<f32>().ok()?;
        let mh = shape[2] as usize;
        let mw = shape[3] as usize;
        if data.len() < mh * mw {
            return None;
        }

        let sx = w as f32 / mw as f32;
        let sy = h as f32 / mh as f32;
        let mut boxes: Vec<[f32; 4]> = components(data, mw, mh)
            .into_iter()
            .map(|(x0, y0, x1, y1, area)| {
                let bw = (x1 - x0 + 1) as f32;
                let bh = (y1 - y0 + 1) as f32;
                let d = area as f32 * UNCLIP / (2.0 * (bw + bh));
                [
                    (x0 as f32 - d).max(0.0) * sx,
                    (y0 as f32 - d).max(0.0) * sy,
                    (x1 as f32 + d).min(mw as f32) * sx,
                    (y1 as f32 + d).min(mh as f32) * sy,
                ]
            })
            .collect();
        boxes.sort_by(|a, b| {
            let ay = (a[1] + a[3]) / 2.0;
            let by = (b[1] + b[3]) / 2.0;
            (ay as i32 / 12)
                .cmp(&(by as i32 / 12))
                .then(a[0].partial_cmp(&b[0]).unwrap_or(std::cmp::Ordering::Equal))
        });
        Some(boxes)
    }

    fn read_line(&mut self, image: &RgbImage, b: [f32; 4]) -> Option<String> {
        let (w, h) = image.dimensions();
        let x0 = b[0].floor().clamp(0.0, w as f32) as u32;
        let y0 = b[1].floor().clamp(0.0, h as f32) as u32;
        let x1 = b[2].ceil().clamp(0.0, w as f32) as u32;
        let y1 = b[3].ceil().clamp(0.0, h as f32) as u32;
        if x1 <= x0 + 2 || y1 <= y0 + 4 {
            return None;
        }
        let crop = image::imageops::crop_imm(image, x0, y0, x1 - x0, y1 - y0).to_image();
        let width = ((crop.width() as f32 * REC_HEIGHT as f32 / crop.height() as f32).round()
            as u32)
            .clamp(16, REC_MAX_WIDTH);
        let resized = image::imageops::resize(&crop, width, REC_HEIGHT, FilterType::Triangle);
        let input = tensor_from(&resized, &[0.5; 3], &[0.5; 3]);
        let outputs = self
            .rec
            .run(ort::inputs!["x" => ort::value::Tensor::from_array(([1usize, 3, REC_HEIGHT as usize, width as usize], input)).ok()?])
            .ok()?;
        let (shape, data) = outputs[0].try_extract_tensor::<f32>().ok()?;
        let steps = shape[1] as usize;
        let classes = *shape.get(2)? as usize;
        let (text, confidence) = ctc_decode(data, steps, classes)?;
        (confidence > 0.4 && !text.trim().is_empty()).then_some(text)
    }
}

/// One ONNX Runtime environment shared by every session in the process.
pub(crate) fn environment() -> &'static ort::environment::Environment {
    use std::sync::OnceLock;
    static ENV: OnceLock<ort::environment::Environment> = OnceLock::new();
    ENV.get_or_init(|| {
        ort::init()
            .with_name("mnemoteca")
            .build()
            .expect("ONNX Runtime environment")
    })
}

fn open_rgb(path: &Path) -> Option<RgbImage> {
    let mut img = image::open(path).ok()?;
    let orientation = crate::exif::read(path)
        .and_then(|e| e.orientation)
        .and_then(|o| image::metadata::Orientation::from_exif(o as u8))
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    img.apply_orientation(orientation);
    Some(img.to_rgb8())
}

fn tensor_from(img: &RgbImage, mean: &[f32; 3], std: &[f32; 3]) -> Vec<f32> {
    let (w, h) = img.dimensions();
    let mut out = vec![0f32; 3 * (w * h) as usize];
    let plane = (w * h) as usize;
    for (x, y, px) in img.enumerate_pixels() {
        let i = y as usize * w as usize + x as usize;
        for c in 0..3 {
            out[c * plane + i] = (px[c] as f32 / 255.0 - mean[c]) / std[c];
        }
    }
    out
}

/// 4-connected components of the thresholded probability map.
fn components(prob: &[f32], w: usize, h: usize) -> Vec<(usize, usize, usize, usize, usize)> {
    let mut seen = vec![false; w * h];
    let mut out = Vec::new();
    let mut stack: Vec<usize> = Vec::new();
    for start in 0..w * h {
        if seen[start] || prob[start] <= DET_THRESHOLD {
            continue;
        }
        seen[start] = true;
        stack.push(start);
        let (mut x0, mut y0, mut x1, mut y1, mut area) = (w, h, 0, 0, 0);
        while let Some(i) = stack.pop() {
            let x = i % w;
            let y = i / w;
            area += 1;
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x);
            y1 = y1.max(y);
            if x > 0 && !seen[i - 1] && prob[i - 1] > DET_THRESHOLD {
                seen[i - 1] = true;
                stack.push(i - 1);
            }
            if x + 1 < w && !seen[i + 1] && prob[i + 1] > DET_THRESHOLD {
                seen[i + 1] = true;
                stack.push(i + 1);
            }
            if y > 0 && !seen[i - w] && prob[i - w] > DET_THRESHOLD {
                seen[i - w] = true;
                stack.push(i - w);
            }
            if y + 1 < h && !seen[i + w] && prob[i + w] > DET_THRESHOLD {
                seen[i + w] = true;
                stack.push(i + w);
            }
        }
        if area >= MIN_AREA {
            out.push((x0, y0, x1, y1, area));
        }
    }
    out
}

/// Greedy CTC: keep the arg-max class of each step, collapse repeats and drop
/// blanks. Confidence is the mean probability of the kept characters.
fn ctc_decode(data: &[f32], steps: usize, classes: usize) -> Option<(String, f32)> {
    let dict: Vec<char> = DICT.chars().collect();
    let mut text = String::new();
    let mut conf = Vec::new();
    let mut prev = usize::MAX;
    for t in 0..steps {
        let row = &data[t * classes..(t + 1) * classes];
        let (best, prob) =
            row.iter().enumerate().fold(
                (0usize, -1f32),
                |(bi, bp), (i, &p)| {
                    if p > bp {
                        (i, p)
                    } else {
                        (bi, bp)
                    }
                },
            );
        if best != 0 && best != prev && best <= dict.len() {
            text.push(dict[best - 1]);
            conf.push(prob);
        }
        prev = best;
    }
    if conf.is_empty() {
        return None;
    }
    Some((text, conf.iter().sum::<f32>() / conf.len() as f32))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    #[test]
    fn dictionary_covers_the_model_classes() {
        // 95 characters + CTC blank = the 96 logits of the English model
        // (its exported tensor has one spare class).
        assert_eq!(DICT.chars().count(), 95);
        assert!(DICT.contains('A') && DICT.contains(' ') && DICT.contains('7'));
    }

    #[test]
    fn ctc_collapses_repeats_and_blanks() {
        // 3 steps, 4 classes: blank, '0', '1', '2'.
        let data = vec![
            0.0, 0.9, 0.05, 0.05, // '0'
            0.0, 0.8, 0.1, 0.1, // '0' again -> collapse
            0.9, 0.05, 0.05, 0.0, // blank
            0.0, 0.05, 0.9, 0.05, // '1'
        ];
        let (text, _) = ctc_decode(&data, 4, 4).unwrap();
        assert_eq!(text, "01");
    }

    #[test]
    fn components_find_two_blobs() {
        let mut prob = vec![0f32; 20 * 10];
        for y in 1..5 {
            for x in 1..5 {
                prob[y * 20 + x] = 0.9;
            }
        }
        for y in 6..9 {
            for x in 12..18 {
                prob[y * 20 + x] = 0.9;
            }
        }
        let found = components(&prob, 20, 10);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0], (1, 1, 4, 4, 16));
    }

    /// End-to-end check against the downloaded models. Runs only when
    /// `MNEMOTECA_PADDLE_DIR` points at a directory with both model files.
    #[test]
    fn reads_rendered_text_when_models_are_present() {
        let Ok(dir) = std::env::var("MNEMOTECA_PADDLE_DIR") else {
            eprintln!("skipping: MNEMOTECA_PADDLE_DIR not set");
            return;
        };
        let mut engine = Paddle::load(Path::new(&dir)).expect("requested Paddle models must load");
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sign.png");
        render_text(&path, "HELLO");
        let text = engine.recognize(&path).expect("recognized text");
        assert!(text.contains("HELLO"), "got {text:?}");
    }

    pub(crate) fn render_text(path: &Path, text: &str) {
        use ab_glyph::{Font, FontVec, PxScale, ScaleFont};
        let font_data = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/fixtures/fonts/Inter-SemiBold.otf"
        ))
        .expect("bundled Inter font");
        let font = FontVec::try_from_vec(font_data).unwrap();
        let scale = PxScale::from(72.0);
        let scaled = font.as_scaled(scale);
        let (mut w, mut h) = (20f32, 20f32);
        let mut glyphs = Vec::new();
        for ch in text.chars() {
            let id = font.glyph_id(ch);
            let glyph = id.with_scale_and_position(scale, ab_glyph::point(w, 90.0));
            w += scaled.h_advance(id);
            h = h.max(110.0);
            glyphs.push(glyph);
        }
        let mut img =
            RgbImage::from_pixel(w as u32 + 20, h as u32 + 10, image::Rgb([255, 255, 255]));
        for g in glyphs {
            if let Some(outlined) = font.outline_glyph(g) {
                let bounds = outlined.px_bounds();
                outlined.draw(|x, y, c| {
                    let px = bounds.min.x as i32 + x as i32;
                    let py = bounds.min.y as i32 + y as i32;
                    if px >= 0 && py >= 0 && (px as u32) < img.width() && (py as u32) < img.height()
                    {
                        let shade = (255.0 * (1.0 - c)).round() as u8;
                        img.put_pixel(px as u32, py as u32, image::Rgb([shade; 3]));
                    }
                });
            }
        }
        img.save(path).unwrap();
    }
}

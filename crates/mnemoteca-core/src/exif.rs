//! EXIF metadata: camera, lens, exposure, capture date and GPS.
//!
//! Photos carry a surprising amount of memory in their headers — when and
//! where a picture was taken, with what lens, at what exposure. Mnemoteca
//! keeps all of it so a photo stays findable even when OCR finds no text.

use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Gps {
    pub lat: f64,
    pub lon: f64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ExifData {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub camera: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lens: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub iso: Option<u32>,
    /// Human-formatted shutter speed, e.g. "1/250 s".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exposure: Option<String>,
    /// Human-formatted aperture, e.g. "f/2.8".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aperture: Option<String>,
    /// Human-formatted focal length, e.g. "35 mm".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focal: Option<String>,
    /// Capture time (DateTimeOriginal) as a Unix timestamp.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taken_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gps: Option<Gps>,
    /// EXIF orientation 1–8; values 5–8 swap width and height.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orientation: Option<u16>,
}

impl ExifData {
    pub fn is_empty(&self) -> bool {
        self == &ExifData::default()
    }

    /// Swap width/height for orientations that rotate by 90°.
    pub fn swaps_axes(&self) -> bool {
        matches!(self.orientation, Some(5..=8))
    }

    /// Everything worth searching for, joined for the card body.
    pub fn searchable(&self) -> String {
        let mut parts: Vec<String> = Vec::new();
        if let Some(c) = &self.camera {
            parts.push(c.clone());
        }
        if let Some(l) = &self.lens {
            parts.push(l.clone());
        }
        if let Some(e) = &self.exposure {
            parts.push(e.clone());
        }
        if let Some(a) = &self.aperture {
            parts.push(a.clone());
        }
        if let Some(f) = &self.focal {
            parts.push(f.clone());
        }
        parts.join(" · ")
    }
}

/// Read EXIF from any container kamadak-exif understands (JPEG, TIFF, HEIC,
/// PNG, WebP). Returns `None` when the file has no EXIF block.
pub fn read(path: &Path) -> Option<ExifData> {
    let file = std::fs::File::open(path).ok()?;
    let mut reader = std::io::BufReader::new(file);
    let exif = exif::Reader::new().read_from_container(&mut reader).ok()?;

    let mut data = ExifData::default();
    let make = text(&exif, exif::Tag::Make);
    let model = text(&exif, exif::Tag::Model);
    data.camera = match (make, model) {
        (Some(m), Some(n)) if n.to_ascii_lowercase().starts_with(&m.to_ascii_lowercase()) => {
            Some(n)
        }
        (Some(m), Some(n)) => Some(format!("{m} {n}")),
        (Some(m), None) => Some(m),
        (None, m) => m,
    };
    data.lens = text(&exif, exif::Tag::LensModel);
    data.iso = exif
        .get_field(exif::Tag::PhotographicSensitivity, exif::In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        .filter(|v| *v > 0);
    data.exposure = exif
        .get_field(exif::Tag::ExposureTime, exif::In::PRIMARY)
        .and_then(|f| match f.value {
            exif::Value::Rational(ref r) if !r.is_empty() => {
                let seconds = r[0].to_f64();
                if seconds > 0.0 && seconds < 1.0 {
                    Some(format!("1/{} s", (1.0 / seconds).round() as u32))
                } else if seconds > 0.0 {
                    Some(format!("{seconds:.1} s"))
                } else {
                    None
                }
            }
            _ => None,
        });
    data.aperture = exif
        .get_field(exif::Tag::FNumber, exif::In::PRIMARY)
        .and_then(|f| match f.value {
            exif::Value::Rational(ref r) if !r.is_empty() => {
                Some(format!("f/{:.1}", r[0].to_f64()))
            }
            _ => None,
        });
    data.focal = exif
        .get_field(exif::Tag::FocalLength, exif::In::PRIMARY)
        .and_then(|f| match f.value {
            exif::Value::Rational(ref r) if !r.is_empty() => {
                Some(format!("{:.0} mm", r[0].to_f64()))
            }
            _ => None,
        });
    data.taken_at = text(&exif, exif::Tag::DateTimeOriginal)
        .as_deref()
        .and_then(parse_exif_datetime);
    data.orientation = exif
        .get_field(exif::Tag::Orientation, exif::In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        .map(|v| v as u16)
        .filter(|v| (1..=8).contains(v));
    data.gps = gps(&exif);

    (!data.is_empty()).then_some(data)
}

fn text(exif: &exif::Exif, tag: exif::Tag) -> Option<String> {
    let field = exif.get_field(tag, exif::In::PRIMARY)?;
    let s = match &field.value {
        exif::Value::Ascii(values) => String::from_utf8_lossy(values.first()?)
            .trim_end_matches('\0')
            .to_string(),
        _ => field.display_value().with_unit(exif).to_string(),
    };
    let s = s.trim().trim_matches('"').trim().to_string();
    (!s.is_empty() && s != "0").then_some(s)
}

fn gps(exif: &exif::Exif) -> Option<Gps> {
    let lat = coord(exif, exif::Tag::GPSLatitude, exif::Tag::GPSLatitudeRef)?;
    let lon = coord(exif, exif::Tag::GPSLongitude, exif::Tag::GPSLongitudeRef)?;
    if !lat.is_finite() || !lon.is_finite() || lat.abs() > 90.0 || lon.abs() > 180.0 {
        return None;
    }
    Some(Gps { lat, lon })
}

fn coord(exif: &exif::Exif, value: exif::Tag, reference: exif::Tag) -> Option<f64> {
    let field = exif.get_field(value, exif::In::PRIMARY)?;
    let exif::Value::Rational(ref parts) = field.value else {
        return None;
    };
    if parts.len() < 3 {
        return None;
    }
    let deg = parts[0].to_f64();
    let min = parts[1].to_f64();
    let sec = parts[2].to_f64();
    if !deg.is_finite()
        || !min.is_finite()
        || !sec.is_finite()
        || deg < 0.0
        || !(0.0..60.0).contains(&min)
        || !(0.0..60.0).contains(&sec)
    {
        return None;
    }
    let mut out = deg + min / 60.0 + sec / 3600.0;
    let reference = text(exif, reference)?;
    if !["N", "S", "E", "W"]
        .iter()
        .any(|r| reference.eq_ignore_ascii_case(r))
    {
        return None;
    }
    if reference.eq_ignore_ascii_case("S") || reference.eq_ignore_ascii_case("W") {
        out = -out;
    }
    Some(out)
}

/// "2024:05:01 10:30:00" → Unix seconds (UTC).
fn parse_exif_datetime(raw: &str) -> Option<i64> {
    let raw = raw.trim();
    let bytes = raw.as_bytes();
    if bytes.len() < 19 {
        return None;
    }
    let year: i64 = raw.get(0..4)?.parse().ok()?;
    let month: i64 = raw.get(5..7)?.parse().ok()?;
    let day: i64 = raw.get(8..10)?.parse().ok()?;
    let hour: i64 = raw.get(11..13)?.parse().ok()?;
    let minute: i64 = raw.get(14..16)?.parse().ok()?;
    let second: i64 = raw.get(17..19)?.parse().ok()?;
    if !(1..=12).contains(&month)
        || !(0..=23).contains(&hour)
        || !(0..=59).contains(&minute)
        || !(0..=59).contains(&second)
    {
        return None;
    }
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let max_day = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    if !(1..=max_day).contains(&day) {
        return None;
    }
    let days = days_from_civil(year, month, day);
    Some(days * 86_400 + hour * 3600 + minute * 60 + second)
}

/// Howard Hinnant's civil-date algorithm, valid for any proleptic Gregorian date.
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_civil_dates_to_epoch() {
        assert_eq!(days_from_civil(1970, 1, 1), 0);
        assert_eq!(days_from_civil(2024, 5, 1), 19844);
        assert_eq!(
            parse_exif_datetime("2024:05:01 00:00:00"),
            Some(19844 * 86_400)
        );
        assert_eq!(
            parse_exif_datetime("2024:05:01 10:30:00"),
            Some(19844 * 86_400 + 37_800)
        );
    }

    #[test]
    fn rejects_garbage_dates() {
        assert_eq!(parse_exif_datetime("not a date"), None);
        assert_eq!(parse_exif_datetime("2024:13:01 00:00:00"), None);
        assert_eq!(parse_exif_datetime("2023:02:29 00:00:00"), None);
        assert_eq!(parse_exif_datetime("2024:04:31 00:00:00"), None);
        assert_eq!(parse_exif_datetime("2024:01:01 24:00:00"), None);
        assert_eq!(parse_exif_datetime("2024:01:01 00:60:00"), None);
        assert!(parse_exif_datetime("2024:02:29 00:00:00").is_some());
    }

    #[test]
    fn reads_camera_and_date_from_a_real_jpeg() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("shot.jpg");
        let img = image::RgbImage::from_pixel(32, 24, image::Rgb([180, 140, 90]));
        img.save(&path).unwrap();

        let mut meta = little_exif::metadata::Metadata::new();
        meta.set_tag(little_exif::exif_tag::ExifTag::Make("Canon".to_string()));
        meta.set_tag(little_exif::exif_tag::ExifTag::Model("EOS R6".to_string()));
        meta.set_tag(little_exif::exif_tag::ExifTag::LensModel(
            "RF 35mm F1.8".to_string(),
        ));
        meta.set_tag(little_exif::exif_tag::ExifTag::DateTimeOriginal(
            "2024:05:01 10:30:00".to_string(),
        ));
        meta.set_tag(little_exif::exif_tag::ExifTag::ISO(vec![400]));
        meta.write_to_file(&path).unwrap();

        let data = read(&path).expect("exif");
        assert_eq!(data.camera.as_deref(), Some("Canon EOS R6"));
        assert_eq!(data.lens.as_deref(), Some("RF 35mm F1.8"));
        assert_eq!(data.iso, Some(400));
        assert_eq!(data.taken_at, Some(19844 * 86_400 + 37_800));
        assert!(data.searchable().contains("Canon EOS R6"));
    }

    #[test]
    fn plain_image_has_no_exif() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("plain.png");
        image::RgbImage::from_pixel(8, 8, image::Rgb([0, 0, 0]))
            .save(&path)
            .unwrap();
        assert!(read(&path).is_none());
    }

    #[test]
    fn rotated_photos_swap_axes() {
        let data = ExifData {
            orientation: Some(6),
            ..Default::default()
        };
        assert!(data.swaps_axes());
        assert!(!ExifData::default().swaps_axes());
    }
}

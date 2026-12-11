//! Scanned-PDF support: image-only PDFs built in memory with lopdf.

use super::*;

/// A one-page PDF whose only content is `jpeg` drawn full-page.
fn image_pdf(path: &Path, jpeg: Vec<u8>, w: i64, h: i64) {
    use lopdf::content::{Content, Operation};
    use lopdf::{dictionary, Document, Object, Stream};
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let image = Stream::new(
        dictionary! {
            "Type" => "XObject", "Subtype" => "Image", "Width" => w, "Height" => h,
            "ColorSpace" => "DeviceRGB", "BitsPerComponent" => 8, "Filter" => "DCTDecode",
        },
        jpeg,
    );
    let image_id = doc.add_object(image);
    let content = Content {
        operations: vec![
            Operation::new("q", vec![]),
            Operation::new(
                "cm",
                vec![w.into(), 0.into(), 0.into(), h.into(), 0.into(), 0.into()],
            ),
            Operation::new("Do", vec![Object::Name(b"Im0".to_vec())]),
            Operation::new("Q", vec![]),
        ],
    };
    let content_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));
    let page_id = doc.add_object(dictionary! {
        "Type" => "Page", "Parent" => pages_id, "Contents" => content_id,
        "MediaBox" => vec![0.into(), 0.into(), w.into(), h.into()],
        "Resources" => dictionary! { "XObject" => dictionary! { "Im0" => image_id } },
    });
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages", "Kids" => vec![page_id.into()], "Count" => 1,
        }),
    );
    let catalog_id = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
    doc.trailer.set("Root", catalog_id);
    doc.save(path).unwrap();
}

fn jpeg_of(img: &image::RgbImage) -> Vec<u8> {
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Jpeg).unwrap();
    out.into_inner()
}

#[test]
fn page_images_are_pulled_out_of_an_image_only_pdf_and_cleaned_up() {
    let dir = tempfile::tempdir().unwrap();
    let pdf = dir.path().join("scan.pdf");
    let page = image::RgbImage::from_pixel(600, 800, image::Rgb([250, 250, 250]));
    image_pdf(&pdf, jpeg_of(&page), 600, 800);

    let images = pdf_page_images(&pdf, 10).unwrap();
    assert_eq!(images.len(), 1);
    let kept = images[0].path().to_path_buf();
    assert_eq!(image::image_dimensions(&kept).unwrap(), (600, 800));
    drop(images);
    assert!(!kept.exists(), "temporary page image must be removed");

    // Without any OCR engine the PDF is still flagged as a scan.
    let extracted = extract(&pdf, Format::Pdf, &Ocr::disabled()).unwrap();
    assert_eq!(extracted.meta.scanned, Some(true));
    assert!(extracted.text.is_none());
}

/// End to end with real recognition (MNEMOTECA_PADDLE_DIR).
#[test]
fn scanned_pdf_text_is_recognised_when_ocr_is_available() {
    let Ok(models) = std::env::var("MNEMOTECA_PADDLE_DIR") else {
        eprintln!("skipping: MNEMOTECA_PADDLE_DIR not set");
        return;
    };
    let dir = tempfile::tempdir().unwrap();
    let word = dir.path().join("word.png");
    crate::ocr::paddle::tests::render_text(&word, "HELLO");
    let word = image::open(&word).unwrap().to_rgb8();
    let mut page = image::RgbImage::from_pixel(900, 600, image::Rgb([255, 255, 255]));
    image::imageops::overlay(&mut page, &word, 120, 220);
    let pdf = dir.path().join("scan.pdf");
    image_pdf(&pdf, jpeg_of(&page), 900, 600);

    let ocr = Ocr::new(Path::new(&models));
    let extracted = extract(&pdf, Format::Pdf, &ocr).unwrap();
    let text = extracted.text.unwrap_or_default();
    eprintln!("engine {:?}: {text:?}", extracted.meta.ocr_engine);
    assert!(text.contains("HELLO"), "got {text:?}");
    assert!(text.starts_with("[page 1]"));
    assert_eq!(extracted.meta.ocr, Some(true));
}

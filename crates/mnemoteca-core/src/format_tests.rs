//! Readers added in 0.4: email, notebooks, calamine workbooks, ZIP members.

use super::*;
use std::io::Write;

fn ocr() -> Ocr {
    Ocr::disabled()
}

#[test]
fn email_headers_body_and_attachment_names() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("quote.eml");
    std::fs::write(
        &path,
        "From: Ana Costa <ana@example.com>\r\nTo: me@example.com\r\nSubject: Roof quote\r\n\
Date: Tue, 3 Mar 2026 10:00:00 +0000\r\nMIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"b\"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\n\
Solar panels installed for 4,200 EUR.\r\n--b\r\nContent-Type: application/pdf\r\n\
Content-Disposition: attachment; filename=\"quote.pdf\"\r\n\r\nJVBERi0=\r\n--b--\r\n",
    )
    .unwrap();
    assert_eq!(classify(&path), Format::Email);
    let e = extract(&path, Format::Email, &ocr()).unwrap();
    let text = e.text.unwrap();
    assert!(text.starts_with("# Roof quote"), "{text}");
    assert!(text.contains("Ana Costa <ana@example.com>"));
    assert!(text.contains("4,200 EUR"));
    assert!(text.contains("Attachments: quote.pdf"));
    assert_eq!(e.meta.author.as_deref(), Some("Ana Costa"));
    assert_eq!(e.meta.taken_at, Some(1_772_532_000));
}

#[test]
fn notebook_cells_and_text_outputs_but_not_images() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("analysis.ipynb");
    std::fs::write(
        &path,
        r##"{"cells":[
            {"cell_type":"markdown","source":["# Churn study\n","Monthly cohorts."]},
            {"cell_type":"code","source":"print(model.score)","outputs":[
                {"output_type":"stream","text":["0.873\n"]},
                {"output_type":"display_data","data":{"image/png":"iVBORw0KGgo=","text/plain":["<Figure>"]}}
            ]}
        ],"nbformat":4}"##,
    )
    .unwrap();
    let e = extract(&path, Format::Notebook, &ocr()).unwrap();
    let text = e.text.unwrap();
    assert!(text.contains("# Churn study") && text.contains("print(model.score)"));
    assert!(text.contains("0.873") && text.contains("<Figure>"));
    assert!(!text.contains("iVBORw0KGgo"));
    assert_eq!(e.meta.entries, Some(2));
    assert_eq!(classify(&path).category(), Category::Code);
}

#[test]
fn zip_members_are_read_within_bounds() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("bundle.zip");
    {
        let file = std::fs::File::create(&path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let opts: zip::write::SimpleFileOptions = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        zip.start_file("notes/plan.md", opts).unwrap();
        zip.write_all(b"# Plan\n\nmigrate the greenhouse sensors")
            .unwrap();
        zip.start_file("page.html", opts).unwrap();
        zip.write_all(b"<p>hello <b>world</b></p>").unwrap();
        zip.start_file("photo.jpg", opts).unwrap();
        zip.write_all(&[0xFF, 0xD8, 0xFF, 0x00]).unwrap();
        // A highly compressible member bigger than the per-member cap.
        zip.start_file("huge.txt", opts).unwrap();
        zip.write_all(&vec![b'a'; (ZIP_MEMBER_MAX + 10) as usize])
            .unwrap();
        zip.finish().unwrap();
    }
    let e = extract(&path, Format::Archive, &ocr()).unwrap();
    let text = e.text.unwrap();
    assert!(text.contains("greenhouse sensors"));
    assert!(text.contains("hello world"));
    assert!(text.contains("huge.txt"), "names are still listed");
    assert!(
        text.len() < 100_000,
        "oversized member must not be inflated"
    );
    assert_eq!(e.meta.entries, Some(4));
    assert_eq!(e.meta.pages, Some(2));
}

#[test]
fn unreadable_workbooks_become_a_note_not_an_error() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.xls");
    std::fs::write(&path, b"not really a spreadsheet").unwrap();
    assert_eq!(classify(&path), Format::Workbook);
    let e = extract(&path, Format::Workbook, &ocr()).unwrap();
    assert!(e.text.is_none());
    assert!(e.note.unwrap().contains("could not be read"));
}

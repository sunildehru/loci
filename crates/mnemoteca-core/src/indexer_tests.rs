use super::*;
use crate::store::ShelfRules;

fn library(dir: &Path) -> (Store, Shelf) {
    let store = Store::in_memory().unwrap();
    let id = store.add_shelf("T", dir.to_str().unwrap()).unwrap();
    let shelf = store.shelf(id).unwrap().unwrap();
    (store, shelf)
}

fn scan(store: &Store, shelf: &Shelf, pipeline: Pipeline<'_>) -> IndexReport {
    index_shelf(store, shelf, &AtomicBool::new(false), pipeline, |_| {}).unwrap()
}

#[test]
fn oversized_observed_file_is_not_forgotten() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("note.txt");
    std::fs::write(&path, "original content").unwrap();
    let (store, shelf) = library(dir.path());
    scan(&store, &shelf, Pipeline::new(&Ocr::disabled()));
    std::fs::File::create(&path)
        .unwrap()
        .set_len(extract::MAX_BYTES + 1)
        .unwrap();
    let report = scan(&store, &shelf, Pipeline::new(&Ocr::disabled()));
    assert_eq!(report.skipped, 1);
    assert_eq!(report.removed, 0);
    assert_eq!(store.stats().unwrap().cards, 1);
}

#[test]
fn replacing_photo_clears_exif_and_searchable_camera() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("photo.jpg");
    image::RgbImage::from_pixel(32, 24, image::Rgb([80, 100, 120]))
        .save(&path)
        .unwrap();
    let mut metadata = little_exif::metadata::Metadata::new();
    metadata.set_tag(little_exif::exif_tag::ExifTag::Make(
        "Obsoletecamera".into(),
    ));
    metadata.set_tag(little_exif::exif_tag::ExifTag::Orientation(vec![6]));
    metadata.write_to_file(&path).unwrap();
    let (store, shelf) = library(dir.path());
    scan(&store, &shelf, Pipeline::new(&Ocr::disabled()));
    let id = store.recent(1).unwrap()[0].id;
    let before: extract::Meta =
        serde_json::from_str(&store.card(id).unwrap().unwrap().card.meta).unwrap();
    assert_eq!((before.width, before.height), (Some(24), Some(32)));
    assert_eq!(store.search("Obsoletecamera", 10).unwrap().len(), 1);
    image::RgbImage::from_pixel(40, 30, image::Rgb([180, 140, 90]))
        .save(&path)
        .unwrap();
    scan(&store, &shelf, Pipeline::new(&Ocr::disabled()));
    let after: extract::Meta =
        serde_json::from_str(&store.card(id).unwrap().unwrap().card.meta).unwrap();
    assert!(after.camera.is_none());
    assert_eq!((after.width, after.height), (Some(40), Some(30)));
    assert!(store.search("Obsoletecamera", 10).unwrap().is_empty());
}

#[test]
fn unchanged_image_gains_ocr_after_enabling_and_loses_it_after_disabling() {
    let Ok(models) = std::env::var("MNEMOTECA_PADDLE_DIR") else {
        return;
    };
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sign.png");
    crate::ocr::paddle::tests::render_text(&path, "HELLO");
    let (store, shelf) = library(dir.path());
    let disabled = Ocr::disabled();
    scan(&store, &shelf, Pipeline::new(&disabled));
    let id = store.recent(1).unwrap()[0].id;
    let modified = store.card(id).unwrap().unwrap().card.modified;
    assert!(store.search("HELLO", 10).unwrap().is_empty());
    let ocr = Ocr::new(models);
    assert!(ocr.engines().contains(&crate::ocr::Engine::Paddle));
    let report = scan(&store, &shelf, Pipeline::new(&ocr));
    assert_eq!(report.updated, 1);
    let detail = store.card(id).unwrap().unwrap();
    assert_eq!(detail.card.modified, modified);
    let meta: extract::Meta = serde_json::from_str(&detail.card.meta).unwrap();
    assert_eq!(meta.ocr, Some(true));
    // The first engine in the tier order reads it: the native OS engine on
    // macOS/Windows, Paddle on Linux.
    assert_eq!(meta.ocr_engine.as_deref(), Some(ocr.engines()[0].as_str()));
    assert_eq!(store.search("HELLO", 10).unwrap().len(), 1);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&ocr)).skipped, 1);
    scan(&store, &shelf, Pipeline::new(&disabled));
    assert!(store.search("HELLO", 10).unwrap().is_empty());
    let meta: extract::Meta =
        serde_json::from_str(&store.card(id).unwrap().unwrap().card.meta).unwrap();
    assert_eq!(meta.ocr, Some(false));
    assert!(meta.ocr_engine.is_none());
}

#[test]
fn real_visual_embedding_is_invalidated_when_photo_is_replaced() {
    let Ok(models) = std::env::var("MNEMOTECA_CLIP_DIR") else {
        return;
    };
    let visual = Visual::load(Path::new(&models)).expect("CLIP models must load");
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("receipt.png");
    crate::visual::tests::render_receipt(&path);
    let (store, shelf) = library(dir.path());
    let disabled = Ocr::disabled();
    let report = scan(
        &store,
        &shelf,
        Pipeline::new(&disabled).with_visual(&visual),
    );
    assert_eq!(report.embedded, 1);
    let id = store.recent(1).unwrap()[0].id;
    let query = visual.embed_text("a photo of a paper receipt").unwrap();
    assert_eq!(store.visual_search(&query, 10).unwrap()[0].card_id, id);
    assert!(store
        .card(id)
        .unwrap()
        .unwrap()
        .card
        .meta
        .contains("\"visual\":true"));
    let repeat = scan(
        &store,
        &shelf,
        Pipeline::new(&disabled).with_visual(&visual),
    );
    assert_eq!((repeat.updated, repeat.skipped, repeat.embedded), (0, 1, 0));
    assert!(store.has_visual(id).unwrap());
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
    assert!(!store.has_visual(id).unwrap());
    assert_eq!(
        scan(
            &store,
            &shelf,
            Pipeline::new(&disabled).with_visual(&visual)
        )
        .embedded,
        1
    );
    std::fs::write(&path, b"not an image any more").unwrap();
    let report = scan(
        &store,
        &shelf,
        Pipeline::new(&disabled).with_visual(&visual),
    );
    assert_eq!(report.updated, 1);
    assert_eq!(report.embedded, 0);
    assert!(!store.has_visual(id).unwrap());
    assert!(store.visual_search(&query, 10).unwrap().is_empty());
    assert!(!store
        .card(id)
        .unwrap()
        .unwrap()
        .card
        .meta
        .contains("visual"));
    let retry = scan(
        &store,
        &shelf,
        Pipeline::new(&disabled).with_visual(&visual),
    );
    assert_eq!((retry.updated, retry.skipped, retry.embedded), (1, 0, 0));
}

#[test]
fn unchanged_files_skip_without_rebuilding_chunks() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("note.txt"), "stable searchable content").unwrap();
    image::RgbImage::from_pixel(32, 24, image::Rgb([80, 100, 120]))
        .save(dir.path().join("photo.png"))
        .unwrap();
    let (store, shelf) = library(dir.path());
    let disabled = Ocr::disabled();
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).indexed, 2);
    let chunk = store.search("stable", 1).unwrap()[0].chunk_id;
    let report = scan(&store, &shelf, Pipeline::new(&disabled));
    assert_eq!((report.indexed, report.updated, report.skipped), (0, 0, 2));
    assert_eq!(store.search("stable", 1).unwrap()[0].chunk_id, chunk);
}

#[test]
fn same_size_subsecond_change_and_size_change_reprocess() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("note.txt");
    let set_time = |nanos| {
        let time = std::time::UNIX_EPOCH + std::time::Duration::new(1_700_000_000, nanos);
        std::fs::File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_times(std::fs::FileTimes::new().set_modified(time))
            .unwrap();
    };
    std::fs::write(&path, "alpha content").unwrap();
    set_time(100);
    let (store, shelf) = library(dir.path());
    let disabled = Ocr::disabled();
    scan(&store, &shelf, Pipeline::new(&disabled));
    std::fs::write(&path, "bravo content").unwrap();
    set_time(200);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
    assert!(store.search("alpha", 1).unwrap().is_empty());
    assert_eq!(store.search("bravo", 1).unwrap().len(), 1);
    std::fs::write(&path, "longer changed content").unwrap();
    set_time(200);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).skipped, 1);
}

#[test]
fn legacy_cards_and_direct_rewrites_are_not_certified_unchanged() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("note.txt");
    std::fs::write(&path, "real content").unwrap();
    let (store, shelf) = library(dir.path());
    let disabled = Ocr::disabled();
    let put_legacy = || {
        store
            .put_card(
                shelf.id,
                path.to_str().unwrap(),
                "Legacy",
                "txt",
                "doc",
                "{}",
                12,
                0,
                "stale content",
                &["stale content".into()],
            )
            .unwrap()
    };
    put_legacy();
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).skipped, 1);
    put_legacy();
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
    assert!(store.search("stale", 1).unwrap().is_empty());
}

#[test]
fn recognition_signatures_cover_every_engine_opt_out_and_model_version() {
    use crate::ocr::Engine;
    let enabled = Ocr::new("");
    let disabled = Ocr::disabled();
    let base = recognition_signature(Pipeline::new(&enabled), &[], &ShelfRules::default());
    assert_ne!(
        base,
        recognition_signature(Pipeline::new(&disabled), &[], &ShelfRules::default())
    );
    for engine in [
        Engine::AppleVision,
        Engine::WindowsMedia,
        Engine::Paddle,
        Engine::Tesseract,
    ] {
        assert_ne!(
            base,
            recognition_signature(Pipeline::new(&enabled), &[engine], &ShelfRules::default())
        );
    }
    assert_ne!(
        recognition_signature(
            Pipeline::new(&enabled),
            &[Engine::Paddle],
            &ShelfRules::default()
        ),
        recognition_signature(
            Pipeline::new(&enabled),
            &[Engine::Paddle, Engine::Tesseract],
            &ShelfRules::default()
        )
    );
    for file in crate::models::PADDLE.iter().chain(crate::models::VISUAL) {
        assert!(base.contains(file.sha256));
    }

    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("photo.png");
    image::RgbImage::from_pixel(32, 24, image::Rgb([80, 100, 120]))
        .save(&path)
        .unwrap();
    let (store, shelf) = library(dir.path());
    scan(&store, &shelf, Pipeline::new(&disabled));
    let card_id = store.recent(1).unwrap()[0].id;
    let meta = std::fs::metadata(&path).unwrap();
    store
        .put_index_fingerprint(
            card_id,
            meta.len() as i64,
            &modified_ns(&meta).unwrap(),
            "previous-model-set-version",
            false,
        )
        .unwrap();
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
}

#[test]
fn blank_ocr_is_retryable_but_opt_out_is_cacheable() {
    let Ok(models) = std::env::var("MNEMOTECA_PADDLE_DIR") else {
        return;
    };
    let dir = tempfile::tempdir().unwrap();
    image::RgbImage::from_pixel(128, 96, image::Rgb([255, 255, 255]))
        .save(dir.path().join("blank.png"))
        .unwrap();
    let (store, shelf) = library(dir.path());
    let ocr = Ocr::new(models);
    assert!(ocr.engines().contains(&crate::ocr::Engine::Paddle));
    scan(&store, &shelf, Pipeline::new(&ocr));
    let meta: extract::Meta = serde_json::from_str(&store.recent(1).unwrap()[0].meta).unwrap();
    assert_eq!(meta.ocr, Some(false));
    let report = scan(&store, &shelf, Pipeline::new(&ocr));
    assert_eq!(
        (report.updated, report.skipped),
        (1, 0),
        "a false blank must retry"
    );
    let disabled = Ocr::disabled();
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).updated, 1);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&disabled)).skipped, 1);
}

#[test]
fn recovering_models_invalidates_unchanged_image_with_same_facade() {
    let Ok(source) = std::env::var("MNEMOTECA_PADDLE_DIR") else {
        return;
    };
    let models = tempfile::tempdir().unwrap();
    let dir = tempfile::tempdir().unwrap();
    crate::ocr::paddle::tests::render_text(&dir.path().join("sign.png"), "HELLO");
    let (store, shelf) = library(dir.path());
    let ocr = Ocr::new(models.path());
    scan(&store, &shelf, Pipeline::new(&ocr));
    for file in crate::models::PADDLE {
        std::fs::copy(
            crate::models::path_for(Path::new(&source), file),
            crate::models::path_for(models.path(), file),
        )
        .unwrap();
    }
    assert_eq!(scan(&store, &shelf, Pipeline::new(&ocr)).updated, 1);
    assert_eq!(store.search("HELLO", 1).unwrap().len(), 1);
    assert_eq!(scan(&store, &shelf, Pipeline::new(&ocr)).skipped, 1);
}

/// End to end with the real text model (MNEMOTECA_TEXT_DIR): a query that
/// shares no words with the file is still answered, by the semantic channel.
#[test]
fn meaning_search_finds_files_without_shared_words() {
    let Ok(dir) = std::env::var("MNEMOTECA_TEXT_DIR") else {
        eprintln!("skipping: MNEMOTECA_TEXT_DIR is not set");
        return;
    };
    let model = crate::TextEmbedder::load(std::path::Path::new(&dir)).expect("text model");
    let shelf_dir = tempfile::tempdir().unwrap();
    std::fs::write(
        shelf_dir.path().join("invoice-0412.txt"),
        "Invoice 0412. MacBook Air 13-inch, total 1,299.00 EUR, settled by card.",
    )
    .unwrap();
    std::fs::write(
        shelf_dir.path().join("soup.txt"),
        "Slow-cooked lentil soup with cumin, carrots and a squeeze of lemon.",
    )
    .unwrap();
    let store = Store::in_memory().unwrap();
    store
        .add_shelf("T", shelf_dir.path().to_str().unwrap())
        .unwrap();
    let shelf = store.shelf(1).unwrap().unwrap();
    let report = index_shelf(
        &store,
        &shelf,
        &AtomicBool::new(false),
        Pipeline::new(&Ocr::disabled()).with_text(&model),
        |_| {},
    )
    .unwrap();
    assert_eq!(report.indexed, 2);
    assert_eq!(store.text_vector_counts().unwrap(), (2, 2));

    let query = "what did my computer cost";
    let qv = model.embed_query(query).unwrap();
    let result = store
        .search_full(
            query,
            crate::Vectors {
                text: Some(&qv),
                image: None,
            },
            10,
            None,
            None,
        )
        .unwrap();
    eprintln!(
        "{:?}",
        result
            .hits
            .iter()
            .map(|h| (&h.title, &h.channels))
            .collect::<Vec<_>>()
    );
    assert!(result.hits[0].title.starts_with("Invoice 0412"));
    assert!(result.hits[0].channels.contains(&"semantic".to_string()));
    assert!(result.hits.iter().all(|h| !h.title.contains("lentil")));
}

fn shelf_with(files: &[(&str, &str)]) -> (tempfile::TempDir, Store) {
    let dir = tempfile::tempdir().unwrap();
    for (name, body) in files {
        let path = dir.path().join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, body).unwrap();
    }
    let store = Store::in_memory().unwrap();
    store.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
    (dir, store)
}

fn index_all(store: &Store) -> IndexReport {
    let shelf = store.shelf(1).unwrap().unwrap();
    index_shelf(
        store,
        &shelf,
        &AtomicBool::new(false),
        Pipeline::new(&Ocr::disabled()),
        |_| {},
    )
    .unwrap()
}

#[test]
fn exclude_patterns_skip_files_and_whole_folders() {
    let (_dir, store) = shelf_with(&[
        ("keep.md", "keep"),
        ("debug.log", "noise"),
        ("deep/trace.log", "noise"),
        ("drafts/idea.md", "draft"),
        ("drafts/sub/more.md", "draft"),
    ]);
    store
        .set_shelf_rules(
            1,
            &ShelfRules {
                exclude: vec!["*.log".into(), "drafts/".into()],
                ..Default::default()
            },
        )
        .unwrap();
    let report = index_all(&store);
    assert_eq!(report.indexed, 1, "{:?}", report.errors);
    assert_eq!(store.recent(10).unwrap()[0].title, "keep");
}

#[test]
fn gitignore_is_honoured_unless_turned_off() {
    let (_dir, store) = shelf_with(&[
        (
            ".gitignore",
            "secret/
*.tmp
",
        ),
        ("note.md", "note"),
        ("cache.tmp", "tmp"),
        ("secret/key.md", "key"),
    ]);
    assert_eq!(index_all(&store).indexed, 1);
    store
        .set_shelf_rules(
            1,
            &ShelfRules {
                use_gitignore: false,
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(index_all(&store).indexed, 2);
}

#[test]
fn privacy_rules_strip_or_round_exif_before_indexing() {
    let mut meta = crate::extract::Meta {
        camera: Some("Canon EOS R6".into()),
        iso: Some(400),
        gps: Some(crate::exif::Gps {
            lat: 38.71234,
            lon: -9.13987,
        }),
        ..Default::default()
    };
    let mut rounded = meta.clone();
    crate::indexer::apply_privacy(
        &mut rounded,
        &ShelfRules {
            round_gps: true,
            ..Default::default()
        },
    );
    let gps = rounded.gps.unwrap();
    assert_eq!((gps.lat, gps.lon), (38.71, -9.14));
    assert_eq!(rounded.camera.as_deref(), Some("Canon EOS R6"));

    crate::indexer::apply_privacy(
        &mut meta,
        &ShelfRules {
            store_gps: false,
            store_camera: false,
            ..Default::default()
        },
    );
    assert!(meta.gps.is_none() && meta.camera.is_none() && meta.iso.is_none());
}

#[test]
fn changing_privacy_rules_changes_the_photo_fingerprint() {
    let ocr = Ocr::disabled();
    let a = recognition_signature(Pipeline::new(&ocr), &[], &ShelfRules::default());
    let b = recognition_signature(
        Pipeline::new(&ocr),
        &[],
        &ShelfRules {
            store_gps: false,
            ..Default::default()
        },
    );
    assert_ne!(a, b);
}

#[test]
fn a_renamed_file_keeps_its_card_tags_and_note() {
    let (dir, store) = shelf_with(&[(
        "draft.md",
        "# Plan

The greenhouse wiring plan.",
    )]);
    index_all(&store);
    let id = store.recent(1).unwrap()[0].id;
    store.set_tags(id, &["garden".into()]).unwrap();
    store.set_note(id, "Check with the electrician").unwrap();

    std::fs::create_dir(dir.path().join("final")).unwrap();
    std::fs::rename(
        dir.path().join("draft.md"),
        dir.path().join("final/plan.md"),
    )
    .unwrap();
    let report = index_all(&store);
    assert_eq!(report.moved, 1);
    assert_eq!(report.indexed, 0, "no new card");
    assert_eq!(report.removed, 0, "the old card was not deleted");
    let card = store.card(id).unwrap().unwrap().card;
    assert!(card.path.ends_with("plan.md"), "{}", card.path);
    assert_eq!(store.tags_for(id).unwrap(), ["garden"]);
    assert_eq!(
        store.note_for(id).unwrap().as_deref(),
        Some("Check with the electrician")
    );
}

#[test]
fn a_copy_is_a_new_card_not_a_move() {
    let (dir, store) = shelf_with(&[(
        "a.md",
        "# A

same words",
    )]);
    index_all(&store);
    std::fs::copy(dir.path().join("a.md"), dir.path().join("b.md")).unwrap();
    let report = index_all(&store);
    assert_eq!((report.moved, report.indexed), (0, 1));
}

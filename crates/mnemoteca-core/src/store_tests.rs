use super::*;

fn put(s: &Store, shelf: i64, path: &str, kind: &str, body: &str) -> i64 {
    s.put_card(
        shelf,
        path,
        path,
        "png",
        kind,
        "{}",
        10,
        1,
        body,
        &[body.into()],
    )
    .unwrap()
    .1
}

fn vector() -> Vec<f32> {
    let mut v = vec![0.0; 512];
    v[0] = 1.0;
    v
}

#[test]
fn refresh_replaces_fts_metadata_and_visual_vectors() {
    let s = Store::in_memory().unwrap();
    s.add_shelf("T", &crate::test_root()).unwrap();
    let id = put(&s, 1, "/tmp/image.png", "image", "obsoletecamera");
    s.put_visual(id, &vector()).unwrap();
    assert!(s.has_visual(id).unwrap());
    assert!(s
        .card(id)
        .unwrap()
        .unwrap()
        .card
        .meta
        .contains("\"visual\":true"));
    let (_, refreshed) = s
        .put_card(
            1,
            "/tmp/image.png",
            "new",
            "png",
            "image",
            r#"{"ocr":false,"visual":true}"#,
            11,
            2,
            "freshcamera",
            &["freshcamera".into()],
        )
        .unwrap();
    assert_eq!(refreshed, id);
    assert!(!s.has_visual(id).unwrap());
    assert_eq!(s.visual_count().unwrap(), 0);
    assert_eq!(s.cards_missing_visual(10).unwrap().len(), 1);
    assert!(!s.card(id).unwrap().unwrap().card.meta.contains("visual"));
    assert!(s.search("obsoletecamera", 10).unwrap().is_empty());
    assert_eq!(s.search("freshcamera", 10).unwrap().len(), 1);
    let fts_count: i64 = s
        .conn
        .query_row("SELECT COUNT(*) FROM chunks_fts", [], |r| r.get(0))
        .unwrap();
    assert_eq!(fts_count, 1);
    assert!(s.visual_search(&vector(), 10).unwrap().is_empty());
}

#[test]
fn failed_refresh_rolls_back_card_chunks_fts_and_visual() {
    let s = Store::in_memory().unwrap();
    s.add_shelf("T", &crate::test_root()).unwrap();
    let id = put(&s, 1, "/tmp/image.png", "image", "oldbody");
    s.put_visual(id, &vector()).unwrap();
    s.conn.execute_batch("CREATE TRIGGER fail_chunk BEFORE INSERT ON chunks BEGIN SELECT RAISE(ABORT, 'test failure'); END;").unwrap();
    assert!(s
        .put_card(
            1,
            "/tmp/image.png",
            "new",
            "png",
            "image",
            "{}",
            11,
            2,
            "newbody",
            &["newbody".into()]
        )
        .is_err());
    assert_eq!(s.card(id).unwrap().unwrap().body, "oldbody");
    assert!(s.has_visual(id).unwrap());
    assert_eq!(s.search("oldbody", 10).unwrap().len(), 1);
    assert!(s.search("newbody", 10).unwrap().is_empty());
}

#[test]
fn visual_insert_is_atomic_and_rejects_invalid_vectors() {
    let s = Store::in_memory().unwrap();
    s.add_shelf("T", &crate::test_root()).unwrap();
    let id = put(&s, 1, "/tmp/image.png", "image", "photo");
    for v in [vec![1.0; 2], vec![0.0; 512], vec![f32::NAN; 512]] {
        assert!(s.put_visual(id, &v).is_err());
    }
    s.conn.execute_batch("CREATE TRIGGER fail_meta BEFORE UPDATE ON cards BEGIN SELECT RAISE(ABORT, 'test failure'); END;").unwrap();
    assert!(s.put_visual(id, &vector()).is_err());
    assert!(!s.has_visual(id).unwrap());
    assert!(!s.card(id).unwrap().unwrap().card.meta.contains("visual"));
}

#[test]
fn scoped_search_filters_all_channels_before_candidate_limits() {
    let s = Store::in_memory().unwrap();
    let a = tempfile::tempdir().unwrap();
    let b = tempfile::tempdir().unwrap();
    s.add_shelf("A", a.path().to_str().unwrap()).unwrap();
    s.add_shelf("B", b.path().to_str().unwrap()).unwrap();
    for i in 0..80 {
        let id = put(
            &s,
            1,
            &format!("/tmp/outside{i}.png"),
            "image",
            "needle code::symbol",
        );
        s.put_visual(id, &vector()).unwrap();
    }
    let doc = put(&s, 2, "/tmp/wanted.md", "doc", "needle code::symbol");
    let photo = put(&s, 2, "/tmp/wanted.png", "image", "unrelated");
    s.put_visual(photo, &vector()).unwrap();
    assert_eq!(s.recent_for_shelf(1, 2).unwrap()[0].shelf_id, 2);
    for query in ["needle", "::"] {
        let hits = s
            .search_scoped(query, None, 1, Some(2), Some("doc"))
            .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].card_id, doc);
    }
    let hits = s
        .search_scoped(
            "nothing lexical",
            Some(&vector()),
            1,
            Some(2),
            Some("image"),
        )
        .unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].card_id, photo);
    assert!(s
        .search_scoped("nothing lexical", Some(&vector()), 1, Some(2), Some("doc"))
        .unwrap()
        .is_empty());
    assert_eq!(s.visual_search(&vector(), 1).unwrap().len(), 1);
}

#[test]
fn deletion_cascades_vectors_and_cleans_fts() {
    let s = Store::in_memory().unwrap();
    s.add_shelf("T", &crate::test_root()).unwrap();
    let id = put(&s, 1, "/tmp/image.png", "image", "photo");
    s.put_visual(id, &vector()).unwrap();
    assert_eq!(s.forget_missing(1, &[]).unwrap(), 1);
    assert_eq!(s.visual_count().unwrap(), 0);
    assert!(s.search("photo", 10).unwrap().is_empty());
}

#[test]
fn backfill_scope_is_applied_before_limit() {
    let s = Store::in_memory().unwrap();
    let a = tempfile::tempdir().unwrap();
    let b = tempfile::tempdir().unwrap();
    s.add_shelf("A", a.path().to_str().unwrap()).unwrap();
    s.add_shelf("B", b.path().to_str().unwrap()).unwrap();
    for i in 0..70 {
        put(&s, 1, &format!("/tmp/outside{i}.png"), "image", "photo");
    }
    let wanted = put(&s, 2, "/tmp/wanted.png", "image", "photo");
    put(&s, 2, "/tmp/document.md", "doc", "document");
    let cards = s.cards_missing_visual_scoped(1, Some(2)).unwrap();
    assert_eq!(cards.len(), 1);
    assert_eq!(cards[0].id, wanted);
    s.put_visual(wanted, &vector()).unwrap();
    assert!(s
        .cards_missing_visual_scoped(1, Some(2))
        .unwrap()
        .is_empty());
    assert_eq!(s.cards_missing_visual(1).unwrap().len(), 1);
}

#[test]
fn opening_legacy_library_cleans_ghost_fts_rows_even_if_ids_were_reused() {
    let s = Store::in_memory().unwrap();
    s.add_shelf("T", &crate::test_root()).unwrap();
    let id = put(&s, 1, "/tmp/photo.png", "image", "currentbody");
    let chunk_id: i64 = s
        .conn
        .query_row(
            "SELECT id FROM chunks WHERE card_id = ?1",
            params![id],
            |r| r.get(0),
        )
        .unwrap();
    s.conn
        .execute(
            "INSERT INTO chunks_fts(body, chunk_id, card_id) VALUES ('ghostbody', ?1, ?2)",
            params![chunk_id, id],
        )
        .unwrap();
    assert_eq!(s.search("ghostbody", 10).unwrap().len(), 1);
    s.migrate().unwrap();
    assert!(s.search("ghostbody", 10).unwrap().is_empty());
    assert_eq!(s.search("currentbody", 10).unwrap().len(), 1);
}

#[test]
fn migrations_record_the_schema_version_and_reopen_cleanly() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("library.db");
    {
        let s = Store::open(&db).unwrap();
        assert_eq!(s.schema_version().unwrap(), crate::store::SCHEMA_VERSION);
        s.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
    }
    let s = Store::open(&db).unwrap();
    assert_eq!(s.shelves().unwrap().len(), 1);
}

#[test]
fn refuses_a_library_from_a_newer_build() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("library.db");
    {
        let conn = rusqlite::Connection::open(&db).unwrap();
        conn.pragma_update(None, "user_version", 999).unwrap();
    }
    let error = Store::open(&db)
        .err()
        .expect("newer schema must be rejected");
    assert!(error.to_string().contains("newer version of Loci"));
}

#[test]
fn card_paths_resolve_only_inside_their_shelf() {
    let shelf = tempfile::tempdir().unwrap();
    let outside = tempfile::tempdir().unwrap();
    let inside_file = shelf.path().join("note.md");
    std::fs::write(&inside_file, "inside").unwrap();
    let outside_file = outside.path().join("secret.md");
    std::fs::write(&outside_file, "outside").unwrap();

    let s = Store::in_memory().unwrap();
    s.add_shelf("T", shelf.path().to_str().unwrap()).unwrap();
    let good = put(&s, 1, inside_file.to_str().unwrap(), "doc", "inside");
    // A card row pointing outside its shelf (e.g. a tampered database).
    let bad = put(&s, 1, outside_file.to_str().unwrap(), "doc", "outside");

    let resolved = s.card_path_in_shelf(good).unwrap();
    assert_eq!(resolved, std::fs::canonicalize(&inside_file).unwrap());
    assert!(s.card_path_in_shelf(bad).is_err());
    assert!(s.card_path_in_shelf(9999).is_err());
}

#[test]
fn removed_text_does_not_survive_in_the_database_file() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("library.db");
    let s = Store::open(&db).unwrap();
    s.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
    let id = put(&s, 1, "/x/secret.md", "doc", "zebracorn-passphrase-7731");
    s.compact().unwrap();
    let bytes = |p: &std::path::Path| std::fs::read(p).unwrap_or_default();
    let needle = b"zebracorn-passphrase-7731";
    let contains = |hay: &[u8]| hay.windows(needle.len()).any(|w| w == needle);
    assert!(contains(&bytes(&db)), "fixture text should be stored first");

    s.forget_card(id).unwrap();
    s.compact().unwrap();
    drop(s);
    let mut wal = db.clone().into_os_string();
    wal.push("-wal");
    assert!(
        !contains(&bytes(&db)),
        "forgotten text left in the main file"
    );
    assert!(
        !contains(&bytes(std::path::Path::new(&wal))),
        "left in the WAL"
    );
}

#[test]
fn backups_are_consistent_and_checked_before_restore() {
    let dir = tempfile::tempdir().unwrap();
    let s = Store::open(&dir.path().join("library.db")).unwrap();
    s.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
    put(&s, 1, "/x/a.md", "doc", "alpha");
    let dest = dir.path().join("backup.mnemoteca");
    s.backup_to(&dest).unwrap();
    assert!(
        s.backup_to(&dest).is_err(),
        "never overwrite an existing file"
    );
    assert_eq!(
        Store::inspect_backup(&dest).unwrap(),
        (crate::store::SCHEMA_VERSION, 1)
    );
    let junk = dir.path().join("junk.db");
    std::fs::write(&junk, b"definitely not sqlite").unwrap();
    assert!(Store::inspect_backup(&junk).is_err());
}

#[test]
fn reader_connections_can_suggest_answer_and_relate() {
    // Regression: these used to create a temp fts5vocab table, which a
    // query_only reader refuses ("attempt to write a readonly database").
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("library.db");
    let w = Store::open(&db).unwrap();
    w.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
    let a = put(
        &w,
        1,
        "/x/lease.md",
        "doc",
        "Monthly rent is 950 EUR, due on the first.",
    );
    put(&w, 1, "/x/bike.md", "doc", "Rent a bike for 10 EUR a day.");
    let r = Store::open_reader(&db).unwrap();
    let res = r
        .search_full("montly", Default::default(), 10, None, None)
        .unwrap();
    assert_eq!(res.suggestion.as_deref(), Some("monthly"));
    assert!(!r
        .answer("monthly rent", None, None, None)
        .unwrap()
        .sentences
        .is_empty());
    r.related(a, 5).unwrap();
}

#[cfg(windows)]
#[test]
fn shelf_paths_use_one_separator_style() {
    let dir = tempfile::tempdir().unwrap();
    let forward = dir.path().to_string_lossy().replace('\\', "/");
    let s = Store::in_memory().unwrap();
    s.add_shelf("T", &forward).unwrap();
    let stored = &s.shelves().unwrap()[0].path;
    assert!(!stored.contains('/'), "{stored}");
}

use super::*;
use crate::Store;

fn card(s: &Store, path: &str, kind: &str, meta: &str, size: i64, body: &str) -> i64 {
    s.put_card(
        1,
        path,
        &path.rsplit('/').next().unwrap().replace(['-', '_'], " "),
        path.rsplit('.').next().unwrap(),
        kind,
        meta,
        size,
        1_700_000_000,
        body,
        &[body.to_string()],
    )
    .unwrap()
    .1
}

fn library() -> Store {
    let s = Store::in_memory().unwrap();
    s.add_shelf("Work", &crate::test_root()).unwrap();
    card(
        &s,
        "/w/tax-receipt-2024.pdf",
        "pdf",
        "{}",
        90_000,
        "Tax receipt for 2024 office chair purchase",
    );
    card(
        &s,
        "/w/tax-guide.md",
        "doc",
        "{}",
        4_000,
        "A guide to filing tax returns and deductions",
    );
    card(
        &s,
        "/w/receipt-coffee.png",
        "image",
        r#"{"ocr":true,"taken_at":1717200000,"gps":{"lat":1.0,"lon":2.0}}"#,
        2_000_000,
        "Coffee receipt 4.50",
    );
    card(
        &s,
        "/w/solar-plan.md",
        "doc",
        "{}",
        3_000,
        "Solar battery storage plan draft for the roof",
    );
    card(
        &s,
        "/w/solar-final.md",
        "doc",
        "{}",
        3_000,
        "Solar battery storage final plan",
    );
    s
}

fn titles(r: &SearchResult) -> Vec<String> {
    r.hits.iter().map(|h| h.title.clone()).collect()
}

fn run(s: &Store, q: &str) -> SearchResult {
    s.search_full(q, Vectors::default(), 20, None, None)
        .unwrap()
}

#[test]
fn all_words_are_required_before_relaxing() {
    let s = library();
    let r = run(&s, "tax receipt");
    assert_eq!(titles(&r), ["tax receipt 2024.pdf"]);
    assert!(!r.relaxed);

    // No passage has both "tax" and "roof": fall back to any word.
    let r = run(&s, "tax roof");
    assert!(r.relaxed);
    assert!(r.hits.len() >= 3);
}

#[test]
fn phrases_and_exclusions() {
    let s = library();
    assert_eq!(titles(&run(&s, "\"storage plan\"")), ["solar plan.md"]);
    assert_eq!(titles(&run(&s, "solar -draft")), ["solar final.md"]);
}

#[test]
fn field_filters_narrow_every_channel() {
    let s = library();
    assert_eq!(
        titles(&run(&s, "receipt kind:image")),
        ["receipt coffee.png"]
    );
    assert_eq!(
        titles(&run(&s, "receipt ext:pdf")),
        ["tax receipt 2024.pdf"]
    );
    assert_eq!(titles(&run(&s, "receipt has:gps")), ["receipt coffee.png"]);
    assert_eq!(
        titles(&run(&s, "receipt size:>1mb")),
        ["receipt coffee.png"]
    );
    assert_eq!(
        titles(&run(&s, "receipt after:2024-06")),
        ["receipt coffee.png"]
    );
    assert!(run(&s, "receipt shelf:home").hits.is_empty());
    assert_eq!(run(&s, "receipt shelf:wo").hits.len(), 2);
    // The UI's type chip narrows a typed kind: filter, never widens it.
    let r = s
        .search_full(
            "receipt kind:pdf",
            Vectors::default(),
            20,
            None,
            Some("image"),
        )
        .unwrap();
    assert!(r.hits.is_empty());
}

#[test]
fn filters_alone_browse_newest_first() {
    let s = library();
    let r = run(&s, "kind:doc");
    assert_eq!(r.hits.len(), 3);
    assert!(r.hits.iter().all(|h| h.channels == ["filter"]));
}

#[test]
fn tags_and_notes_are_searchable() {
    let s = library();
    let id = card(&s, "/w/scan.png", "image", "{}", 10, "IMG 2041");
    s.set_tags(id, &["Reimburse".into()]).unwrap();
    s.set_note(id, "Paid by the client in March").unwrap();
    assert_eq!(titles(&run(&s, "tag:reimburse")), ["scan.png"]);
    let r = run(&s, "client march");
    assert_eq!(titles(&r), ["scan.png"]);
    assert!(r.hits[0].snippet.starts_with("Note:"));
    assert_eq!(titles(&run(&s, "has:notes")), ["scan.png"]);
}

#[test]
fn suggests_a_respelling_when_nothing_matches() {
    let s = library();
    let r = run(&s, "reciept");
    assert!(r.hits.is_empty());
    assert_eq!(r.suggestion.as_deref(), Some("receipt"));
    assert_eq!(run(&s, "receipt").suggestion, None);
}

#[test]
fn visual_results_need_a_real_match_and_fuse_with_text() {
    let s = library();
    let photo = card(&s, "/w/beach.png", "image", "{}", 10, "IMG 0001");
    let mut v = vec![0.0f32; 512];
    v[0] = 1.0;
    s.put_visual(photo, &v).unwrap();

    // Orthogonal query: below the floor, so no visual result at all.
    let mut unrelated = vec![0.0f32; 512];
    unrelated[1] = 1.0;
    let r = s
        .search_full(
            "ocean",
            Vectors {
                image: Some(&unrelated),
                text: None,
            },
            20,
            None,
            None,
        )
        .unwrap();
    assert!(r.hits.is_empty());

    let r = s
        .search_full(
            "ocean",
            Vectors {
                image: Some(&v),
                text: None,
            },
            20,
            None,
            None,
        )
        .unwrap();
    assert_eq!(titles(&r), ["beach.png"]);
    assert_eq!(r.hits[0].channels, ["visual"]);
    assert_eq!(r.hits[0].snippet, "Visually similar");
}

#[test]
fn a_card_found_by_two_channels_outranks_one_found_by_one() {
    let lists = vec![
        (
            "lexical",
            1.0,
            vec![cand(1), cand(2)], // 1 first, 2 second
        ),
        ("semantic", 1.0, vec![cand(2)]), // 2 also found semantically
    ];
    let hits = fuse(lists, 10);
    assert_eq!(hits[0].card_id, 2);
    assert_eq!(hits[0].channels, ["lexical", "semantic"]);
}

fn cand(id: i64) -> Candidate {
    Candidate {
        hit: Hit {
            card_id: id,
            chunk_id: id,
            title: id.to_string(),
            path: String::new(),
            ext: String::new(),
            kind: "doc".into(),
            snippet: String::new(),
            score: 0.0,
            shelf_id: 1,
            shelf_name: String::new(),
            channels: Vec::new(),
            more_passages: 0,
        },
    }
}

#[test]
fn edit_distance_counts_swaps_once() {
    assert_eq!(edit_distance("reciept", "receipt"), 1);
    assert_eq!(edit_distance("kitten", "sitting"), 3);
    assert_eq!(edit_distance("", "abc"), 3);
}

#[test]
fn the_vector_cache_sees_vectors_written_by_another_connection() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("library.db");
    let w = Store::open(&db).unwrap();
    w.add_shelf("T", dir.path().to_str().unwrap()).unwrap();
    let unit = |i: usize| {
        let mut v = vec![0.0f32; crate::textembed::DIM];
        v[i] = 1.0;
        v
    };
    let (_, a) = w
        .put_card(
            1,
            "/a.md",
            "Alpha",
            "md",
            "doc",
            "{}",
            1,
            1,
            "alpha",
            &["alpha".into()],
        )
        .unwrap();
    w.put_chunk_vectors(a, &[unit(0)]).unwrap();
    let r = Store::open_reader(&db).unwrap();
    let q = unit(1);
    let search = |s: &Store| {
        s.search_full(
            "zzz",
            Vectors {
                text: Some(&q),
                image: None,
            },
            10,
            None,
            None,
        )
        .unwrap()
        .hits
        .into_iter()
        .map(|h| h.title)
        .collect::<Vec<_>>()
    };
    assert!(
        search(&r).is_empty(),
        "nothing similar yet (and the cache is now warm)"
    );
    let (_, b) = w
        .put_card(
            1,
            "/b.md",
            "Beta",
            "md",
            "doc",
            "{}",
            1,
            1,
            "beta",
            &["beta".into()],
        )
        .unwrap();
    w.put_chunk_vectors(b, &[unit(1)]).unwrap();
    assert_eq!(
        search(&r),
        ["Beta"],
        "a stale cache would miss the new vector"
    );
}

#[test]
fn suggests_across_accents_like_the_index_matches_them() {
    let s = library();
    card(
        &s,
        "/w/jardin.md",
        "doc",
        "{}",
        10,
        "Los árboles del jardín necesitan poda en invierno.",
    );
    // The vocabulary stores "arboles"; a typo typed with its accent must still find it.
    let r = run(&s, "árbolse");
    assert!(r.hits.is_empty());
    assert_eq!(r.suggestion.as_deref(), Some("arboles"));
}

#[test]
fn one_result_per_file_counts_its_other_matching_passages() {
    let s = library();
    let passages: Vec<String> = vec![
        "The greenhouse fan runs at dawn.".into(),
        "Greenhouse humidity is logged hourly.".into(),
        "Nothing about plants here.".into(),
        "The greenhouse door sticks in winter.".into(),
    ];
    s.put_card(
        1,
        "/w/garden.md",
        "Garden log",
        "md",
        "doc",
        "{}",
        10,
        1,
        &passages.join("\n\n"),
        &passages,
    )
    .unwrap();
    let r = run(&s, "greenhouse");
    let hit = r
        .hits
        .iter()
        .find(|h| h.title == "Garden log")
        .expect("found");
    assert_eq!(r.hits.iter().filter(|h| h.title == "Garden log").count(), 1);
    assert_eq!(hit.more_passages, 2);
    let single = run(&s, "humidity");
    assert_eq!(
        single
            .hits
            .iter()
            .find(|h| h.title == "Garden log")
            .map(|h| h.more_passages),
        Some(0)
    );
}

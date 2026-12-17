//! Relevance harness: a small labelled corpus and queries, scored with mean
//! reciprocal rank (MRR) and recall@3. Lexical-only numbers gate CI; with
//! MNEMOTECA_TEXT_DIR set the semantic channel is measured too, and must
//! not make lexical-answerable queries worse.
//!
//! Run `cargo test relevance -- --nocapture` to print the per-query table.

use crate::indexer::{index_shelf, Pipeline};
use crate::{Ocr, Store, TextEmbedder, Vectors};
use std::sync::atomic::AtomicBool;

const CORPUS: &[(&str, &str)] = &[
    ("invoice-laptop.txt", "Invoice 0412. MacBook Air 13-inch, total 1,299.00 EUR, settled by card on 3 March."),
    ("invoice-chair.txt", "Invoice 0388. Ergonomic office chair, 349 EUR, delivered to the studio."),
    ("lease-flat.md", "# Apartment lease\n\nTenancy agreement for the flat on Rua Augusta, monthly rent 950 EUR, deposit two months."),
    ("insurance-car.md", "# Car insurance renewal\n\nPolicy number AX-22, comprehensive cover, premium due in June."),
    ("recipe-lentil.md", "# Lentil soup\n\nSlow-cooked lentils with cumin, carrots and lemon. Serves four."),
    ("recipe-bread.md", "# Sourdough loaf\n\nLevain, flour, water and salt. Bake at 240 degrees with steam."),
    ("trip-lisbon.md", "# Lisbon weekend\n\nTram 28, pastel de nata in Belém, sunset at the miradouro."),
    ("trip-kyoto.md", "# Kyoto itinerary\n\nFushimi Inari at dawn, Arashiyama bamboo grove, kaiseki dinner."),
    ("meeting-q3.md", "# Q3 planning meeting\n\nAgreed to ship the search rewrite before the October release. Owners: Ana, Rui."),
    ("meeting-retro.md", "# Sprint retrospective\n\nIndexing blocked search; fix the database lock. Too many flaky tests."),
    ("paper-attention.md", "# Attention is all you need\n\nThe transformer relies entirely on self-attention, dispensing with recurrence."),
    ("paper-bm25.md", "# Okapi BM25\n\nA probabilistic ranking function using term frequency saturation and length normalisation."),
    ("notes-rust.md", "# Rust ownership\n\nBorrowing rules: one mutable reference or many shared references, never both."),
    ("notes-sqlite.md", "# SQLite WAL mode\n\nWrite-ahead logging lets readers proceed concurrently with a single writer."),
    ("health-bloodwork.md", "# Blood test results\n\nCholesterol slightly high, vitamin D low. Retest in six months."),
    ("health-vaccine.md", "# Vaccination record\n\nTetanus booster given in 2023; hepatitis B series complete."),
    ("garden-tomatoes.md", "# Tomato planting\n\nSow indoors in March, transplant after the last frost, water at the base."),
    ("finance-budget.csv", "month,rent,food,transport\njanuary,950,410,60\nfebruary,950,385,72"),
    ("code-parser.rs", "fn parse_query(input: &str) -> Query { tokenize(input).fold(Query::default(), apply) }"),
    ("letter-reference.md", "# Reference letter\n\nI am pleased to recommend Maria for the senior designer position."),
];

/// (query, expected file, answerable lexically?)
const QUERIES: &[(&str, &str, bool)] = &[
    ("macbook invoice", "invoice-laptop.txt", true),
    ("office chair", "invoice-chair.txt", true),
    ("rent deposit", "lease-flat.md", true),
    ("insurance renewal", "insurance-car.md", true),
    ("lentil", "recipe-lentil.md", true),
    ("sourdough", "recipe-bread.md", true),
    ("tram 28", "trip-lisbon.md", true),
    ("bamboo grove", "trip-kyoto.md", true),
    ("october release", "meeting-q3.md", true),
    ("retrospective flaky tests", "meeting-retro.md", true),
    ("self-attention transformer", "paper-attention.md", true),
    ("ranking function", "paper-bm25.md", true),
    ("borrowing mutable", "notes-rust.md", true),
    ("write-ahead logging", "notes-sqlite.md", true),
    ("cholesterol", "health-bloodwork.md", true),
    ("tetanus", "health-vaccine.md", true),
    ("parse_query", "code-parser.rs", true),
    ("recommend maria", "letter-reference.md", true),
    ("predicting outages", "missing.md", false), // no such file: must not crash
    // Meaning-only queries: no shared words with the right file.
    ("what did my computer cost", "invoice-laptop.txt", false),
    ("where do I live and what do I pay", "lease-flat.md", false),
    ("vacation in Japan", "trip-kyoto.md", false),
    (
        "doctor said my vitamins are off",
        "health-bloodwork.md",
        false,
    ),
    ("growing vegetables", "garden-tomatoes.md", false),
    ("how much I spend each month", "finance-budget.csv", false),
];

struct Score {
    mrr: f64,
    recall3: f64,
    n: usize,
}

fn build() -> (tempfile::TempDir, Store) {
    let dir = tempfile::tempdir().unwrap();
    for (name, body) in CORPUS {
        std::fs::write(dir.path().join(name), body).unwrap();
    }
    let store = Store::in_memory().unwrap();
    store
        .add_shelf("Corpus", dir.path().to_str().unwrap())
        .unwrap();
    (dir, store)
}

fn evaluate(store: &Store, model: Option<&TextEmbedder>, lexical_only: bool) -> Score {
    let (mut rr, mut hit3, mut n) = (0.0, 0.0, 0usize);
    eprintln!("\n{:<40} {:<22} rank", "query", "expected");
    for (query, expected, lexical) in QUERIES {
        if lexical_only && !lexical {
            continue;
        }
        let qv = model.and_then(|m| m.embed_query(query));
        let vectors = Vectors {
            text: qv.as_deref(),
            image: None,
        };
        let hits = store
            .search_full(query, vectors, 10, None, None)
            .unwrap()
            .hits;
        if *expected == "missing.md" {
            continue;
        }
        n += 1;
        let rank = hits
            .iter()
            .position(|h| h.path.ends_with(expected))
            .map(|p| p + 1);
        if let Some(r) = rank {
            rr += 1.0 / r as f64;
            if r <= 3 {
                hit3 += 1.0;
            }
        }
        eprintln!(
            "{:<40} {:<22} {}",
            query,
            expected,
            rank.map_or("-".into(), |r| r.to_string())
        );
    }
    Score {
        mrr: rr / n as f64,
        recall3: hit3 / n as f64,
        n,
    }
}

#[test]
fn lexical_relevance_meets_the_bar() {
    let (_dir, store) = build();
    let shelf = store.shelf(1).unwrap().unwrap();
    index_shelf(
        &store,
        &shelf,
        &AtomicBool::new(false),
        Pipeline::new(&Ocr::disabled()),
        |_| {},
    )
    .unwrap();
    let s = evaluate(&store, None, true);
    eprintln!(
        "lexical: MRR {:.3}  recall@3 {:.3}  (n={})",
        s.mrr, s.recall3, s.n
    );
    assert!(s.mrr >= 0.9, "lexical MRR regressed to {:.3}", s.mrr);
    assert!(
        s.recall3 >= 0.95,
        "lexical recall@3 regressed to {:.3}",
        s.recall3
    );
}

#[test]
fn semantic_relevance_with_the_text_model() {
    let Ok(dir) = std::env::var("MNEMOTECA_TEXT_DIR") else {
        eprintln!("skipping: MNEMOTECA_TEXT_DIR is not set");
        return;
    };
    let model = TextEmbedder::load(std::path::Path::new(&dir)).expect("text model");
    let (_dir, store) = build();
    let shelf = store.shelf(1).unwrap().unwrap();
    index_shelf(
        &store,
        &shelf,
        &AtomicBool::new(false),
        Pipeline::new(&Ocr::disabled()).with_text(&model),
        |_| {},
    )
    .unwrap();
    let all = evaluate(&store, Some(&model), false);
    eprintln!(
        "hybrid (all): MRR {:.3}  recall@3 {:.3}  (n={})",
        all.mrr, all.recall3, all.n
    );
    let lexical = evaluate(&store, Some(&model), true);
    eprintln!("hybrid (lexical subset): MRR {:.3}", lexical.mrr);
    assert!(lexical.mrr >= 0.9, "semantic channel hurt lexical queries");
    assert!(all.recall3 >= 0.8, "meaning queries are not being answered");
}

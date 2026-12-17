//! Search latency on a synthetic library: `cargo bench --bench search`.
//! 5,000 cards / 20,000 passages with learned vectors, written to a temp
//! file database (WAL), like the app.

use criterion::{criterion_group, criterion_main, Criterion};
use mnemoteca_core::{Store, Vectors};

const WORDS: &[&str] = &[
    "invoice",
    "lease",
    "solar",
    "battery",
    "garden",
    "tomato",
    "kyoto",
    "lisbon",
    "receipt",
    "meeting",
    "budget",
    "insurance",
    "roof",
    "camera",
    "notebook",
    "cohort",
    "sensor",
    "rent",
];

fn library(dir: &std::path::Path) -> Store {
    let s = Store::open(&dir.join("bench.db")).unwrap();
    s.add_shelf("Bench", dir.to_str().unwrap()).unwrap();
    let mut seed = 7u64;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed
    };
    for i in 0..5_000 {
        let chunks: Vec<String> = (0..4)
            .map(|_| {
                (0..40)
                    .map(|_| WORDS[(next() % WORDS.len() as u64) as usize])
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .collect();
        let body = chunks.join("\n\n");
        let (_, id) = s
            .put_card(
                1,
                &format!("/bench/{i}.md"),
                &format!("note {i}"),
                "md",
                "doc",
                "{}",
                100,
                i,
                &body,
                &chunks,
            )
            .unwrap();
        let vectors: Vec<Vec<f32>> = (0..4)
            .map(|_| {
                let v: Vec<f32> = (0..384)
                    .map(|_| (next() % 2000) as f32 / 1000.0 - 1.0)
                    .collect();
                let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
                v.into_iter().map(|x| x / n).collect()
            })
            .collect();
        s.put_chunk_vectors(id, &vectors).unwrap();
    }
    s
}

fn bench(c: &mut Criterion) {
    let dir = tempfile::tempdir().unwrap();
    let s = library(dir.path());
    let q: Vec<f32> = {
        let v: Vec<f32> = (0..384)
            .map(|i| ((i * 37) % 100) as f32 / 50.0 - 1.0)
            .collect();
        let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
        v.into_iter().map(|x| x / n).collect()
    };
    let mut g = c.benchmark_group("search 5k cards / 20k passages");
    g.sample_size(20);
    g.bench_function("words: solar battery", |b| {
        b.iter(|| {
            s.search_full("solar battery", Vectors::default(), 40, None, None)
                .unwrap()
        })
    });
    g.bench_function("words + filters", |b| {
        b.iter(|| {
            s.search_full("invoice kind:doc -roof", Vectors::default(), 40, None, None)
                .unwrap()
        })
    });
    g.bench_function("words + meaning (20k vectors)", |b| {
        b.iter(|| {
            s.search_full(
                "solar battery",
                Vectors {
                    text: Some(&q),
                    image: None,
                },
                40,
                None,
                None,
            )
            .unwrap()
        })
    });
    g.finish();
}

criterion_group!(benches, bench);
criterion_main!(benches);

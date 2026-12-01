//! "More like this" and duplicate detection.

use super::search::{Vectors, SEMANTIC_FLOOR};
use super::{Hit, Store};
use crate::Result;
use rusqlite::params;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::Path;

/// Photos whose 64-bit dHash differs in at most this many bits look alike
/// (resized, recompressed, lightly edited copies).
pub const SIMILAR_BITS: u32 = 6;

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct DuplicateGroup {
    /// "identical" (same bytes) or "similar" (photos that look alike).
    pub kind: String,
    pub cards: Vec<crate::Card>,
    /// Bytes that removing all but one copy would free (identical only).
    pub reclaimable: i64,
}

pub fn file_sha256(path: &Path) -> Option<String> {
    let mut file = std::fs::File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => hasher.update(&buf[..n]),
            Err(_) => return None,
        }
    }
    Some(format!("{:x}", hasher.finalize()))
}

/// Difference hash: 9x8 grayscale, one bit per horizontal gradient sign.
pub fn dhash(path: &Path) -> Option<u64> {
    let img = image::open(path).ok()?;
    Some(dhash_image(&img))
}

pub fn dhash_image(img: &image::DynamicImage) -> u64 {
    let small = img
        .resize_exact(9, 8, image::imageops::FilterType::Triangle)
        .to_luma8();
    let mut hash = 0u64;
    for y in 0..8 {
        for x in 0..8 {
            let left = small.get_pixel(x, y)[0];
            let right = small.get_pixel(x + 1, y)[0];
            hash = (hash << 1) | u64::from(left > right);
        }
    }
    hash
}

impl Store {
    /// Cards like this one: by meaning when passages have learned vectors,
    /// by look for photos with CLIP vectors, otherwise by distinctive words.
    pub fn related(&self, card_id: i64, limit: usize) -> Result<Vec<Hit>> {
        let limit = limit.clamp(1, 50);
        if let Some(centroid) = self.text_centroid(card_id)? {
            let hits = self.nearest_passages(&centroid, card_id, limit)?;
            if !hits.is_empty() {
                return Ok(hits);
            }
        }
        if let Some(vec) = self.image_vector(card_id)? {
            let hits: Vec<Hit> = self
                .visual_search(&vec, limit + 1)?
                .into_iter()
                .filter(|h| h.card_id != card_id)
                .take(limit)
                .collect();
            if !hits.is_empty() {
                return Ok(hits);
            }
        }
        let words = self.distinctive_words(card_id, 8)?;
        if words.is_empty() {
            return Ok(Vec::new());
        }
        // Any of the card's most distinctive words, ranked by BM25.
        let query = words.join(" ");
        let hits = self
            .search_full(&query, Vectors::default(), limit + 1, None, None)?
            .hits
            .into_iter()
            .filter(|h| h.card_id != card_id)
            .take(limit)
            .collect();
        Ok(hits)
    }

    fn text_centroid(&self, card_id: i64) -> Result<Option<Vec<f32>>> {
        let mut stmt = self.conn.prepare(
            "SELECT v.vec FROM chunk_vectors v JOIN chunks ch ON ch.id = v.chunk_id
             WHERE ch.card_id = ?1",
        )?;
        let rows = stmt.query_map(params![card_id], |r| r.get::<_, Vec<u8>>(0))?;
        let mut sum = vec![0f32; crate::textembed::DIM];
        let mut n = 0;
        for blob in rows {
            let v = crate::textembed::dequantize(&blob?);
            if v.len() == sum.len() {
                sum.iter_mut().zip(&v).for_each(|(s, x)| *s += x);
                n += 1;
            }
        }
        if n == 0 {
            return Ok(None);
        }
        let norm = sum.iter().map(|x| x * x).sum::<f32>().sqrt();
        if norm == 0.0 {
            return Ok(None);
        }
        Ok(Some(sum.into_iter().map(|x| x / norm).collect()))
    }

    fn nearest_passages(&self, q: &[f32], exclude: i64, limit: usize) -> Result<Vec<Hit>> {
        let mut stmt = self.conn.prepare(
            "SELECT c.id, ch.id, c.title, c.path, c.ext, c.kind, s.id, s.name, ch.body, v.vec
             FROM chunk_vectors v
             JOIN chunks ch ON ch.id = v.chunk_id
             JOIN cards c ON c.id = ch.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE c.id != ?1",
        )?;
        let rows = stmt.query_map(params![exclude], |r| {
            let blob: Vec<u8> = r.get(9)?;
            let body: String = r.get(8)?;
            Ok((
                crate::textembed::cosine_q8(q, &blob),
                Hit {
                    card_id: r.get(0)?,
                    chunk_id: r.get(1)?,
                    title: r.get(2)?,
                    path: r.get(3)?,
                    ext: r.get(4)?,
                    kind: r.get(5)?,
                    shelf_id: r.get(6)?,
                    shelf_name: r.get(7)?,
                    snippet: crate::text::excerpt(&body, 180),
                    score: 0.0,
                    channels: vec!["semantic".into()],
                    more_passages: 0,
                },
            ))
        })?;
        let mut best: HashMap<i64, (f32, Hit)> = HashMap::new();
        for row in rows {
            let (sim, hit) = row?;
            // Slightly looser than search: "related" is a browse, not a query.
            if sim < SEMANTIC_FLOOR - 0.05 {
                continue;
            }
            match best.get(&hit.card_id) {
                Some((s, _)) if *s >= sim => {}
                _ => {
                    best.insert(hit.card_id, (sim, hit));
                }
            }
        }
        let mut out: Vec<(f32, Hit)> = best.into_values().collect();
        out.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        Ok(out
            .into_iter()
            .take(limit)
            .map(|(sim, mut h)| {
                h.score = f64::from(sim) * 100.0;
                h
            })
            .collect())
    }

    fn image_vector(&self, card_id: i64) -> Result<Option<Vec<f32>>> {
        use rusqlite::OptionalExtension;
        let blob: Option<Vec<u8>> = self
            .conn
            .query_row(
                "SELECT vec FROM image_vectors WHERE card_id = ?1",
                params![card_id],
                |r| r.get(0),
            )
            .optional()?;
        Ok(blob.map(|b| crate::visual::from_bytes(&b)))
    }

    /// The card's words that are rarest across the library.
    fn distinctive_words(&self, card_id: i64, n: usize) -> Result<Vec<String>> {
        use rusqlite::OptionalExtension;
        let body: Option<String> = self
            .conn
            .query_row(
                "SELECT title || ' ' || substr(body, 1, 4000) FROM cards WHERE id = ?1",
                params![card_id],
                |r| r.get(0),
            )
            .optional()?;
        let Some(body) = body else {
            return Ok(Vec::new());
        };
        let mut stmt = self
            .conn
            .prepare("SELECT doc FROM chunks_vocab WHERE term = ?1")?;
        let mut seen = HashSet::new();
        let mut scored: Vec<(i64, String)> = Vec::new();
        for w in body
            .split(|c: char| !c.is_alphanumeric())
            // Folded like the vocabulary it is looked up in: "jardín" is "jardin" there.
            .map(crate::query::fold)
            .filter(|w| w.chars().count() >= 3 && !crate::query::is_stopword(w))
            .filter(|w| !w.chars().all(|c| c.is_ascii_digit()))
        {
            if !seen.insert(w.clone()) {
                continue;
            }
            let docs: Option<i64> = stmt.query_row([&w], |r| r.get(0)).optional()?;
            // Present in the index, but not in (almost) every passage.
            if let Some(d) = docs {
                if d >= 2 {
                    scored.push((d, w));
                }
            }
        }
        scored.sort();
        Ok(scored.into_iter().take(n).map(|(_, w)| w).collect())
    }

    /// Identical files (same bytes) and photos that look alike.
    pub fn duplicates(&self, shelf_id: Option<i64>) -> Result<Vec<DuplicateGroup>> {
        let mut groups = Vec::new();
        let mut stmt = self.conn.prepare(
            "SELECT content_hash FROM cards
             WHERE content_hash IS NOT NULL AND (?1 IS NULL OR shelf_id = ?1)
             GROUP BY content_hash HAVING COUNT(*) > 1
             ORDER BY SUM(size) DESC LIMIT 500",
        )?;
        let hashes: Vec<String> = stmt
            .query_map(params![shelf_id], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        let mut members = self.conn.prepare(
            "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt
             FROM cards WHERE content_hash = ?1 AND (?2 IS NULL OR shelf_id = ?2)
             ORDER BY modified",
        )?;
        let mut in_exact: HashSet<i64> = HashSet::new();
        for hash in hashes {
            let cards: Vec<crate::Card> = members
                .query_map(params![hash, shelf_id], super::map_card)?
                .collect::<rusqlite::Result<_>>()?;
            in_exact.extend(cards.iter().map(|c| c.id));
            let reclaimable = cards.iter().skip(1).map(|c| c.size).sum();
            groups.push(DuplicateGroup {
                kind: "identical".into(),
                cards,
                reclaimable,
            });
        }

        // Look-alike photos: band the 64-bit hash into four 16-bit keys;
        // any two within SIMILAR_BITS bits share at least one band.
        let mut stmt = self.conn.prepare(
            "SELECT id, dhash FROM cards WHERE dhash IS NOT NULL AND kind = 'image'
               AND (?1 IS NULL OR shelf_id = ?1)",
        )?;
        let photos: Vec<(i64, u64)> = stmt
            .query_map(params![shelf_id], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)? as u64))
            })?
            .collect::<rusqlite::Result<_>>()?;
        let mut parent: HashMap<i64, i64> = photos.iter().map(|(id, _)| (*id, *id)).collect();
        fn find(parent: &mut HashMap<i64, i64>, x: i64) -> i64 {
            let p = parent[&x];
            if p == x {
                return x;
            }
            let root = find(parent, p);
            parent.insert(x, root);
            root
        }
        for band in 0..4 {
            let mut buckets: HashMap<u16, Vec<(i64, u64)>> = HashMap::new();
            for &(id, h) in &photos {
                buckets
                    .entry((h >> (band * 16)) as u16)
                    .or_default()
                    .push((id, h));
            }
            for bucket in buckets.values().filter(|b| b.len() > 1 && b.len() < 200) {
                for i in 0..bucket.len() {
                    for j in i + 1..bucket.len() {
                        if (bucket[i].1 ^ bucket[j].1).count_ones() <= SIMILAR_BITS {
                            let (a, b) = (
                                find(&mut parent, bucket[i].0),
                                find(&mut parent, bucket[j].0),
                            );
                            if a != b {
                                parent.insert(a, b);
                            }
                        }
                    }
                }
            }
        }
        let mut clusters: HashMap<i64, Vec<i64>> = HashMap::new();
        for &(id, _) in &photos {
            let root = find(&mut parent, id);
            clusters.entry(root).or_default().push(id);
        }
        for ids in clusters.into_values().filter(|c| c.len() > 1) {
            // Already reported as byte-identical: not news.
            if ids.iter().all(|id| in_exact.contains(id)) {
                continue;
            }
            let mut cards = Vec::new();
            for id in ids {
                if let Some(d) = self.card(id)? {
                    cards.push(d.card);
                }
            }
            cards.sort_by_key(|c| std::cmp::Reverse(c.size));
            groups.push(DuplicateGroup {
                kind: "similar".into(),
                cards,
                reclaimable: 0,
            });
        }
        Ok(groups)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::indexer::{index_shelf, Pipeline};
    use crate::Ocr;
    use std::sync::atomic::AtomicBool;

    fn gradient(w: u32, h: u32, flip: bool) -> image::RgbImage {
        image::RgbImage::from_fn(w, h, |x, y| {
            let v = ((x * 255 / w) as u8).wrapping_add((y * 40 / h) as u8);
            let v = if flip { 255 - v } else { v };
            image::Rgb([v, v / 2, 255 - v])
        })
    }

    #[test]
    fn identical_files_and_look_alike_photos_are_grouped() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path();
        std::fs::write(p.join("a.md"), "same bytes in two places").unwrap();
        std::fs::create_dir(p.join("copy")).unwrap();
        std::fs::write(p.join("copy/a.md"), "same bytes in two places").unwrap();
        std::fs::write(p.join("b.md"), "different").unwrap();
        gradient(400, 300, false)
            .save(p.join("sunset.png"))
            .unwrap();
        // Same picture, smaller and re-encoded as JPEG: different bytes.
        image::imageops::resize(
            &gradient(400, 300, false),
            200,
            150,
            image::imageops::FilterType::Triangle,
        )
        .save(p.join("sunset-small.jpg"))
        .unwrap();
        gradient(400, 300, true).save(p.join("other.png")).unwrap();

        let store = Store::in_memory().unwrap();
        store.add_shelf("T", p.to_str().unwrap()).unwrap();
        let shelf = store.shelf(1).unwrap().unwrap();
        index_shelf(
            &store,
            &shelf,
            &AtomicBool::new(false),
            Pipeline::new(&Ocr::disabled()),
            |_| {},
        )
        .unwrap();

        let groups = store.duplicates(None).unwrap();
        let identical: Vec<_> = groups.iter().filter(|g| g.kind == "identical").collect();
        assert_eq!(identical.len(), 1);
        assert_eq!(identical[0].cards.len(), 2);
        assert_eq!(identical[0].reclaimable, 24);
        let similar: Vec<_> = groups.iter().filter(|g| g.kind == "similar").collect();
        assert_eq!(similar.len(), 1, "{groups:?}");
        let names: HashSet<&str> = similar[0].cards.iter().map(|c| c.title.as_str()).collect();
        assert_eq!(names, HashSet::from(["sunset", "sunset small"]));
    }

    #[test]
    fn related_falls_back_to_distinctive_words() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let put = |path: &str, body: &str| {
            s.put_card(1, path, path, "md", "doc", "{}", 1, 1, body, &[body.into()])
                .unwrap()
                .1
        };
        let a = put(
            "/x/greenhouse.md",
            "Greenhouse humidity sensors and irrigation schedule",
        );
        put(
            "/x/irrigation.md",
            "Irrigation schedule for the greenhouse tomatoes",
        );
        put("/x/taxes.md", "Quarterly taxes and invoices");
        put("/x/notes.md", "Meeting notes about invoices");
        let related = s.related(a, 5).unwrap();
        assert_eq!(related[0].title, "/x/irrigation.md");
        assert!(related.iter().all(|h| h.card_id != a));
    }

    /// Accented words are looked up in the folded vocabulary, so they count.
    #[test]
    fn related_counts_accented_words() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let put = |path: &str, body: &str| {
            s.put_card(1, path, path, "md", "doc", "{}", 1, 1, body, &[body.into()])
                .unwrap()
                .1
        };
        let a = put("/x/jardín.md", "Poda del jardín: limón, almendro, ciruelo");
        put("/x/huerto.md", "Riego del jardín y del limón en verano");
        put(
            "/x/impuestos.md",
            "Impuestos trimestrales y facturas del año",
        );
        put("/x/facturas.md", "Facturas pendientes del año pasado");
        let related = s.related(a, 5).unwrap();
        assert_eq!(
            related.first().map(|h| h.title.as_str()),
            Some("/x/huerto.md")
        );
    }

    #[test]
    fn dhash_is_stable_under_resizing() {
        let big = image::DynamicImage::ImageRgb8(gradient(640, 480, false));
        let small = big.resize_exact(160, 120, image::imageops::FilterType::Triangle);
        let flipped = image::DynamicImage::ImageRgb8(gradient(640, 480, true));
        assert!((dhash_image(&big) ^ dhash_image(&small)).count_ones() <= SIMILAR_BITS);
        assert!((dhash_image(&big) ^ dhash_image(&flipped)).count_ones() > SIMILAR_BITS);
    }
}

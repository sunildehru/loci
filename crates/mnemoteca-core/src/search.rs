//! Retrieval: several independent ranked lists, fused by reciprocal rank.
//!
//! Channels, each filtered by the parsed query before its own limit:
//!
//! * **lexical** – FTS5/BM25 over passages and notes. All words required;
//!   if nothing matches, any word; if still nothing, a substring scan.
//! * **sketch** – the same lexical candidates re-ordered by the hashed
//!   embedding, so near-miss phrasing gets a nudge. Never adds candidates.
//! * **semantic** – nearest passages by a learned sentence embedding, when
//!   that optional model is installed. Can surface synonyms with no shared
//!   words.
//! * **visual** – nearest photos by CLIP, only above a similarity floor and
//!   only the top few, so photos do not leak into every text query.
//!
//! Reciprocal Rank Fusion (`Σ w / (k + rank)`) needs no score calibration
//! between BM25, cosine and CLIP, which live on unrelated scales.

use super::{Hit, Store};
use crate::query::Query;
use crate::semantic::{self, Embedder};
use crate::{visual, Result};
use rusqlite::types::Value;
use rusqlite::{params_from_iter, Row};
use serde::Serialize;
use std::collections::HashMap;

/// RRF damping. 60 is the standard choice from Cormack et al. (2009).
const RRF_K: f64 = 60.0;
const W_LEXICAL: f64 = 1.0;
/// Any-word matches are weak evidence; let a semantic hit outrank them.
const W_LEXICAL_RELAXED: f64 = 0.5;
const W_SKETCH: f64 = 0.35;
const W_SEMANTIC: f64 = 0.9;
const W_VISUAL: f64 = 0.8;
/// CLIP ViT-B/32 text→image cosine. Unrelated pairs commonly sit around
/// 0.15-0.20 and good matches around 0.25-0.33, so below this a photo is
/// not offered as a "visual" result at all.
pub const VISUAL_FLOOR: f32 = 0.22;
const VISUAL_TOP: usize = 12;
/// Learned text-embedding cosine floor. bge-small scores run high: an
/// unrelated recipe scored 0.44 against an invoice query, the invoice 0.72.
pub const SEMANTIC_FLOOR: f32 = 0.60;

/// Every learned passage vector, int8, in one contiguous block, valid for a
/// given database state. A query is one pass of multiply-adds over it
/// instead of reading and decoding thousands of rows from SQLite.
pub(crate) struct VectorCache {
    key: (i64, u64),
    ids: Vec<i64>,
    /// `ids.len() * DIM` quantised components.
    data: Vec<i8>,
    /// Per vector: scale / |dequantised vector|, so dot * this = cosine.
    factor: Vec<f32>,
}

/// Optional query vectors, computed by the caller from loaded models.
#[derive(Default, Clone, Copy)]
pub struct Vectors<'a> {
    /// CLIP text embedding of the query (512-d).
    pub image: Option<&'a [f32]>,
    /// Learned sentence embedding of the query (384-d).
    pub text: Option<&'a [f32]>,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct SearchResult {
    pub hits: Vec<Hit>,
    pub query: Query,
    /// No passage held every word, so any-word matches are shown.
    pub relaxed: bool,
    /// A respelling of the query that would match, when this one found
    /// nothing lexically.
    pub suggestion: Option<String>,
}

/// SQL `WHERE` fragment for cards `c` joined with shelves `s`.
struct Filter {
    sql: String,
    args: Vec<Value>,
}

impl Filter {
    fn new(q: &Query, shelf_id: Option<i64>, kind: Option<&str>) -> Self {
        let mut f = Filter {
            sql: String::from("1"),
            args: Vec::new(),
        };
        if let Some(id) = shelf_id {
            f.push("c.shelf_id = ?", vec![Value::Integer(id)]);
        }
        let mut kinds: Vec<String> = q.kinds.clone();
        if let Some(k) = kind {
            // An explicit type filter narrows further; it never widens.
            if kinds.is_empty() || kinds.iter().any(|x| x == k) {
                kinds = vec![k.to_string()];
            } else {
                kinds = vec!["\u{0}no-match".into()];
            }
        }
        f.any("c.kind = ?", &kinds);
        f.any("lower(c.ext) = ?", &q.exts);
        let shelf_like: Vec<String> = q.shelves.iter().map(|s| format!("{s}%")).collect();
        f.any("lower(s.name) LIKE ?", &shelf_like);
        for tag in &q.tags {
            f.push(
                "EXISTS (SELECT 1 FROM card_tags t WHERE t.card_id = c.id AND t.tag = ?)",
                vec![Value::Text(tag.clone())],
            );
        }
        let when = "COALESCE(json_extract(c.meta, '$.taken_at'), c.modified)";
        if let Some(t) = q.after {
            f.push(&format!("{when} >= ?"), vec![Value::Integer(t)]);
        }
        if let Some(t) = q.before {
            f.push(&format!("{when} < ?"), vec![Value::Integer(t)]);
        }
        if let Some(n) = q.min_size {
            f.push("c.size >= ?", vec![Value::Integer(n)]);
        }
        if let Some(n) = q.max_size {
            f.push("c.size <= ?", vec![Value::Integer(n)]);
        }
        for has in &q.has {
            let clause = match has.as_str() {
                "ocr" => "json_extract(c.meta, '$.ocr') = 1",
                "gps" => "json_extract(c.meta, '$.gps') IS NOT NULL",
                "visual" => "EXISTS (SELECT 1 FROM image_vectors v WHERE v.card_id = c.id)",
                "tags" => "EXISTS (SELECT 1 FROM card_tags t WHERE t.card_id = c.id)",
                "notes" => "EXISTS (SELECT 1 FROM card_notes n WHERE n.card_id = c.id)",
                _ => continue,
            };
            f.push(clause, Vec::new());
        }
        f
    }

    fn push(&mut self, clause: &str, args: Vec<Value>) {
        self.sql.push_str(" AND ");
        self.sql.push_str(clause);
        self.args.extend(args);
    }

    /// `(clause OR clause ...)` for each value; no-op when empty.
    fn any(&mut self, clause: &str, values: &[String]) {
        if values.is_empty() {
            return;
        }
        let ors = vec![clause; values.len()].join(" OR ");
        self.push(
            &format!("({ors})"),
            values.iter().cloned().map(Value::Text).collect(),
        );
    }
}

/// One entry in a channel's ranked list.
struct Candidate {
    hit: Hit,
}

fn hit_from_row(r: &Row<'_>, snippet: String) -> rusqlite::Result<Hit> {
    Ok(Hit {
        card_id: r.get(0)?,
        chunk_id: r.get(1)?,
        title: r.get(2)?,
        path: r.get(3)?,
        ext: r.get(4)?,
        kind: r.get(5)?,
        shelf_id: r.get(6)?,
        shelf_name: r.get(7)?,
        snippet,
        score: 0.0,
        channels: Vec::new(),
        more_passages: 0,
    })
}

const CARD_COLUMNS: &str = "c.id, ch.id, c.title, c.path, c.ext, c.kind, s.id, s.name";

impl Store {
    /// Full search: parse the query language, run every available channel,
    /// fuse, and report how the query was interpreted.
    pub fn search_full(
        &self,
        input: &str,
        vectors: Vectors<'_>,
        limit: usize,
        shelf_id: Option<i64>,
        kind: Option<&str>,
    ) -> Result<SearchResult> {
        let q = Query::parse(input);
        let limit = limit.clamp(1, 200);
        let pool = (limit * 5).max(60);
        let filter = Filter::new(&q, shelf_id, kind);
        let mut result = SearchResult {
            hits: Vec::new(),
            query: q.clone(),
            relaxed: false,
            suggestion: None,
        };
        if input.trim().is_empty() {
            return Ok(result);
        }

        let mut lists: Vec<(&'static str, f64, Vec<Candidate>)> = Vec::new();
        if q.is_empty() && !q.has_filters() {
            // No words at all ("::", "=>"): only a literal scan can help.
            lists.push((
                "lexical",
                W_LEXICAL,
                self.substring(input.trim(), &q, &filter, pool)?,
            ));
        } else if q.is_empty() {
            // Filters only ("kind:image after:2024"): browse, newest first.
            lists.push(("filter", W_LEXICAL, self.browse(&filter, pool)?));
        } else {
            let mut lexical = match q.fts(true) {
                Some(expr) => self.lexical(&expr, &filter, pool)?,
                None => Vec::new(),
            };
            if lexical.is_empty() && q.terms.len() > 1 {
                if let Some(expr) = q.fts(false) {
                    lexical = self.lexical(&expr, &filter, pool)?;
                    result.relaxed = !lexical.is_empty();
                }
            }
            if lexical.is_empty() {
                lexical = self.substring(input.trim(), &q, &filter, pool)?;
            }
            if lexical.is_empty() && vectors.text.is_none() && vectors.image.is_none() {
                result.suggestion = self.suggest(&q)?;
            }
            let sketch = self.sketch_order(&q, &lexical)?;
            let weight = if result.relaxed {
                W_LEXICAL_RELAXED
            } else {
                W_LEXICAL
            };
            lists.push(("lexical", weight, lexical));
            lists.push(("sketch", W_SKETCH, sketch));
            if let Some(v) = vectors.text {
                lists.push(("semantic", W_SEMANTIC, self.semantic(v, &filter, pool)?));
            }
            if let Some(v) = vectors.image {
                lists.push(("visual", W_VISUAL, self.visual(v, &filter)?));
            }
        }
        result.hits = fuse(lists, limit);
        Ok(result)
    }

    /// Back-compatible entry point: hits only, CLIP vector optional.
    pub fn search_scoped(
        &self,
        query: &str,
        query_vec: Option<&[f32]>,
        limit: usize,
        shelf_id: Option<i64>,
        kind: Option<&str>,
    ) -> Result<Vec<Hit>> {
        let vectors = Vectors {
            image: query_vec.filter(|v| !v.is_empty()),
            text: None,
        };
        Ok(self
            .search_full(query, vectors, limit, shelf_id, kind)?
            .hits)
    }

    /// Nearest photos by CLIP cosine across the whole library.
    pub fn visual_search(&self, query_vec: &[f32], limit: usize) -> Result<Vec<Hit>> {
        let filter = Filter::new(&Query::default(), None, None);
        let mut hits: Vec<Hit> = self
            .visual(query_vec, &filter)?
            .into_iter()
            .map(|c| c.hit)
            .collect();
        hits.truncate(limit);
        Ok(hits)
    }

    fn lexical(&self, expr: &str, filter: &Filter, pool: usize) -> Result<Vec<Candidate>> {
        let sql = format!(
            // f.rank (FTS5's hidden column) lets FTS5 pick the top rows itself
            // before snippets are built; bm25() in ORDER BY made SQLite
            // build a snippet for every match, then sort.
            "SELECT {CARD_COLUMNS}, snippet(chunks_fts, 0, '«', '»', '…', 16), f.rank
             FROM chunks_fts f
             JOIN chunks ch ON ch.id = f.chunk_id
             JOIN cards c ON c.id = f.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE chunks_fts MATCH ? AND {}
             ORDER BY f.rank LIMIT ?",
            filter.sql
        );
        let mut args = vec![Value::Text(expr.to_string())];
        args.extend(filter.args.iter().cloned());
        args.push(Value::Integer(pool as i64));
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args.iter()), |r| {
            let snip: String = r.get(8)?;
            Ok((hit_from_row(r, snip)?, r.get::<_, f64>(9)?))
        })?;
        let mut out: Vec<(Hit, f64)> = rows.collect::<rusqlite::Result<_>>()?;

        // Notes are a second lexical source; a hit there ranks the card too.
        let sql = format!(
            "SELECT c.id, 0, c.title, c.path, c.ext, c.kind, s.id, s.name,
                    snippet(notes_fts, 0, '«', '»', '…', 16), n.rank
             FROM notes_fts n
             JOIN cards c ON c.id = n.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE notes_fts MATCH ? AND {}
             ORDER BY n.rank LIMIT ?",
            filter.sql
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args.iter()), |r| {
            let snip: String = r.get(8)?;
            Ok((
                hit_from_row(r, format!("Note: {snip}"))?,
                r.get::<_, f64>(9)?,
            ))
        })?;
        out.extend(rows.collect::<rusqlite::Result<Vec<_>>>()?);
        // bm25() is lower-is-better on both tables.
        out.sort_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal));
        Ok(out.into_iter().map(|(hit, _)| Candidate { hit }).collect())
    }

    /// For text FTS cannot tokenise usefully (symbols, code fragments).
    fn substring(
        &self,
        raw: &str,
        q: &Query,
        filter: &Filter,
        pool: usize,
    ) -> Result<Vec<Candidate>> {
        // Only the free text: field filters are already in `filter`.
        let needle = if q.has_filters() {
            q.semantic_text()
        } else {
            raw.to_string()
        };
        if needle.trim().chars().count() < 2 {
            return Ok(Vec::new());
        }
        let like = format!(
            "%{}%",
            needle
                .trim()
                .replace('\\', "\\\\")
                .replace('%', "\\%")
                .replace('_', "\\_")
        );
        let sql = format!(
            "SELECT {CARD_COLUMNS}, ch.body
             FROM chunks ch
             JOIN cards c ON c.id = ch.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE (ch.body LIKE ? ESCAPE '\\' OR c.title LIKE ? ESCAPE '\\') AND {}
             LIMIT ?",
            filter.sql
        );
        let mut args = vec![Value::Text(like.clone()), Value::Text(like)];
        args.extend(filter.args.iter().cloned());
        args.push(Value::Integer(pool as i64));
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args.iter()), |r| {
            let body: String = r.get(8)?;
            hit_from_row(r, crate::text::excerpt(&body, 180))
        })?;
        Ok(rows
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .map(|hit| Candidate { hit })
            .collect())
    }

    fn browse(&self, filter: &Filter, pool: usize) -> Result<Vec<Candidate>> {
        let sql = format!(
            "SELECT c.id, 0, c.title, c.path, c.ext, c.kind, s.id, s.name, c.excerpt
             FROM cards c JOIN shelves s ON s.id = c.shelf_id
             WHERE {}
             ORDER BY COALESCE(json_extract(c.meta, '$.taken_at'), c.modified) DESC
             LIMIT ?",
            filter.sql
        );
        let mut args = filter.args.clone();
        args.push(Value::Integer(pool as i64));
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args.iter()), |r| {
            let excerpt: String = r.get(8)?;
            hit_from_row(r, excerpt)
        })?;
        Ok(rows
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .map(|hit| Candidate { hit })
            .collect())
    }

    /// Re-order lexical candidates by hashed-sketch similarity to the query.
    fn sketch_order(&self, q: &Query, lexical: &[Candidate]) -> Result<Vec<Candidate>> {
        let text = q.semantic_text();
        if text.is_empty() || lexical.is_empty() {
            return Ok(Vec::new());
        }
        let qvec = self.embedder.embed(&text);
        let mut stmt = self.conn.prepare("SELECT vec FROM chunks WHERE id = ?1")?;
        let mut scored: Vec<(f32, Hit)> = Vec::with_capacity(lexical.len());
        for c in lexical {
            if c.hit.chunk_id == 0 {
                continue;
            }
            let blob: Vec<u8> = stmt.query_row([c.hit.chunk_id], |r| r.get(0))?;
            let sim = semantic::cosine(&qvec, &semantic::from_bytes(&blob));
            scored.push((sim, c.hit.clone()));
        }
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        Ok(scored
            .into_iter()
            .map(|(_, hit)| Candidate { hit })
            .collect())
    }

    /// The database state the vector cache must match: data_version moves when
    /// another connection commits, total_changes when this one writes.
    fn vector_key(&self) -> Result<(i64, u64)> {
        let version: i64 = self
            .conn
            .query_row("PRAGMA data_version", [], |r| r.get(0))?;
        Ok((version, self.conn.total_changes()))
    }

    fn load_vectors(&self) -> Result<VectorCache> {
        let dim = crate::textembed::DIM;
        let mut stmt = self
            .conn
            .prepare("SELECT chunk_id, vec FROM chunk_vectors")?;
        let mut cache = VectorCache {
            key: self.vector_key()?,
            ids: Vec::new(),
            data: Vec::new(),
            factor: Vec::new(),
        };
        let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?)))?;
        for row in rows {
            let (id, blob) = row?;
            if blob.len() != dim + 4 {
                continue;
            }
            let scale = f32::from_le_bytes([blob[0], blob[1], blob[2], blob[3]]);
            let comps = blob[4..].iter().map(|b| *b as i8);
            let norm: f32 = blob[4..]
                .iter()
                .map(|b| {
                    let v = (*b as i8) as f32 * scale;
                    v * v
                })
                .sum::<f32>()
                .sqrt();
            if norm <= 0.0 {
                continue;
            }
            cache.ids.push(id);
            cache.data.extend(comps);
            cache.factor.push(scale / norm);
        }
        Ok(cache)
    }

    /// (similarity, chunk id) above the floor, best first, at most `limit`.
    fn semantic_candidates(&self, q: &[f32], limit: usize) -> Result<Vec<(f32, i64)>> {
        let key = self.vector_key()?;
        let stale = self.vectors.borrow().as_ref().is_none_or(|c| c.key != key);
        if stale {
            let fresh = self.load_vectors()?;
            *self.vectors.borrow_mut() = Some(fresh);
        }
        let cache = self.vectors.borrow();
        let Some(cache) = cache.as_ref() else {
            return Ok(Vec::new());
        };
        let dim = crate::textembed::DIM;
        if q.len() != dim {
            return Ok(Vec::new());
        }
        let mut out: Vec<(f32, i64)> = cache
            .data
            .chunks_exact(dim)
            .zip(&cache.ids)
            .zip(&cache.factor)
            .filter_map(|((v, id), f)| {
                let dot: f32 = v.iter().zip(q).map(|(a, b)| *a as f32 * b).sum();
                let sim = dot * f;
                (sim >= SEMANTIC_FLOOR).then_some((sim, *id))
            })
            .collect();
        out.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        out.truncate(limit);
        Ok(out)
    }

    /// Nearest passages by learned text embedding, then the query's filters.
    fn semantic(&self, qvec: &[f32], filter: &Filter, pool: usize) -> Result<Vec<Candidate>> {
        // Over-fetch so filters (kind:, shelf:, dates) still leave enough.
        let candidates = self.semantic_candidates(qvec, (pool * 8).max(400))?;
        if candidates.is_empty() {
            return Ok(Vec::new());
        }
        let sim: HashMap<i64, f32> = candidates.iter().map(|(s, id)| (*id, *s)).collect();
        let marks = vec!["?"; candidates.len()].join(",");
        let sql = format!(
            "SELECT {CARD_COLUMNS}, ch.body
             FROM chunks ch
             JOIN cards c ON c.id = ch.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE ch.id IN ({marks}) AND {}",
            filter.sql
        );
        let mut args: Vec<Value> = candidates
            .iter()
            .map(|(_, id)| Value::Integer(*id))
            .collect();
        args.extend(filter.args.iter().cloned());
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args.iter()), |r| {
            let body: String = r.get(8)?;
            hit_from_row(r, crate::text::excerpt(&body, 180))
        })?;
        let mut scored: Vec<(f32, Hit)> = rows
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .map(|h| (sim.get(&h.chunk_id).copied().unwrap_or(0.0), h))
            .collect();
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        scored.truncate(pool);
        Ok(scored
            .into_iter()
            .map(|(_, hit)| Candidate { hit })
            .collect())
    }

    fn visual(&self, qvec: &[f32], filter: &Filter) -> Result<Vec<Candidate>> {
        let sql = format!(
            "SELECT c.id, 0, c.title, c.path, c.ext, c.kind, s.id, s.name, v.vec
             FROM image_vectors v
             JOIN cards c ON c.id = v.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE c.kind = 'image' AND {}",
            filter.sql
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(filter.args.iter()), |r| {
            let blob: Vec<u8> = r.get(8)?;
            let sim = visual::cosine(qvec, &visual::from_bytes(&blob));
            Ok((sim, hit_from_row(r, "Visually similar".into())?))
        })?;
        let mut scored: Vec<(f32, Hit)> = rows
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .filter(|(sim, _)| *sim >= VISUAL_FLOOR)
            .collect();
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        scored.truncate(VISUAL_TOP);
        Ok(scored
            .into_iter()
            .map(|(_, hit)| Candidate { hit })
            .collect())
    }

    /// "Did you mean": replace each unknown word with the closest frequent
    /// word in the index (edit distance ≤ 2, ≤ 1 for short words).
    pub fn suggest(&self, q: &Query) -> Result<Option<String>> {
        if q.terms.is_empty() {
            return Ok(None);
        }
        let mut exists = self
            .conn
            .prepare("SELECT 1 FROM chunks_vocab WHERE term = ?1")?;
        let mut near = self.conn.prepare(
            "SELECT term, doc FROM chunks_vocab
             WHERE length(term) BETWEEN ?1 AND ?2 AND substr(term, 1, 1) = ?3",
        )?;
        let mut changed = false;
        let mut out = Vec::with_capacity(q.terms.len());
        for typed in &q.terms {
            // The vocabulary holds accent-folded terms; compare like with like.
            let term = &crate::query::fold(typed);
            if term.chars().count() < 3 || exists.exists([term])? {
                out.push(typed.clone());
                continue;
            }
            let n = term.chars().count() as i64;
            let max = if n <= 4 { 1 } else { 2 };
            let first: String = term.chars().take(1).collect();
            let rows = near.query_map(
                rusqlite::params![n - max as i64, n + max as i64, first],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
            )?;
            let mut best: Option<(usize, i64, String)> = None;
            for row in rows {
                let (cand, docs) = row?;
                let d = edit_distance(term, &cand);
                if d == 0 || d > max {
                    continue;
                }
                let better = match &best {
                    None => true,
                    Some((bd, bdocs, _)) => d < *bd || (d == *bd && docs > *bdocs),
                };
                if better {
                    best = Some((d, docs, cand));
                }
            }
            match best {
                Some((_, _, cand)) => {
                    changed = true;
                    out.push(cand);
                }
                None => out.push(typed.clone()),
            }
        }
        Ok(changed.then(|| out.join(" ")))
    }
}

/// Fuse ranked lists by weighted reciprocal rank, one result per card,
/// keeping the snippet from the most trusted channel that found it.
fn fuse(lists: Vec<(&'static str, f64, Vec<Candidate>)>, limit: usize) -> Vec<Hit> {
    let mut by_card: HashMap<i64, (f64, Hit)> = HashMap::new();
    for (name, weight, list) in lists {
        let mut seen_in_list = std::collections::HashSet::new();
        let mut rank = 0usize;
        for Candidate { hit } in list {
            // Only a card's best passage counts within one list; the
            // others matching the words are reported as more passages.
            if !seen_in_list.insert(hit.card_id) {
                if name == "lexical" {
                    if let Some(entry) = by_card.get_mut(&hit.card_id) {
                        entry.1.more_passages += 1;
                    }
                }
                continue;
            }
            rank += 1;
            let gain = weight / (RRF_K + rank as f64);
            let entry = by_card
                .entry(hit.card_id)
                .or_insert_with(|| (0.0, hit.clone()));
            entry.0 += gain;
            if !entry.1.channels.iter().any(|c| c == name) {
                entry.1.channels.push(name.to_string());
            }
            // A text snippet beats "Visually similar"; the sketch never
            // replaces a lexical snippet since it reuses the same passages.
            if entry.1.snippet == "Visually similar" && name != "visual" {
                entry.1.snippet = hit.snippet;
                entry.1.chunk_id = hit.chunk_id;
            }
        }
    }
    let mut out: Vec<Hit> = by_card
        .into_values()
        .map(|(score, mut hit)| {
            // Scale for readability: one first-place lexical hit ≈ 1.6.
            hit.score = score * 100.0;
            hit
        })
        .collect();
    out.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.card_id.cmp(&b.card_id))
    });
    out.truncate(limit);
    out
}

/// Optimal-string-alignment distance (Damerau with adjacent swaps).
fn edit_distance(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let (n, m) = (a.len(), b.len());
    let mut d = vec![vec![0usize; m + 1]; n + 1];
    for (i, row) in d.iter_mut().enumerate() {
        row[0] = i;
    }
    for (j, cell) in d[0].iter_mut().enumerate() {
        *cell = j;
    }
    for i in 1..=n {
        for j in 1..=m {
            let cost = usize::from(a[i - 1] != b[j - 1]);
            d[i][j] = (d[i - 1][j] + 1)
                .min(d[i][j - 1] + 1)
                .min(d[i - 1][j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                d[i][j] = d[i][j].min(d[i - 2][j - 2] + 1);
            }
        }
    }
    d[n][m]
}

#[cfg(test)]
#[path = "search_tests.rs"]
mod tests;

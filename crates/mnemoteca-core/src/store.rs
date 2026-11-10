//! SQLite-backed library: shelves, cards, chunks, FTS5 index and vector sketches.

use crate::semantic::{self, Embedder, HashedEmbedder};
use crate::visual;
use crate::{now, Error, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Shelf {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub cards: i64,
    pub indexed_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Card {
    pub id: i64,
    pub shelf_id: i64,
    pub title: String,
    pub path: String,
    pub ext: String,
    pub kind: String,
    pub meta: String,
    pub size: i64,
    pub modified: i64,
    pub excerpt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct CardDetail {
    pub card: Card,
    pub body: String,
    pub chunks: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Hit {
    pub card_id: i64,
    pub chunk_id: i64,
    pub title: String,
    pub path: String,
    pub ext: String,
    pub kind: String,
    pub snippet: String,
    pub score: f64,
    pub shelf_id: i64,
    pub shelf_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Stats {
    pub shelves: i64,
    pub cards: i64,
    pub chunks: i64,
    pub bytes: i64,
    pub last_indexed: Option<i64>,
    pub by_kind: HashMap<String, i64>,
    /// Any recognizer available on this machine.
    pub ocr: bool,
    /// The recognizer that will read new photos, when one exists.
    pub ocr_engine: Option<String>,
    /// Images with a CLIP vector.
    pub visual: i64,
}

/// Latest schema version; equals `MIGRATIONS.len()`.
pub const SCHEMA_VERSION: i64 = 2;

type Migration = fn(&Store) -> Result<()>;
const MIGRATIONS: &[Migration] = &[Store::migration_1, Store::migration_2];

pub struct Store {
    conn: Connection,
    embedder: HashedEmbedder,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|source| Error::Io {
                path: parent.display().to_string(),
                source,
            })?;
        }
        let conn = Connection::open(path).map_err(|e| Error::Open(e.to_string()))?;
        Self::from_connection(conn)
    }

    pub fn in_memory() -> Result<Self> {
        Self::from_connection(Connection::open_in_memory()?)
    }

    /// A second connection to an existing library that can only read. In WAL
    /// mode it sees committed data while a writer is mid-run, so searches
    /// never queue behind indexing. It never migrates: the writer owns schema.
    pub fn open_reader(path: &Path) -> Result<Self> {
        let conn = Connection::open(path).map_err(|e| Error::Open(e.to_string()))?;
        Self::tune(&conn)?;
        conn.pragma_update(None, "query_only", "ON")?;
        Ok(Self {
            conn,
            embedder: HashedEmbedder::new(),
        })
    }

    fn tune(conn: &Connection) -> Result<()> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "temp_store", "MEMORY")?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        Ok(())
    }

    fn from_connection(conn: Connection) -> Result<Self> {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        Self::tune(&conn)?;
        let store = Self {
            conn,
            embedder: HashedEmbedder::new(),
        };
        store.migrate()?;
        Ok(store)
    }

    /// Bring the schema up to [`SCHEMA_VERSION`], one numbered step at a time.
    /// `PRAGMA user_version` records the last applied step; each step runs in
    /// its own transaction so a failure leaves the previous version intact.
    fn migrate(&self) -> Result<()> {
        let current: i64 = self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if current > SCHEMA_VERSION {
            return Err(Error::Open(format!(
                "this library was created by a newer Mnemoteca (schema {current},                  this build understands {SCHEMA_VERSION})"
            )));
        }
        for (i, step) in MIGRATIONS.iter().enumerate() {
            let version = i as i64 + 1;
            if version <= current {
                continue;
            }
            let tx = self.conn.unchecked_transaction()?;
            step(self)?;
            self.conn.pragma_update(None, "user_version", version)?;
            tx.commit()?;
        }
        self.repair()
    }

    pub fn schema_version(&self) -> Result<i64> {
        Ok(self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?)
    }

    /// v1: the v0.3 schema. Idempotent, because pre-versioned libraries
    /// (user_version 0) may already contain any subset of it.
    fn migration_1(&self) -> Result<()> {
        self.conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS shelves (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                path TEXT NOT NULL UNIQUE,
                created_at INTEGER NOT NULL,
                indexed_at INTEGER
            );
            CREATE TABLE IF NOT EXISTS cards (
                id INTEGER PRIMARY KEY,
                shelf_id INTEGER NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
                path TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                ext TEXT NOT NULL,
                size INTEGER NOT NULL,
                modified INTEGER NOT NULL,
                body TEXT NOT NULL,
                excerpt TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS cards_by_shelf ON cards(shelf_id);
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY,
                card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
                ord INTEGER NOT NULL,
                body TEXT NOT NULL,
                vec BLOB NOT NULL
            );
            CREATE INDEX IF NOT EXISTS chunks_by_card ON chunks(card_id);
            CREATE TABLE IF NOT EXISTS image_vectors (
                card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
                vec BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS index_fingerprints (
                card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
                size INTEGER NOT NULL,
                modified_ns TEXT NOT NULL,
                pipeline TEXT NOT NULL,
                retry INTEGER NOT NULL DEFAULT 0
            );
            CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                body,
                chunk_id UNINDEXED,
                card_id UNINDEXED,
                tokenize = 'unicode61 remove_diacritics 2'
            );
            "#,
        )?;
        self.ensure_column("cards", "kind", "TEXT NOT NULL DEFAULT 'doc'")?;
        self.ensure_column("cards", "meta", "TEXT NOT NULL DEFAULT '{}'")?;
        self.conn.execute_batch(
            "CREATE INDEX IF NOT EXISTS cards_by_kind ON cards(kind);
             CREATE INDEX IF NOT EXISTS cards_by_modified ON cards(modified DESC);",
        )?;
        Ok(())
    }

    /// v2 (0.4): curation and learned retrieval. Tags, notes and collections
    /// hang off cards and cascade with them; notes get their own FTS table so
    /// they survive re-extraction. chunk_vectors holds learned text vectors.
    fn migration_2(&self) -> Result<()> {
        self.conn.execute_batch(
            r#"
            CREATE TABLE card_tags (
                card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
                tag TEXT NOT NULL,
                PRIMARY KEY (card_id, tag)
            ) WITHOUT ROWID;
            CREATE INDEX card_tags_by_tag ON card_tags(tag);
            CREATE TABLE card_notes (
                card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
                body TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE VIRTUAL TABLE notes_fts USING fts5(
                body,
                card_id UNINDEXED,
                tokenize = 'unicode61 remove_diacritics 2'
            );
            CREATE TABLE collections (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                query TEXT,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE collection_cards (
                collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
                card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
                added_at INTEGER NOT NULL,
                PRIMARY KEY (collection_id, card_id)
            ) WITHOUT ROWID;
            CREATE TABLE chunk_vectors (
                chunk_id INTEGER PRIMARY KEY REFERENCES chunks(id) ON DELETE CASCADE,
                vec BLOB NOT NULL
            );
            CREATE TABLE shelf_rules (
                shelf_id INTEGER PRIMARY KEY REFERENCES shelves(id) ON DELETE CASCADE,
                rules TEXT NOT NULL
            );
            CREATE TABLE settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            "#,
        )?;
        Ok(())
    }

    /// Consistency repair that runs on every open, independent of schema
    /// version: drop FTS rows whose chunk is gone or was rewritten, which
    /// older builds could leave behind when ids were reused.
    fn repair(&self) -> Result<()> {
        self.conn.execute_batch(
            "DELETE FROM chunks_fts WHERE NOT EXISTS (
                 SELECT 1 FROM chunks ch WHERE ch.id = chunks_fts.chunk_id
                 AND ch.card_id = chunks_fts.card_id AND ch.body = chunks_fts.body
             );
             DELETE FROM notes_fts WHERE card_id NOT IN (SELECT card_id FROM card_notes);",
        )?;
        Ok(())
    }

    /// Additive migration for libraries created before a column existed.
    fn ensure_column(&self, table: &str, column: &str, decl: &str) -> Result<()> {
        let mut stmt = self.conn.prepare(&format!("PRAGMA table_info({table})"))?;
        let names: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        if !names.iter().any(|n| n == column) {
            self.conn
                .execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {decl}"))?;
        }
        Ok(())
    }

    pub fn add_shelf(&self, name: &str, path: &str) -> Result<i64> {
        if name.trim().is_empty() {
            return Err(Error::Invalid("a shelf needs a name".into()));
        }
        if !Path::new(path).exists() {
            return Err(Error::Invalid(format!("no such folder: {path}")));
        }
        self.conn.execute(
            "INSERT INTO shelves (name, path, created_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(path) DO UPDATE SET name = excluded.name",
            params![name.trim(), path, now()],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn remove_shelf(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM shelves WHERE id = ?1", params![id])?;
        self.conn.execute_batch(
            "DELETE FROM chunks WHERE card_id NOT IN (SELECT id FROM cards);
             DELETE FROM chunks_fts WHERE chunk_id NOT IN (SELECT id FROM chunks);",
        )?;
        Ok(())
    }

    pub fn shelves(&self) -> Result<Vec<Shelf>> {
        let mut stmt = self.conn.prepare(
            "SELECT s.id, s.name, s.path, s.indexed_at,
                    (SELECT COUNT(*) FROM cards c WHERE c.shelf_id = s.id)
             FROM shelves s ORDER BY s.name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(Shelf {
                id: r.get(0)?,
                name: r.get(1)?,
                path: r.get(2)?,
                indexed_at: r.get(3)?,
                cards: r.get(4)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn shelf(&self, id: i64) -> Result<Option<Shelf>> {
        Ok(self
            .conn
            .query_row(
                "SELECT id, name, path, indexed_at, (SELECT COUNT(*) FROM cards WHERE shelf_id = shelves.id)
                 FROM shelves WHERE id = ?1",
                params![id],
                |r| {
                    Ok(Shelf {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        path: r.get(2)?,
                        indexed_at: r.get(3)?,
                        cards: r.get(4)?,
                    })
                },
            )
            .optional()?)
    }

    /// Insert or refresh a card and rebuild its chunks. Returns whether the
    /// card was new (for accurate counts) and its id.
    // A card is naturally a row of fields; a params struct would only move the
    // same list one call site over.
    #[allow(clippy::too_many_arguments)]
    pub fn put_card(
        &self,
        shelf_id: i64,
        path: &str,
        title: &str,
        ext: &str,
        kind: &str,
        meta: &str,
        size: i64,
        modified: i64,
        body: &str,
        chunks: &[String],
    ) -> Result<(bool, i64)> {
        let tx = self.conn.unchecked_transaction()?;
        // A refreshed card must not claim that an old image vector describes
        // its new contents. put_visual sets the flag only after persisting one.
        let mut metadata: serde_json::Value = serde_json::from_str(meta)
            .map_err(|e| Error::Invalid(format!("invalid card metadata: {e}")))?;
        let object = metadata
            .as_object_mut()
            .ok_or_else(|| Error::Invalid("card metadata must be an object".into()))?;
        object.remove("visual");
        let meta = metadata.to_string();
        let existing: Option<i64> = self
            .conn
            .query_row("SELECT id FROM cards WHERE path = ?1", params![path], |r| {
                r.get(0)
            })
            .optional()?;

        let card_id = match existing {
            Some(id) => {
                self.conn.execute(
                    "UPDATE cards SET shelf_id=?2, title=?3, ext=?4, size=?5, modified=?6, body=?7, excerpt=?8,
                            kind=?9, meta=?10
                     WHERE id=?1",
                    params![id, shelf_id, title, ext, size, modified, body, crate::text::excerpt(body, 220), kind, meta],
                )?;
                self.conn
                    .execute("DELETE FROM chunks_fts WHERE card_id = ?1", params![id])?;
                self.conn
                    .execute("DELETE FROM chunks WHERE card_id = ?1", params![id])?;
                self.conn
                    .execute("DELETE FROM image_vectors WHERE card_id = ?1", params![id])?;
                id
            }
            None => {
                self.conn.execute(
                    "INSERT INTO cards (shelf_id, path, title, ext, kind, meta, size, modified, body, excerpt, created_at)
                     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                    params![
                        shelf_id,
                        path,
                        title,
                        ext,
                        kind,
                        meta,
                        size,
                        modified,
                        body,
                        crate::text::excerpt(body, 220),
                        now()
                    ],
                )?;
                self.conn.last_insert_rowid()
            }
        };

        // Direct callers also invalidate the incremental cache. Only the
        // indexer can certify that extraction and recognition completed.
        self.conn.execute(
            "DELETE FROM index_fingerprints WHERE card_id = ?1",
            params![card_id],
        )?;
        for (i, chunk) in chunks.iter().enumerate() {
            let vec = semantic::to_bytes(&self.embedder.embed(chunk));
            self.conn.execute(
                "INSERT INTO chunks (card_id, ord, body, vec) VALUES (?1, ?2, ?3, ?4)",
                params![card_id, i as i64, chunk, vec],
            )?;
            let chunk_id = self.conn.last_insert_rowid();
            self.conn.execute(
                "INSERT INTO chunks_fts (body, chunk_id, card_id) VALUES (?1, ?2, ?3)",
                params![chunk, chunk_id, card_id],
            )?;
        }

        tx.commit()?;
        Ok((existing.is_none(), card_id))
    }

    pub(crate) fn index_unchanged(
        &self,
        shelf_id: i64,
        path: &str,
        size: i64,
        modified_ns: &str,
        pipeline: &str,
    ) -> Result<bool> {
        Ok(self.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM index_fingerprints f
             JOIN cards c ON c.id = f.card_id
             WHERE c.shelf_id = ?1 AND c.path = ?2 AND f.size = ?3
               AND f.modified_ns = ?4 AND f.pipeline = ?5 AND f.retry = 0)",
            params![shelf_id, path, size, modified_ns, pipeline],
            |r| r.get(0),
        )?)
    }

    pub(crate) fn put_index_fingerprint(
        &self,
        card_id: i64,
        size: i64,
        modified_ns: &str,
        pipeline: &str,
        retry: bool,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO index_fingerprints (card_id, size, modified_ns, pipeline, retry)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(card_id) DO UPDATE SET size = excluded.size,
             modified_ns = excluded.modified_ns, pipeline = excluded.pipeline,
             retry = excluded.retry",
            params![card_id, size, modified_ns, pipeline, retry],
        )?;
        Ok(())
    }

    pub fn touch_shelf(&self, shelf_id: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE shelves SET indexed_at = ?2 WHERE id = ?1",
            params![shelf_id, now()],
        )?;
        Ok(())
    }

    pub fn forget_missing(&self, shelf_id: i64, keep_paths: &[String]) -> Result<usize> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, path FROM cards WHERE shelf_id = ?1")?;
        let rows: Vec<(i64, String)> = stmt
            .query_map(params![shelf_id], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let keep: std::collections::HashSet<&str> = keep_paths.iter().map(|s| s.as_str()).collect();
        let mut removed = 0;
        for (id, path) in rows {
            if !keep.contains(path.as_str()) {
                self.conn
                    .execute("DELETE FROM cards WHERE id = ?1", params![id])?;
                self.conn
                    .execute("DELETE FROM chunks WHERE card_id = ?1", params![id])?;
                self.conn
                    .execute("DELETE FROM chunks_fts WHERE card_id = ?1", params![id])?;
                removed += 1;
            }
        }
        Ok(removed)
    }

    pub fn card(&self, id: i64) -> Result<Option<CardDetail>> {
        let card = self
            .conn
            .query_row(
                "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt FROM cards WHERE id = ?1",
                params![id],
                map_card,
            )
            .optional()?;
        let Some(card) = card else { return Ok(None) };
        let body: String =
            self.conn
                .query_row("SELECT body FROM cards WHERE id = ?1", params![id], |r| {
                    r.get(0)
                })?;
        let chunks: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM chunks WHERE card_id = ?1",
            params![id],
            |r| r.get(0),
        )?;
        Ok(Some(CardDetail { card, body, chunks }))
    }

    /// The on-disk path of a card, only if it still resolves to a location
    /// inside its shelf. The interface asks to open cards, never raw paths,
    /// so a compromised webview cannot open arbitrary files.
    pub fn card_path_in_shelf(&self, card_id: i64) -> Result<std::path::PathBuf> {
        let (path, root): (String, String) = self
            .conn
            .query_row(
                "SELECT c.path, s.path FROM cards c JOIN shelves s ON s.id = c.shelf_id
                 WHERE c.id = ?1",
                params![card_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?
            .ok_or_else(|| Error::Invalid("that card is no longer in the library".into()))?;
        let canonical = |p: &str| {
            std::fs::canonicalize(p).map_err(|source| Error::Io {
                path: p.to_string(),
                source,
            })
        };
        let file = canonical(&path)?;
        if !file.starts_with(canonical(&root)?) {
            return Err(Error::Invalid(
                "that file now resolves outside its shelf".into(),
            ));
        }
        Ok(file)
    }

    pub fn recent(&self, limit: usize) -> Result<Vec<Card>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt
             FROM cards ORDER BY modified DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], map_card)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn recent_for_shelf(&self, limit: usize, shelf_id: i64) -> Result<Vec<Card>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt
             FROM cards WHERE shelf_id = ?2 ORDER BY modified DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64, shelf_id], map_card)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Hybrid retrieval: FTS5 BM25 for candidates, then a vector-sketch cosine
    /// blended in, then de-duplicated per card. Results carry the best snippet
    /// from their highest-scoring chunk.
    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<Hit>> {
        self.search_with_visual(query, None, limit)
    }

    /// Text search, optionally blended with visual similarity. `query_vec` is
    /// the CLIP text embedding of the query when the visual model is loaded.
    pub fn search_with_visual(
        &self,
        query: &str,
        query_vec: Option<&[f32]>,
        limit: usize,
    ) -> Result<Vec<Hit>> {
        self.search_scoped(query, query_vec, limit, None, None)
    }

    /// Scope every retrieval channel before applying its candidate limit.
    pub fn search_scoped(
        &self,
        query: &str,
        query_vec: Option<&[f32]>,
        limit: usize,
        shelf_id: Option<i64>,
        kind: Option<&str>,
    ) -> Result<Vec<Hit>> {
        let cleaned = query.trim();
        if cleaned.is_empty() {
            return Ok(Vec::new());
        }
        let limit = limit.clamp(1, 200);
        let pool = (limit * 6).max(60);

        let mut hits: Vec<Hit> = Vec::new();
        if let Some(fts_query) = fts_query(cleaned) {
            let mut stmt = self.conn.prepare(
                "SELECT c.id, f.card_id, c.title, c.path, c.ext, c.kind, s.id, s.name,
                        snippet(chunks_fts, 0, '«', '»', '…', 16) AS snip,
                        bm25(chunks_fts) AS rank,
                        f.chunk_id, ch.vec
                 FROM chunks_fts f
                 JOIN chunks ch ON ch.id = f.chunk_id
                 JOIN cards c ON c.id = f.card_id
                 JOIN shelves s ON s.id = c.shelf_id
                 WHERE chunks_fts MATCH ?1
                   AND (?3 IS NULL OR c.shelf_id = ?3)
                   AND (?4 IS NULL OR c.kind = ?4)
                 ORDER BY rank
                 LIMIT ?2",
            )?;
            let qvec = self.embedder.embed(cleaned);
            let rows = stmt.query_map(params![fts_query, pool as i64, shelf_id, kind], |r| {
                let rank: f64 = r.get(9)?;
                let vec: Vec<u8> = r.get(11)?;
                Ok(Hit {
                    card_id: r.get(1)?,
                    chunk_id: r.get(10)?,
                    title: r.get(2)?,
                    path: r.get(3)?,
                    ext: r.get(4)?,
                    kind: r.get(5)?,
                    shelf_id: r.get(6)?,
                    shelf_name: r.get(7)?,
                    snippet: r.get(8)?,
                    score: -rank,
                })
                .map(|mut h: Hit| {
                    let v = semantic::from_bytes(&vec);
                    let sim = semantic::cosine(&qvec, &v) as f64;
                    h.score = h.score.max(0.0) + sim * 3.0;
                    h
                })
            })?;
            hits = rows.collect::<rusqlite::Result<Vec<_>>>()?;
        }

        if hits.is_empty() {
            hits = self.substring_search(cleaned, pool, shelf_id, kind)?;
        }

        if let Some(qvec) = query_vec {
            if !qvec.is_empty() {
                hits.extend(self.visual_search_scoped(qvec, limit, shelf_id, kind)?);
            }
        }

        Ok(dedupe(hits, limit))
    }

    /// Nearest photos by CLIP cosine. Scores are scaled so a strong visual
    /// match (~0.3) competes with a lexical hit instead of being buried.
    pub fn visual_search(&self, query_vec: &[f32], limit: usize) -> Result<Vec<Hit>> {
        self.visual_search_scoped(query_vec, limit, None, None)
    }

    fn visual_search_scoped(
        &self,
        query_vec: &[f32],
        limit: usize,
        shelf_id: Option<i64>,
        kind: Option<&str>,
    ) -> Result<Vec<Hit>> {
        let mut stmt = self.conn.prepare(
            "SELECT c.id, c.title, c.path, c.ext, c.kind, s.id, s.name, v.vec
             FROM image_vectors v
             JOIN cards c ON c.id = v.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE c.kind = 'image' AND (?1 IS NULL OR c.shelf_id = ?1)
               AND (?2 IS NULL OR c.kind = ?2)",
        )?;
        let rows = stmt.query_map(params![shelf_id, kind], |r| {
            let vec: Vec<u8> = r.get(7)?;
            Ok(Hit {
                card_id: r.get(0)?,
                chunk_id: 0,
                title: r.get(1)?,
                path: r.get(2)?,
                ext: r.get(3)?,
                kind: r.get(4)?,
                shelf_id: r.get(5)?,
                shelf_name: r.get(6)?,
                snippet: "Visually similar".into(),
                score: visual::cosine(query_vec, &visual::from_bytes(&vec)) as f64 * 8.0,
            })
        })?;
        let mut hits: Vec<Hit> = rows
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .filter(|h| h.score > 1.0)
            .collect();
        hits.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        hits.truncate(limit);
        Ok(hits)
    }

    pub fn put_visual(&self, card_id: i64, vec: &[f32]) -> Result<()> {
        if vec.len() != 512 || vec.iter().any(|v| !v.is_finite()) || vec.iter().all(|v| *v == 0.0) {
            return Err(Error::Invalid(
                "visual vector must have 512 finite, nonzero dimensions".into(),
            ));
        }
        let tx = self.conn.unchecked_transaction()?;
        let meta: String = self.conn.query_row(
            "SELECT meta FROM cards WHERE id = ?1 AND kind = 'image'",
            params![card_id],
            |r| r.get(0),
        )?;
        let mut metadata: serde_json::Value = serde_json::from_str(&meta)
            .map_err(|e| Error::Invalid(format!("invalid card metadata: {e}")))?;
        let object = metadata
            .as_object_mut()
            .ok_or_else(|| Error::Invalid("card metadata must be an object".into()))?;
        object.insert("visual".into(), serde_json::Value::Bool(true));
        self.conn.execute(
            "INSERT INTO image_vectors (card_id, vec) VALUES (?1, ?2)
             ON CONFLICT(card_id) DO UPDATE SET vec = excluded.vec",
            params![card_id, visual::to_bytes(vec)],
        )?;
        self.conn.execute(
            "UPDATE cards SET meta = ?2 WHERE id = ?1",
            params![card_id, metadata.to_string()],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn has_visual(&self, card_id: i64) -> Result<bool> {
        Ok(self
            .conn
            .query_row(
                "SELECT 1 FROM image_vectors WHERE card_id = ?1",
                params![card_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    /// Photos that still need a visual embedding, newest first.
    pub fn cards_missing_visual(&self, limit: usize) -> Result<Vec<Card>> {
        self.cards_missing_visual_scoped(limit, None)
    }

    pub fn cards_missing_visual_scoped(
        &self,
        limit: usize,
        shelf_id: Option<i64>,
    ) -> Result<Vec<Card>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt
             FROM cards
             WHERE kind = 'image' AND id NOT IN (SELECT card_id FROM image_vectors)
               AND (?2 IS NULL OR shelf_id = ?2)
             ORDER BY modified DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64, shelf_id], map_card)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn visual_count(&self) -> Result<i64> {
        Ok(self
            .conn
            .query_row("SELECT COUNT(*) FROM image_vectors", [], |r| r.get(0))?)
    }

    /// Fallback for queries FTS cannot express (symbols, code fragments, typos).
    fn substring_search(
        &self,
        query: &str,
        pool: usize,
        shelf_id: Option<i64>,
        kind: Option<&str>,
    ) -> Result<Vec<Hit>> {
        let like = format!("%{}%", query.replace('%', "\\%").replace('_', "\\_"));
        let mut stmt = self.conn.prepare(
            "SELECT c.id, ch.id, c.title, c.path, c.ext, c.kind, s.id, s.name, ch.body, ch.vec
             FROM chunks ch
             JOIN cards c ON c.id = ch.card_id
             JOIN shelves s ON s.id = c.shelf_id
             WHERE (ch.body LIKE ?1 ESCAPE '\\' OR c.title LIKE ?1 ESCAPE '\\')
               AND (?3 IS NULL OR c.shelf_id = ?3)
               AND (?4 IS NULL OR c.kind = ?4)
             LIMIT ?2",
        )?;
        let qvec = self.embedder.embed(query);
        let rows = stmt.query_map(params![like, pool as i64, shelf_id, kind], |r| {
            let body: String = r.get(8)?;
            let vec: Vec<u8> = r.get(9)?;
            let sim = semantic::cosine(&qvec, &semantic::from_bytes(&vec)) as f64;
            Ok(Hit {
                card_id: r.get(0)?,
                chunk_id: r.get(1)?,
                title: r.get(2)?,
                path: r.get(3)?,
                ext: r.get(4)?,
                kind: r.get(5)?,
                shelf_id: r.get(6)?,
                shelf_name: r.get(7)?,
                snippet: crate::text::excerpt(&body, 180),
                score: 1.0 + sim,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn stats(&self) -> Result<Stats> {
        let shelves: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM shelves", [], |r| r.get(0))?;
        let (cards, bytes): (i64, i64) = self.conn.query_row(
            "SELECT COUNT(*), COALESCE(SUM(size), 0) FROM cards",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let chunks: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM chunks", [], |r| r.get(0))?;
        let last: Option<i64> =
            self.conn
                .query_row("SELECT MAX(indexed_at) FROM shelves", [], |r| r.get(0))?;
        let mut by_kind = HashMap::new();
        {
            let mut stmt = self
                .conn
                .prepare("SELECT kind, COUNT(*) FROM cards GROUP BY kind")?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
            for row in rows {
                let (k, n) = row?;
                by_kind.insert(k, n);
            }
        }
        Ok(Stats {
            shelves,
            cards,
            chunks,
            bytes,
            last_indexed: last,
            by_kind,
            ocr: crate::extract::note_ocr_available(),
            ocr_engine: None,
            visual: self.visual_count()?,
        })
    }
}

fn map_card(r: &rusqlite::Row<'_>) -> rusqlite::Result<Card> {
    Ok(Card {
        id: r.get(0)?,
        shelf_id: r.get(1)?,
        title: r.get(2)?,
        path: r.get(3)?,
        ext: r.get(4)?,
        kind: r.get(5)?,
        meta: r.get(6)?,
        size: r.get(7)?,
        modified: r.get(8)?,
        excerpt: r.get(9)?,
    })
}

/// Turn free text into a safe FTS5 query: every token quoted, last token gets a
/// prefix star so "predict" finds "prediction".
fn fts_query(input: &str) -> Option<String> {
    let tokens: Vec<String> = input
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect();
    if tokens.is_empty() {
        return None;
    }
    let mut parts = Vec::with_capacity(tokens.len());
    for (i, tok) in tokens.iter().enumerate() {
        let escaped = tok.replace('"', "\"\"");
        if i + 1 == tokens.len() {
            parts.push(format!("\"{escaped}\"*"));
        } else {
            parts.push(format!("\"{escaped}\""));
        }
    }
    Some(parts.join(" OR "))
}

fn dedupe(hits: Vec<Hit>, limit: usize) -> Vec<Hit> {
    let mut best: HashMap<i64, Hit> = HashMap::new();
    for hit in hits {
        match best.get(&hit.card_id) {
            Some(existing) if existing.score >= hit.score => {}
            _ => {
                best.insert(hit.card_id, hit);
            }
        }
    }
    let mut out: Vec<Hit> = best.into_values().collect();
    out.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    out.truncate(limit);
    out
}

#[path = "curation.rs"]
mod curation;
pub use curation::{Collection, ShelfRules};

#[cfg(test)]
mod tests {
    use super::*;

    fn seeded() -> Store {
        let s = Store::in_memory().unwrap();
        s.add_shelf("Research", &crate::test_root()).unwrap();
        s.put_card(
            1,
            "/tmp/outage.md",
            "Outage prediction",
            "md",
            "doc",
            "{}",
            120,
            1,
            "Predicting power outages with solar and battery storage.",
            &["Predicting power outages with solar and battery storage.".into()],
        )
        .unwrap();
        s.put_card(
            1,
            "/tmp/quantum.md",
            "Quantum chromodynamics",
            "md",
            "doc",
            "{}",
            90,
            1,
            "Gluon scattering and the strong force.",
            &["Gluon scattering and the strong force.".into()],
        )
        .unwrap();
        s
    }

    #[test]
    fn finds_relevant_card() {
        let s = seeded();
        let hits = s.search("outage", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].title, "Outage prediction");
        assert!(hits[0].snippet.contains('«'));
    }

    #[test]
    fn prefix_search_matches_word_stems() {
        let s = seeded();
        let hits = s.search("predict", 10).unwrap();
        assert_eq!(hits[0].title, "Outage prediction");
    }

    #[test]
    fn falls_back_to_substring_for_symbols() {
        let s = seeded();
        let hits = s.search("battery storage", 10).unwrap();
        assert!(!hits.is_empty());
    }

    #[test]
    fn stats_reflect_content() {
        let s = seeded();
        let st = s.stats().unwrap();
        assert_eq!(st.cards, 2);
        assert_eq!(st.shelves, 1);
    }

    #[test]
    fn reindexing_does_not_duplicate() {
        let s = seeded();
        s.put_card(
            1,
            "/tmp/outage.md",
            "Outage prediction",
            "md",
            "doc",
            "{}",
            120,
            1,
            "Predicting power outages with solar and battery storage.",
            &["Predicting power outages with solar and battery storage.".into()],
        )
        .unwrap();
        assert_eq!(s.stats().unwrap().cards, 2);
        assert_eq!(s.stats().unwrap().chunks, 2);
    }
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod regression_tests;

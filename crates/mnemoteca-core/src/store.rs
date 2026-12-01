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
    /// Retrieval channels that found this card: lexical, sketch, semantic,
    /// visual or filter. Drives the "why this result" hint.
    #[serde(default)]
    pub channels: Vec<String>,
    /// Other passages of this file that matched the words, folded into this
    /// one result ("2 more passages"). Counted within the lexical pool.
    #[serde(default)]
    pub more_passages: u32,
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
pub const SCHEMA_VERSION: i64 = 4;

type Migration = fn(&Store) -> Result<()>;
const MIGRATIONS: &[Migration] = &[
    Store::migration_1,
    Store::migration_2,
    Store::migration_3,
    Store::migration_4,
];

pub struct Store {
    conn: Connection,
    embedder: HashedEmbedder,
    /// Learned passage vectors held in memory for this connection; see
    /// search::VectorCache. Rebuilt whenever the database changes.
    vectors: std::cell::RefCell<Option<search::VectorCache>>,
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
            vectors: Default::default(),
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
        // Overwrite deleted content with zeros instead of leaving it in free
        // pages, so removing a shelf or forgetting a file really removes its
        // text from the database file (WAL frames are zeroed on checkpoint).
        conn.pragma_update(None, "secure_delete", "ON")?;
        let store = Self {
            conn,
            embedder: HashedEmbedder::new(),
            vectors: Default::default(),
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

    /// v3: duplicate detection. SHA-256 of the file bytes, and a 64-bit
    /// difference hash for photos (stored as a signed integer).
    fn migration_3(&self) -> Result<()> {
        self.ensure_column("cards", "content_hash", "TEXT")?;
        self.ensure_column("cards", "dhash", "INTEGER")?;
        self.conn.execute_batch(
            "CREATE INDEX IF NOT EXISTS cards_by_hash ON cards(content_hash)
                 WHERE content_hash IS NOT NULL;",
        )?;
        Ok(())
    }

    /// v4: a persistent fts5vocab view of the passage index. It stores no
    /// data, but must exist in the schema: read-only connections (search,
    /// answers, the CLI) cannot create one on demand, not even in temp.
    fn migration_4(&self) -> Result<()> {
        self.conn.execute_batch(
            "CREATE VIRTUAL TABLE IF NOT EXISTS chunks_vocab
                 USING fts5vocab(chunks_fts, 'row');",
        )?;
        Ok(())
    }

    pub fn set_fingerprints(
        &self,
        card_id: i64,
        content_hash: Option<&str>,
        dhash: Option<u64>,
    ) -> Result<()> {
        self.conn.execute(
            "UPDATE cards SET content_hash = ?2, dhash = ?3 WHERE id = ?1",
            params![card_id, content_hash, dhash.map(|d| d as i64)],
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
        // One separator style per platform: a shelf typed as D:/a/b on
        // Windows would otherwise give card paths like D:/a/b\c.jpg.
        let normalised: std::path::PathBuf = Path::new(path).components().collect();
        let path = normalised.to_string_lossy();
        let path = path.as_ref();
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
             DELETE FROM chunks_fts WHERE chunk_id NOT IN (SELECT id FROM chunks);
             DELETE FROM notes_fts WHERE card_id NOT IN (SELECT id FROM cards);",
        )?;
        self.compact()
    }

    /// Remove one card and everything derived from it (passages, vectors,
    /// tags, notes, collection memberships). The file itself is untouched.
    pub fn forget_card(&self, card_id: i64) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        self.conn.execute(
            "DELETE FROM chunks_fts WHERE card_id = ?1",
            params![card_id],
        )?;
        self.conn
            .execute("DELETE FROM notes_fts WHERE card_id = ?1", params![card_id])?;
        self.conn
            .execute("DELETE FROM cards WHERE id = ?1", params![card_id])?;
        tx.commit()?;
        Ok(())
    }

    /// Fold the WAL back into the main file (secure_delete zeroes freed
    /// pages there) and shrink it. Slow on big libraries; call after bulk
    /// removal, not per card.
    pub fn compact(&self) -> Result<()> {
        self.conn
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;")?;
        Ok(())
    }

    /// Consistent snapshot of the whole library (SQLite online backup), safe
    /// while other connections read or write.
    pub fn backup_to(&self, dest: &Path) -> Result<()> {
        if dest.exists() {
            return Err(Error::Invalid(format!(
                "{} already exists; choose a new file",
                dest.display()
            )));
        }
        let mut out = Connection::open(dest).map_err(|e| Error::Open(e.to_string()))?;
        let backup = rusqlite::backup::Backup::new(&self.conn, &mut out)?;
        backup.run_to_completion(256, std::time::Duration::from_millis(5), None)?;
        Ok(())
    }

    /// Check that `path` is a Mnemoteca library this build can open, without
    /// modifying it. Used before restoring a backup.
    pub fn inspect_backup(path: &Path) -> Result<(i64, i64)> {
        let conn = Connection::open_with_flags(
            path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|e| Error::Open(e.to_string()))?;
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if version > SCHEMA_VERSION {
            return Err(Error::Invalid(
                "that backup was made by a newer Mnemoteca".into(),
            ));
        }
        let cards: i64 = conn
            .query_row("SELECT COUNT(*) FROM cards", [], |r| r.get(0))
            .map_err(|_| Error::Invalid("that file is not a Mnemoteca library".into()))?;
        let ok: String = conn.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
        if ok != "ok" {
            return Err(Error::Invalid(format!("that backup is damaged: {ok}")));
        }
        Ok((version, cards))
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

    /// A card in this shelf with the same file bytes whose file is gone: the
    /// file was moved or renamed. Its id (and so its tags, notes and
    /// collections) can follow the file to `new_path`.
    pub fn moved_card(
        &self,
        shelf_id: i64,
        content_hash: &str,
        new_path: &str,
    ) -> Result<Option<i64>> {
        let exists: bool = self.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM cards WHERE path = ?1)",
            params![new_path],
            |r| r.get(0),
        )?;
        if exists {
            return Ok(None);
        }
        let mut stmt = self.conn.prepare(
            "SELECT id, path FROM cards WHERE shelf_id = ?1 AND content_hash = ?2 ORDER BY id",
        )?;
        let rows: Vec<(i64, String)> = stmt
            .query_map(params![shelf_id, content_hash], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows
            .into_iter()
            .find(|(_, path)| !Path::new(path).exists())
            .map(|(id, _)| id))
    }

    /// Point a card at its file's new location (the next put_card refreshes it).
    pub fn move_card(&self, card_id: i64, new_path: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE cards SET path = ?2 WHERE id = ?1",
            params![card_id, new_path],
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

    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<Hit>> {
        self.search_scoped(query, None, limit, None, None)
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

    /// Store learned vectors for a card's passages, in passage order.
    pub fn put_chunk_vectors(&self, card_id: i64, vectors: &[Vec<f32>]) -> Result<usize> {
        let mut stmt = self
            .conn
            .prepare("SELECT id FROM chunks WHERE card_id = ?1 ORDER BY ord")?;
        let ids: Vec<i64> = stmt
            .query_map(params![card_id], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        if ids.len() != vectors.len() {
            return Err(Error::Invalid(format!(
                "card {card_id} has {} passages but {} vectors",
                ids.len(),
                vectors.len()
            )));
        }
        let tx = self.conn.unchecked_transaction()?;
        for (id, v) in ids.iter().zip(vectors) {
            self.put_chunk_vector(*id, v)?;
        }
        tx.commit()?;
        Ok(ids.len())
    }

    pub fn put_chunk_vector(&self, chunk_id: i64, v: &[f32]) -> Result<()> {
        if v.len() != crate::textembed::DIM || v.iter().any(|x| !x.is_finite()) {
            return Err(Error::Invalid(
                "text vector must have 384 finite dimensions".into(),
            ));
        }
        self.conn.execute(
            "INSERT INTO chunk_vectors (chunk_id, vec) VALUES (?1, ?2)
             ON CONFLICT(chunk_id) DO UPDATE SET vec = excluded.vec",
            params![chunk_id, crate::textembed::quantize(v)],
        )?;
        Ok(())
    }

    /// Passages still lacking a learned vector, newest cards first.
    pub fn chunks_missing_vectors(
        &self,
        limit: usize,
        shelf_id: Option<i64>,
    ) -> Result<Vec<(i64, String)>> {
        let mut stmt = self.conn.prepare(
            "SELECT ch.id, ch.body FROM chunks ch JOIN cards c ON c.id = ch.card_id
             WHERE NOT EXISTS (SELECT 1 FROM chunk_vectors v WHERE v.chunk_id = ch.id)
               AND (?2 IS NULL OR c.shelf_id = ?2)
             ORDER BY c.modified DESC, ch.ord LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64, shelf_id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn text_vector_counts(&self) -> Result<(i64, i64)> {
        Ok(self.conn.query_row(
            "SELECT (SELECT COUNT(*) FROM chunk_vectors), (SELECT COUNT(*) FROM chunks)",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?)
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

#[path = "answer.rs"]
pub mod answer;
#[path = "curation.rs"]
mod curation;
#[path = "search.rs"]
pub mod search;
#[path = "similar.rs"]
pub mod similar;
#[path = "timeline.rs"]
pub mod timeline;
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

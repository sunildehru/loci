//! What people add on top of their files: tags, notes, collections, and
//! per-shelf rules. All of it lives in the library database (not webview
//! storage), cascades with its card or shelf, and survives re-extraction.

use super::{map_card, Store};
use crate::{now, Card, Error, Result};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Collection {
    pub id: i64,
    pub name: String,
    /// A smart collection is a saved query; a manual one has none.
    pub query: Option<String>,
    pub cards: i64,
    pub created_at: i64,
}

/// Per-shelf indexing and privacy choices.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
#[serde(default)]
pub struct ShelfRules {
    /// Glob patterns relative to the shelf root, e.g. `*.log` or `drafts/**`.
    /// (Doc comments become JSDoc: never write a star followed by a slash.)
    pub exclude: Vec<String>,
    /// Honour .gitignore / .ignore files found in the shelf.
    pub use_gitignore: bool,
    /// Re-index changed files automatically while the app runs.
    pub watch: bool,
    /// Keep GPS coordinates from photo EXIF.
    pub store_gps: bool,
    /// Round stored GPS to ~1 km (2 decimal places) when kept.
    pub round_gps: bool,
    /// Keep camera, lens and exposure details from photo EXIF.
    pub store_camera: bool,
    /// Skip files larger than this many MiB (0 = engine default).
    pub max_file_mb: u32,
}

impl Default for ShelfRules {
    fn default() -> Self {
        Self {
            exclude: Vec::new(),
            use_gitignore: true,
            watch: true,
            store_gps: true,
            round_gps: false,
            store_camera: true,
            max_file_mb: 0,
        }
    }
}

/// Tags are short, lowercase, and trimmed; `#` is decoration, not content.
pub fn normalise_tag(tag: &str) -> Option<String> {
    let t: String = tag
        .trim()
        .trim_start_matches('#')
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join("-");
    (!t.is_empty() && t.chars().count() <= 48).then_some(t)
}

impl Store {
    // ---- tags -----------------------------------------------------------

    pub fn tags_for(&self, card_id: i64) -> Result<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT tag FROM card_tags WHERE card_id = ?1 ORDER BY tag")?;
        let rows = stmt.query_map(params![card_id], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Replace a card's tags. Returns the normalised set.
    pub fn set_tags(&self, card_id: i64, tags: &[String]) -> Result<Vec<String>> {
        let mut clean: Vec<String> = tags.iter().filter_map(|t| normalise_tag(t)).collect();
        clean.sort();
        clean.dedup();
        let tx = self.conn.unchecked_transaction()?;
        self.conn
            .execute("DELETE FROM card_tags WHERE card_id = ?1", params![card_id])?;
        for tag in &clean {
            self.conn.execute(
                "INSERT INTO card_tags (card_id, tag) VALUES (?1, ?2)",
                params![card_id, tag],
            )?;
        }
        tx.commit()?;
        Ok(clean)
    }

    /// Every tag in the library with its card count, most used first.
    pub fn all_tags(&self) -> Result<Vec<(String, i64)>> {
        let mut stmt = self.conn.prepare(
            "SELECT tag, COUNT(*) FROM card_tags GROUP BY tag ORDER BY COUNT(*) DESC, tag",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    // ---- notes ----------------------------------------------------------

    pub fn note_for(&self, card_id: i64) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row(
                "SELECT body FROM card_notes WHERE card_id = ?1",
                params![card_id],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Set (or, with empty text, clear) a card's note. Notes are searchable.
    pub fn set_note(&self, card_id: i64, body: &str) -> Result<()> {
        let body = body.trim();
        if body.chars().count() > 20_000 {
            return Err(Error::Invalid(
                "notes are limited to 20,000 characters".into(),
            ));
        }
        let tx = self.conn.unchecked_transaction()?;
        self.conn
            .execute("DELETE FROM notes_fts WHERE card_id = ?1", params![card_id])?;
        if body.is_empty() {
            self.conn.execute(
                "DELETE FROM card_notes WHERE card_id = ?1",
                params![card_id],
            )?;
        } else {
            self.conn.execute(
                "INSERT INTO card_notes (card_id, body, updated_at) VALUES (?1, ?2, ?3)
                 ON CONFLICT(card_id) DO UPDATE SET body = excluded.body,
                 updated_at = excluded.updated_at",
                params![card_id, body, now()],
            )?;
            self.conn.execute(
                "INSERT INTO notes_fts (body, card_id) VALUES (?1, ?2)",
                params![body, card_id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    // ---- collections ----------------------------------------------------

    pub fn collections(&self) -> Result<Vec<Collection>> {
        let mut stmt = self.conn.prepare(
            "SELECT c.id, c.name, c.query, c.created_at,
                    (SELECT COUNT(*) FROM collection_cards cc WHERE cc.collection_id = c.id)
             FROM collections c ORDER BY c.name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(Collection {
                id: r.get(0)?,
                name: r.get(1)?,
                query: r.get(2)?,
                created_at: r.get(3)?,
                cards: r.get(4)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn create_collection(&self, name: &str, query: Option<&str>) -> Result<i64> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::Invalid("a collection needs a name".into()));
        }
        let query = query.map(str::trim).filter(|q| !q.is_empty());
        self.conn.execute(
            "INSERT INTO collections (name, query, created_at) VALUES (?1, ?2, ?3)",
            params![name, query, now()],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn rename_collection(&self, id: i64, name: &str) -> Result<()> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::Invalid("a collection needs a name".into()));
        }
        self.conn.execute(
            "UPDATE collections SET name = ?2 WHERE id = ?1",
            params![id, name],
        )?;
        Ok(())
    }

    pub fn delete_collection(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM collections WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn add_to_collection(&self, id: i64, card_id: i64) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO collection_cards (collection_id, card_id, added_at)
             VALUES (?1, ?2, ?3)",
            params![id, card_id, now()],
        )?;
        Ok(())
    }

    pub fn remove_from_collection(&self, id: i64, card_id: i64) -> Result<()> {
        self.conn.execute(
            "DELETE FROM collection_cards WHERE collection_id = ?1 AND card_id = ?2",
            params![id, card_id],
        )?;
        Ok(())
    }

    /// Cards pinned to a manual collection, most recently added first.
    pub fn collection_cards(&self, id: i64, limit: usize) -> Result<Vec<Card>> {
        let mut stmt = self.conn.prepare(
            "SELECT c.id, c.shelf_id, c.title, c.path, c.ext, c.kind, c.meta, c.size,
                    c.modified, c.excerpt
             FROM collection_cards cc JOIN cards c ON c.id = cc.card_id
             WHERE cc.collection_id = ?1 ORDER BY cc.added_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![id, limit as i64], map_card)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn collections_for(&self, card_id: i64) -> Result<Vec<i64>> {
        let mut stmt = self
            .conn
            .prepare("SELECT collection_id FROM collection_cards WHERE card_id = ?1")?;
        let rows = stmt.query_map(params![card_id], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    // ---- shelf rules & settings ------------------------------------------

    pub fn shelf_rules(&self, shelf_id: i64) -> Result<ShelfRules> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT rules FROM shelf_rules WHERE shelf_id = ?1",
                params![shelf_id],
                |r| r.get(0),
            )
            .optional()?;
        Ok(raw
            .and_then(|r| serde_json::from_str(&r).ok())
            .unwrap_or_default())
    }

    pub fn set_shelf_rules(&self, shelf_id: i64, rules: &ShelfRules) -> Result<()> {
        for pattern in &rules.exclude {
            globset::Glob::new(pattern)
                .map_err(|e| Error::Invalid(format!("bad exclude pattern {pattern:?}: {e}")))?;
        }
        let json = serde_json::to_string(rules)
            .map_err(|e| Error::Invalid(format!("could not save shelf rules: {e}")))?;
        self.conn.execute(
            "INSERT INTO shelf_rules (shelf_id, rules) VALUES (?1, ?2)
             ON CONFLICT(shelf_id) DO UPDATE SET rules = excluded.rules",
            params![shelf_id, json],
        )?;
        Ok(())
    }

    pub fn setting(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |r| r.get(0),
            )
            .optional()?)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store_with_card() -> (Store, i64) {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let (_, id) = s
            .put_card(
                1,
                "/x/receipt.png",
                "Receipt",
                "png",
                "image",
                "{}",
                10,
                0,
                "coffee 4.50",
                &["coffee 4.50".to_string()],
            )
            .unwrap();
        (s, id)
    }

    #[test]
    fn tags_are_normalised_deduplicated_and_survive_reextraction() {
        let (s, id) = store_with_card();
        let tags = s
            .set_tags(
                id,
                &[
                    "#Receipts".into(),
                    "receipts".into(),
                    " Tax  2024 ".into(),
                    "".into(),
                ],
            )
            .unwrap();
        assert_eq!(tags, ["receipts", "tax-2024"]);
        // Re-extraction updates the same card row, so tags stay attached.
        s.put_card(
            1,
            "/x/receipt.png",
            "Receipt",
            "png",
            "image",
            "{}",
            11,
            1,
            "new",
            &["new".into()],
        )
        .unwrap();
        assert_eq!(s.tags_for(id).unwrap(), ["receipts", "tax-2024"]);
        assert_eq!(s.all_tags().unwrap()[0], ("receipts".to_string(), 1));
    }

    #[test]
    fn notes_set_replace_and_clear() {
        let (s, id) = store_with_card();
        s.set_note(id, "  lunch with Ana  ").unwrap();
        assert_eq!(s.note_for(id).unwrap().as_deref(), Some("lunch with Ana"));
        s.set_note(id, "dinner").unwrap();
        let fts: i64 = s
            .conn
            .query_row("SELECT COUNT(*) FROM notes_fts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(fts, 1, "replacing a note must not leave a stale FTS row");
        s.set_note(id, "").unwrap();
        assert_eq!(s.note_for(id).unwrap(), None);
    }

    #[test]
    fn collections_hold_cards_and_cascade() {
        let (s, id) = store_with_card();
        let c = s.create_collection("Taxes", None).unwrap();
        s.add_to_collection(c, id).unwrap();
        s.add_to_collection(c, id).unwrap();
        assert_eq!(s.collections().unwrap()[0].cards, 1);
        assert_eq!(s.collection_cards(c, 10).unwrap()[0].id, id);
        assert_eq!(s.collections_for(id).unwrap(), [c]);
        s.remove_shelf(1).unwrap();
        assert_eq!(s.collections().unwrap()[0].cards, 0);
        assert!(s.create_collection("  ", None).is_err());
    }

    #[test]
    fn shelf_rules_round_trip_and_reject_bad_globs() {
        let (s, _) = store_with_card();
        assert_eq!(s.shelf_rules(1).unwrap(), ShelfRules::default());
        let rules = ShelfRules {
            exclude: vec!["**/*.log".into()],
            store_gps: false,
            ..Default::default()
        };
        s.set_shelf_rules(1, &rules).unwrap();
        assert_eq!(s.shelf_rules(1).unwrap(), rules);
        let bad = ShelfRules {
            exclude: vec!["[".into()],
            ..Default::default()
        };
        assert!(s.set_shelf_rules(1, &bad).is_err());
    }
}

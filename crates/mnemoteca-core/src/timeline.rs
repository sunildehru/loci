//! Browsing by time and place: month buckets and geotagged photos.

use super::Store;
use crate::Result;
use rusqlite::params;
use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct MonthBucket {
    /// "2024-03"
    pub month: String,
    pub cards: i64,
    pub photos: i64,
}

/// Files changed on one local calendar day.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct DayBucket {
    /// "2026-12-07", in the computer's local time.
    pub day: String,
    pub cards: i64,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Place {
    pub card_id: i64,
    pub title: String,
    pub path: String,
    pub lat: f64,
    pub lon: f64,
    pub taken_at: Option<i64>,
}

/// Photo capture time when known, else file modification time.
const WHEN: &str = "COALESCE(json_extract(meta, '$.taken_at'), modified)";

impl Store {
    /// Cards per calendar month (UTC), newest first.
    pub fn timeline(&self, shelf_id: Option<i64>) -> Result<Vec<MonthBucket>> {
        let sql = format!(
            "SELECT strftime('%Y-%m', {WHEN}, 'unixepoch') AS m, COUNT(*),
                    SUM(kind = 'image')
             FROM cards WHERE (?1 IS NULL OR shelf_id = ?1) AND {WHEN} > 0
             GROUP BY m ORDER BY m DESC"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params![shelf_id], |r| {
            Ok(MonthBucket {
                month: r.get(0)?,
                cards: r.get(1)?,
                photos: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Files changed per local calendar day since `since` (Unix seconds),
    /// newest first. Days with no changes are left out. This is the
    /// library's recent rhythm, so it counts by modification time, not by
    /// when a photograph was taken.
    pub fn days(&self, since: i64, shelf_id: Option<i64>) -> Result<Vec<DayBucket>> {
        let mut stmt = self.conn.prepare(
            "SELECT strftime('%Y-%m-%d', modified, 'unixepoch', 'localtime') AS d, COUNT(*)
             FROM cards WHERE modified >= ?1 AND (?2 IS NULL OR shelf_id = ?2)
             GROUP BY d ORDER BY d DESC",
        )?;
        let rows = stmt.query_map(params![since, shelf_id], |r| {
            Ok(DayBucket {
                day: r.get(0)?,
                cards: r.get(1)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Cards from one month ("2024-03"), newest first.
    pub fn month_cards(
        &self,
        month: &str,
        shelf_id: Option<i64>,
        limit: usize,
    ) -> Result<Vec<crate::Card>> {
        let sql = format!(
            "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt
             FROM cards WHERE strftime('%Y-%m', {WHEN}, 'unixepoch') = ?1
               AND (?2 IS NULL OR shelf_id = ?2)
             ORDER BY {WHEN} DESC LIMIT ?3"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params![month, shelf_id, limit as i64], super::map_card)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Files from this calendar day (UTC month and day) in earlier years,
    /// newest year first: photos by capture date, everything else by when
    /// it last changed. `today` is Unix seconds.
    pub fn on_this_day(&self, today: i64, limit: usize) -> Result<Vec<crate::Card>> {
        let sql = format!(
            "SELECT id, shelf_id, title, path, ext, kind, meta, size, modified, excerpt
             FROM cards
             WHERE strftime('%m-%d', {WHEN}, 'unixepoch') = strftime('%m-%d', ?1, 'unixepoch')
               AND strftime('%Y', {WHEN}, 'unixepoch') < strftime('%Y', ?1, 'unixepoch')
             ORDER BY {WHEN} DESC, kind = 'image' DESC LIMIT ?2"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params![today, limit as i64], super::map_card)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Every photo with stored GPS (as the shelf's privacy rules allowed).
    pub fn places(&self, shelf_id: Option<i64>) -> Result<Vec<Place>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, path, json_extract(meta, '$.gps.lat'), json_extract(meta, '$.gps.lon'),
                    json_extract(meta, '$.taken_at')
             FROM cards WHERE json_extract(meta, '$.gps') IS NOT NULL
               AND (?1 IS NULL OR shelf_id = ?1)
             ORDER BY COALESCE(json_extract(meta, '$.taken_at'), modified) DESC LIMIT 20000",
        )?;
        let rows = stmt.query_map(params![shelf_id], |r| {
            Ok(Place {
                card_id: r.get(0)?,
                title: r.get(1)?,
                path: r.get(2)?,
                lat: r.get(3)?,
                lon: r.get(4)?,
                taken_at: r.get(5)?,
            })
        })?;
        Ok(rows
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .filter(|p| p.lat.abs() <= 90.0 && p.lon.abs() <= 180.0)
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn months_prefer_capture_time_and_places_need_gps() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let put = |path: &str, kind: &str, meta: &str, modified: i64| {
            s.put_card(
                1,
                path,
                path,
                "x",
                kind,
                meta,
                1,
                modified,
                "body",
                &["body".into()],
            )
            .unwrap()
            .1
        };
        // Modified in 2025 but taken in March 2024: belongs to 2024-03.
        let photo = put(
            "/p.jpg",
            "image",
            r#"{"taken_at":1709856000,"gps":{"lat":38.7,"lon":-9.1}}"#,
            1_740_000_000,
        );
        put("/a.md", "doc", "{}", 1_709_900_000);
        put("/b.md", "doc", "{}", 1_740_000_000);
        let t = s.timeline(None).unwrap();
        assert_eq!(
            t,
            [
                MonthBucket {
                    month: "2025-02".into(),
                    cards: 1,
                    photos: 0
                },
                MonthBucket {
                    month: "2024-03".into(),
                    cards: 2,
                    photos: 1
                },
            ]
        );
        assert_eq!(s.month_cards("2024-03", None, 10).unwrap().len(), 2);
        let places = s.places(None).unwrap();
        assert_eq!(places.len(), 1);
        assert_eq!((places[0].card_id, places[0].lat), (photo, 38.7));
    }

    #[test]
    fn on_this_day_finds_earlier_years_only() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let put = |path: &str, modified: i64| {
            s.put_card(
                1,
                path,
                path,
                "md",
                "doc",
                "{}",
                1,
                modified,
                "b",
                &["b".into()],
            )
            .unwrap()
            .1
        };
        let today = 1_765_108_800; // 2025-12-07 12:00 UTC
        let last_year = put("/2024.md", 1_733_572_800); // 2024-12-07 12:00
        let older = put("/2021.md", 1_638_878_400); // 2021-12-07 12:00
        put("/today.md", today); // this year: not a memory yet
        put("/next-day.md", 1_733_659_200); // 2024-12-08
        let ids: Vec<i64> = s
            .on_this_day(today, 10)
            .unwrap()
            .iter()
            .map(|c| c.id)
            .collect();
        assert_eq!(ids, [last_year, older]);
    }

    #[test]
    fn days_count_recent_changes_per_day() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        // Noon UTC keeps each file on the same calendar day in any time zone.
        let noon = |day: i64| 1_796_558_400 + day * 86_400; // 2026-12-06 12:00 UTC
        for (i, day) in [0i64, 0, 0, -2, -9].into_iter().enumerate() {
            s.put_card(
                1,
                &format!("/f{i}.md"),
                "f",
                "md",
                "doc",
                "{}",
                1,
                noon(day),
                "b",
                &["b".into()],
            )
            .unwrap();
        }
        let days = s.days(noon(-7) - 43_200, None).unwrap();
        let counts: Vec<i64> = days.iter().map(|d| d.cards).collect();
        assert_eq!(counts, vec![3, 1], "{days:?}");
        assert!(days[0].day > days[1].day);
        assert!(s.days(noon(-7), Some(99)).unwrap().is_empty());
    }
}

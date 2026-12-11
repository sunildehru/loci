//! The search box language.
//!
//! Plain words are required (AND), with an OR fallback when nothing matches
//! all of them. On top of that:
//!
//! | Syntax                         | Meaning                                         |
//! |--------------------------------|-------------------------------------------------|
//! | `"exact phrase"`               | words adjacent, in order                        |
//! | `-word`, `-"a phrase"`         | exclude                                         |
//! | `kind:pdf` `type:image`        | file family (repeatable: any of)                |
//! | `ext:md`                       | extension (repeatable)                          |
//! | `shelf:work`                   | shelf name, case-insensitive prefix             |
//! | `after:2024-03` `before:2025`  | date (photo capture time, else file modified)   |
//! | `size:>5mb` `size:<200kb`      | file size                                       |
//! | `has:ocr` `has:gps` `has:visual` `has:tags` | capability/metadata present        |
//! | `tag:receipts`                 | user tag (repeatable: all of)                   |
//!
//! Unknown `field:value` pairs are treated as ordinary words, so pasting a
//! URL or `std::io` still searches for it.

use serde::Serialize;

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Query {
    /// Free words, lowercased, in order.
    pub terms: Vec<String>,
    pub phrases: Vec<String>,
    pub excluded: Vec<String>,
    pub kinds: Vec<String>,
    pub exts: Vec<String>,
    pub shelves: Vec<String>,
    pub tags: Vec<String>,
    /// Unix seconds, inclusive lower bound.
    pub after: Option<i64>,
    /// Unix seconds, exclusive upper bound.
    pub before: Option<i64>,
    pub min_size: Option<i64>,
    pub max_size: Option<i64>,
    pub has: Vec<String>,
}

const KINDS: &[&str] = &[
    "doc", "code", "pdf", "image", "sheet", "slide", "media", "archive", "file",
];
const HAS: &[&str] = &["ocr", "gps", "visual", "tags", "notes"];

/// Function words that carry no topic. Dropped only from the any-word (OR)
/// fallback, where one of them would otherwise match nearly every file; an
/// all-words query still requires them, so "to be or not" keeps working.
const STOPWORDS: &[&str] = &[
    "a", "about", "an", "and", "are", "as", "at", "be", "by", "can", "did", "do", "does", "for",
    "from", "had", "has", "have", "how", "i", "if", "in", "into", "is", "it", "its", "me", "my",
    "of", "on", "or", "our", "so", "that", "the", "their", "them", "there", "they", "this", "to",
    "was", "we", "were", "what", "when", "where", "which", "who", "why", "will", "with", "you",
    "your", // Spanish, the interface's second language; stored accent-folded.
    "al", "como", "con", "cual", "cuando", "de", "del", "donde", "el", "en", "era", "es", "esa",
    "ese", "eso", "esta", "este", "esto", "fue", "hay", "la", "las", "le", "les", "lo", "los",
    "mis", "muy", "o", "para", "pero", "por", "que", "quien", "se", "son", "su", "sus", "tu",
    "tus", "un", "una", "unas", "unos", "y", "ya",
];

pub fn is_stopword(w: &str) -> bool {
    // Most words are ASCII and need no folding (which normalises and allocates).
    STOPWORDS.contains(&w) || (!w.is_ascii() && STOPWORDS.contains(&fold(w).as_str()))
}

impl Query {
    pub fn parse(input: &str) -> Self {
        let mut q = Query::default();
        for token in tokenize(input) {
            match token {
                Token::Phrase { text, negated } => {
                    let words = words(&text);
                    if words.is_empty() {
                        continue;
                    }
                    let phrase = words.join(" ");
                    if negated {
                        q.excluded.push(phrase);
                    } else if words.len() == 1 {
                        q.terms.push(phrase);
                    } else {
                        q.phrases.push(phrase);
                    }
                }
                Token::Word { text, negated } => {
                    if !negated && q.apply_field(&text) {
                        continue;
                    }
                    let words = words(&text);
                    if negated {
                        q.excluded.extend(words);
                    } else {
                        q.terms.extend(words);
                    }
                }
            }
        }
        q
    }

    /// Whether any constraint beyond words was given.
    pub fn has_filters(&self) -> bool {
        !(self.kinds.is_empty()
            && self.exts.is_empty()
            && self.shelves.is_empty()
            && self.tags.is_empty()
            && self.has.is_empty()
            && self.after.is_none()
            && self.before.is_none()
            && self.min_size.is_none()
            && self.max_size.is_none())
    }

    /// Words a semantic model should see: terms and phrases, no operators.
    pub fn semantic_text(&self) -> String {
        let mut parts: Vec<&str> = self.terms.iter().map(String::as_str).collect();
        parts.extend(self.phrases.iter().map(String::as_str));
        parts.join(" ")
    }

    pub fn is_empty(&self) -> bool {
        self.terms.is_empty() && self.phrases.is_empty()
    }

    /// FTS5 expression. `strict` requires every term; otherwise any term.
    /// Phrases are always required and exclusions always applied. The last
    /// free term is a prefix match so "predict" finds "prediction".
    pub fn fts(&self, strict: bool) -> Option<String> {
        let mut required: Vec<String> = self.phrases.iter().map(|p| quote(p)).collect();
        // The OR fallback ignores stopwords unless they are all there is.
        let content: Vec<&String> = self.terms.iter().filter(|t| !is_stopword(t)).collect();
        let source: Vec<&String> = if strict || content.is_empty() {
            self.terms.iter().collect()
        } else {
            content
        };
        let n = source.len();
        let terms: Vec<String> = source
            .into_iter()
            .enumerate()
            .map(|(i, t)| {
                if i + 1 == n && t.chars().count() >= 2 {
                    format!("{}*", quote(t))
                } else {
                    quote(t)
                }
            })
            .collect();
        if strict || terms.len() == 1 {
            required.extend(terms);
        } else if !terms.is_empty() {
            required.push(format!("({})", terms.join(" OR ")));
        }
        if required.is_empty() {
            return None;
        }
        let mut expr = required.join(" AND ");
        for x in &self.excluded {
            expr = format!("{expr} NOT {}", quote(x));
        }
        Some(expr)
    }

    fn apply_field(&mut self, token: &str) -> bool {
        let Some((field, value)) = token.split_once(':') else {
            return false;
        };
        let value = value.trim().to_lowercase();
        if value.is_empty() {
            return false;
        }
        match field.to_lowercase().as_str() {
            "kind" | "type" | "is" => {
                let kind = normalise_kind(&value);
                match kind {
                    Some(k) => self.kinds.push(k.to_string()),
                    None => return false,
                }
            }
            "ext" => self.exts.push(value.trim_start_matches('.').to_string()),
            "shelf" | "in" => self.shelves.push(value),
            "tag" | "tagged" => self.tags.push(value),
            "has" if HAS.contains(&value.as_str()) => self.has.push(value),
            "after" | "since" => match parse_date(&value, false) {
                Some(t) => self.after = Some(t),
                None => return false,
            },
            "before" | "until" => match parse_date(&value, false) {
                Some(t) => self.before = Some(t),
                None => return false,
            },
            "on" | "date" | "year" => match (parse_date(&value, false), parse_date(&value, true)) {
                (Some(a), Some(b)) => {
                    self.after = Some(a);
                    self.before = Some(b);
                }
                _ => return false,
            },
            "size" => {
                let (op, rest) = match value.as_bytes().first() {
                    Some(b'>') => ('>', &value[1..]),
                    Some(b'<') => ('<', &value[1..]),
                    _ => ('>', value.as_str()),
                };
                match parse_size(rest) {
                    Some(n) if op == '>' => self.min_size = Some(n),
                    Some(n) => self.max_size = Some(n),
                    None => return false,
                }
            }
            _ => return false,
        }
        true
    }
}

fn normalise_kind(v: &str) -> Option<&'static str> {
    let v = v.trim_end_matches('s');
    let alias = match v {
        "photo" | "picture" | "img" | "jpg" | "png" => "image",
        "document" | "text" | "note" | "word" => "doc",
        "spreadsheet" | "excel" | "csv" => "sheet",
        "presentation" | "deck" | "ppt" => "slide",
        "video" | "audio" | "music" => "media",
        "zip" => "archive",
        other => other,
    };
    KINDS.iter().copied().find(|k| *k == alias)
}

/// `2024`, `2024-03`, `2024-03-15`. `end` gives the first second after the
/// period, so `on:2024-03` spans the whole month. UTC; good enough for
/// day-granularity filters.
pub fn parse_date(v: &str, end: bool) -> Option<i64> {
    let parts: Vec<&str> = v.split(['-', '/', '.']).collect();
    let year: i32 = parts.first()?.parse().ok()?;
    if !(1970..=2200).contains(&year) {
        return None;
    }
    let month: u32 = match parts.get(1) {
        Some(m) => m.parse().ok().filter(|m| (1..=12).contains(m))?,
        None => 0,
    };
    let day: u32 = match parts.get(2) {
        Some(d) => d.parse().ok().filter(|d| (1..=31).contains(d))?,
        None => 0,
    };
    if parts.len() > 3 {
        return None;
    }
    let (y, m, d) = match (month, day, end) {
        (0, _, false) => (year, 1, 1),
        (0, _, true) => (year + 1, 1, 1),
        (m, 0, false) => (year, m, 1),
        (12, 0, true) => (year + 1, 1, 1),
        (m, 0, true) => (year, m + 1, 1),
        (m, d, false) => (year, m, d),
        (m, d, true) => return Some(days_from_civil(year, m, d) * 86_400 + 86_400),
    };
    Some(days_from_civil(y, m, d) * 86_400)
}

/// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant).
fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y } as i64;
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m = m as i64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn parse_size(v: &str) -> Option<i64> {
    let v = v.trim();
    let split = v
        .find(|c: char| !(c.is_ascii_digit() || c == '.'))
        .unwrap_or(v.len());
    let (num, unit) = v.split_at(split);
    let n: f64 = num.parse().ok()?;
    let mult = match unit.trim() {
        "" | "b" => 1.0,
        "k" | "kb" => 1024.0,
        "m" | "mb" => 1024.0 * 1024.0,
        "g" | "gb" => 1024.0 * 1024.0 * 1024.0,
        _ => return None,
    };
    Some((n * mult) as i64)
}

fn quote(s: &str) -> String {
    format!("\"{}\"", s.replace('"', "\"\""))
}

/// Lowercase and strip accents the way the index's `unicode61
/// remove_diacritics 2` tokenizer does, so text compared outside SQLite
/// ("renovación" in a sentence, "renovacion" in a question) agrees with it.
pub fn fold(s: &str) -> String {
    use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};
    s.nfd()
        .filter(|c| !is_combining_mark(*c))
        .collect::<String>()
        .to_lowercase()
}

/// Split into FTS-safe lowercase words, the same way the FTS tokenizer does.
fn words(s: &str) -> Vec<String> {
    s.split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect()
}

enum Token {
    Word { text: String, negated: bool },
    Phrase { text: String, negated: bool },
}

fn tokenize(input: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut chars = input.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
            continue;
        }
        let mut negated = false;
        if c == '-' {
            chars.next();
            match chars.peek() {
                Some(n) if !n.is_whitespace() => negated = true,
                _ => continue,
            }
        }
        if chars.peek() == Some(&'"') {
            chars.next();
            let mut text = String::new();
            for ch in chars.by_ref() {
                if ch == '"' {
                    break;
                }
                text.push(ch);
            }
            out.push(Token::Phrase { text, negated });
        } else {
            let mut text = String::new();
            while let Some(&ch) = chars.peek() {
                if ch.is_whitespace() {
                    break;
                }
                text.push(ch);
                chars.next();
            }
            out.push(Token::Word { text, negated });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_words_are_required_with_a_prefix_on_the_last() {
        let q = Query::parse("Tax receipt 2024");
        assert_eq!(q.terms, ["tax", "receipt", "2024"]);
        assert_eq!(
            q.fts(true).unwrap(),
            "\"tax\" AND \"receipt\" AND \"2024\"*"
        );
        assert_eq!(
            q.fts(false).unwrap(),
            "(\"tax\" OR \"receipt\" OR \"2024\"*)"
        );
    }

    #[test]
    fn the_or_fallback_skips_stopwords_unless_that_is_all_there_is() {
        let q = Query::parse("vacation in Japan");
        assert_eq!(q.fts(false).unwrap(), "(\"vacation\" OR \"japan\"*)");
        assert_eq!(
            q.fts(true).unwrap(),
            "\"vacation\" AND \"in\" AND \"japan\"*"
        );
        assert_eq!(
            Query::parse("to be").fts(false).unwrap(),
            "(\"to\" OR \"be\"*)"
        );
    }

    #[test]
    fn phrases_exclusions_and_fields() {
        let q = Query::parse(
            r#""solar battery" -draft -"old plan" kind:pdfs ext:.md shelf:Work after:2024-03 has:ocr size:>5mb"#,
        );
        assert_eq!(q.phrases, ["solar battery"]);
        assert_eq!(q.excluded, ["draft", "old plan"]);
        assert_eq!(q.kinds, ["pdf"]);
        assert_eq!(q.exts, ["md"]);
        assert_eq!(q.shelves, ["work"]);
        assert_eq!(q.has, ["ocr"]);
        assert_eq!(q.min_size, Some(5 * 1024 * 1024));
        assert_eq!(q.after, Some(1_709_251_200)); // 2024-03-01T00:00:00Z
        assert!(q.terms.is_empty());
        assert_eq!(
            q.fts(true).unwrap(),
            "\"solar battery\" NOT \"draft\" NOT \"old plan\""
        );
    }

    #[test]
    fn unknown_fields_and_urls_stay_searchable() {
        let q = Query::parse("std::io https://example.com color:red");
        assert_eq!(
            q.terms,
            ["std", "io", "https", "example", "com", "color", "red"]
        );
        assert!(!q.has_filters());
    }

    #[test]
    fn whole_periods_for_on_and_year() {
        let q = Query::parse("on:2024-02");
        assert_eq!(q.after, Some(1_706_745_600)); // 2024-02-01
        assert_eq!(q.before, Some(1_709_251_200)); // 2024-03-01
        let q = Query::parse("year:2023");
        assert_eq!(q.after, Some(1_672_531_200));
        assert_eq!(q.before, Some(1_704_067_200));
        let q = Query::parse("on:2024-12-31");
        assert_eq!(q.before, Some(1_735_689_600)); // 2025-01-01
    }

    #[test]
    fn filters_alone_are_a_valid_query_without_fts() {
        let q = Query::parse("kind:image has:gps");
        assert!(q.is_empty());
        assert!(q.has_filters());
        assert_eq!(q.fts(true), None);
    }

    #[test]
    fn stray_quotes_and_dashes_do_not_panic() {
        for input in [
            "\"",
            "-",
            "- -",
            "\"unterminated",
            "-\"\"",
            "kind:",
            "size:>",
            "after:99",
        ] {
            let _ = Query::parse(input).fts(true);
        }
        assert_eq!(Query::parse("after:99").terms, ["after", "99"]);
    }
}

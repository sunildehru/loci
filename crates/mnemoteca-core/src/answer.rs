//! The Call view: answer a question from the library, with citations.
//!
//! Extractive by default: retrieve the best passages with the normal hybrid
//! search, split them into sentences, and score each sentence by how much
//! of the question it covers (IDF-weighted, so rare words matter more), how
//! well its passage ranked, and - when the text model is present - its
//! meaning-similarity to the question. The top sentences are returned
//! verbatim with the card they came from. Nothing is generated or
//! paraphrased, so every word shown is a word in your files.
//!
//! An optional generative step (a local LLM) is layered on by the shell;
//! it receives these same cited passages and nothing else.

use crate::query::{fold, is_stopword, Query};
use crate::store::search::Vectors;
use crate::{Result, Store, TextEmbedder};
use serde::Serialize;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Source {
    /// 1-based citation number used in `[n]` markers.
    pub n: usize,
    pub card_id: i64,
    pub title: String,
    pub path: String,
    pub kind: String,
    /// The passage the answer drew on, for display and for an LLM prompt.
    pub passage: String,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Sentence {
    pub text: String,
    /// Index into `sources` (its `n`).
    pub source: usize,
    pub score: f32,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export))]
pub struct Answer {
    pub question: String,
    pub sentences: Vec<Sentence>,
    pub sources: Vec<Source>,
    /// Filled by the shell when a local model wrote a summary.
    pub generated: Option<String>,
    pub model: Option<String>,
}

const MAX_SOURCES: usize = 6;
const MAX_SENTENCES: usize = 3;

impl Store {
    pub fn answer(
        &self,
        question: &str,
        image_vec: Option<&[f32]>,
        text_model: Option<&TextEmbedder>,
        shelf_id: Option<i64>,
    ) -> Result<Answer> {
        let q = Query::parse(question);
        let qtext = q.semantic_text();
        let qvec = text_model.and_then(|m| m.embed_query(&qtext));
        let result = self.search_full(
            question,
            Vectors {
                image: image_vec,
                text: qvec.as_deref(),
            },
            MAX_SOURCES * 2,
            shelf_id,
            None,
        )?;

        let mut sources: Vec<Source> = Vec::new();
        for hit in result.hits.iter() {
            if sources.len() >= MAX_SOURCES {
                break;
            }
            let passage = if hit.chunk_id > 0 {
                self.chunk_body(hit.chunk_id)?
            } else {
                None
            };
            let passage = match passage {
                Some(p) => p,
                // Visual-only or filter hits: use the card excerpt.
                None => match self.card(hit.card_id)? {
                    Some(d) => d.card.excerpt,
                    None => continue,
                },
            };
            sources.push(Source {
                n: sources.len() + 1,
                card_id: hit.card_id,
                title: hit.title.clone(),
                path: hit.path.clone(),
                kind: hit.kind.clone(),
                passage,
            });
        }

        let terms: Vec<String> = q
            .terms
            .iter()
            .filter(|t| !is_stopword(t))
            .map(|t| fold(t))
            .collect();
        let idf = self.term_weights(&terms)?;

        // Candidate sentences from every source passage.
        let mut candidates: Vec<(usize, String)> = Vec::new();
        for s in &sources {
            for sentence in split_sentences(&s.passage) {
                candidates.push((s.n, sentence));
            }
        }
        let semantic: Option<Vec<f32>> = match (&qvec, text_model) {
            (Some(qv), Some(model)) if !candidates.is_empty() => {
                let texts: Vec<String> =
                    candidates.iter().take(96).map(|(_, t)| t.clone()).collect();
                model.embed_batch(&texts).map(|vs| {
                    vs.iter()
                        .map(|v| v.iter().zip(qv).map(|(a, b)| a * b).sum::<f32>())
                        .collect()
                })
            }
            _ => None,
        };

        let total_weight: f32 = terms
            .iter()
            .map(|t| idf.get(t).copied().unwrap_or(1.0))
            .sum();
        let mut scored: Vec<Sentence> = candidates
            .iter()
            .enumerate()
            .map(|(i, (source, text))| {
                let words: HashSet<String> = text
                    .split(|c: char| !c.is_alphanumeric())
                    .filter(|w| !w.is_empty())
                    .map(fold)
                    .collect();
                let covered: f32 = terms
                    .iter()
                    .filter(|t| words.iter().any(|w| w.starts_with(t.as_str())))
                    .map(|t| idf.get(t).copied().unwrap_or(1.0))
                    .sum();
                let lexical = if total_weight > 0.0 {
                    covered / total_weight
                } else {
                    0.0
                };
                let meaning = semantic
                    .as_ref()
                    .and_then(|s| s.get(i).copied())
                    .unwrap_or(0.0);
                // Earlier sources ranked higher in the fused search.
                let rank = 1.0 / (*source as f32 + 1.0);
                let len = text.chars().count();
                let length_penalty = if len < 25 { 0.5 } else { 1.0 };
                let score = (0.55 * lexical + 0.35 * meaning + 0.10 * rank) * length_penalty;
                Sentence {
                    text: text.clone(),
                    source: *source,
                    score,
                }
            })
            .filter(|s| s.score > 0.08)
            .collect();
        scored.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        let mut seen = HashSet::new();
        scored.retain(|s| seen.insert(s.text.to_lowercase()));
        scored.truncate(MAX_SENTENCES);

        Ok(Answer {
            question: question.trim().to_string(),
            sentences: scored,
            sources,
            generated: None,
            model: None,
        })
    }

    fn chunk_body(&self, chunk_id: i64) -> Result<Option<String>> {
        use rusqlite::OptionalExtension;
        Ok(self
            .conn
            .query_row("SELECT body FROM chunks WHERE id = ?1", [chunk_id], |r| {
                r.get(0)
            })
            .optional()?)
    }

    /// Inverse document frequency per term from the FTS vocabulary: words
    /// that appear in few passages identify an answer better than common ones.
    fn term_weights(&self, terms: &[String]) -> Result<HashMap<String, f32>> {
        let total: f64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM chunks", [], |r| r.get::<_, i64>(0))?
            .max(1) as f64;
        let mut stmt = self.conn.prepare(
            "SELECT COALESCE(SUM(doc), 0) FROM chunks_vocab WHERE term >= ?1 AND term < ?2",
        )?;
        let mut out = HashMap::new();
        for t in terms {
            // Prefix range [t, t + U+10FFFF) mirrors the prefix match above.
            let docs: f64 = stmt.query_row(rusqlite::params![t, format!("{t}\u{10FFFF}")], |r| {
                r.get::<_, i64>(0)
            })? as f64;
            let idf = ((total + 1.0) / (docs + 1.0)).ln() + 1.0;
            out.insert(t.clone(), idf as f32);
        }
        Ok(out)
    }
}

/// Split a passage into sentences: on . ! ? and line breaks, keeping
/// abbreviations like "e.g." and decimals like "4.50" intact, skipping
/// headings-only fragments.
pub fn split_sentences(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let chars: Vec<char> = text.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        if c == '\n' {
            push_sentence(&mut out, &mut current);
            continue;
        }
        current.push(c);
        if matches!(c, '.' | '!' | '?') {
            let next = chars.get(i + 1).copied();
            let prev = i.checked_sub(1).and_then(|p| chars.get(p)).copied();
            let decimal = c == '.'
                && prev.is_some_and(|p| p.is_ascii_digit())
                && next.is_some_and(|n| n.is_ascii_digit());
            let abbreviation =
                c == '.' && (next.is_some_and(|n| n.is_alphabetic()) || is_abbreviation(&current));
            if !decimal && !abbreviation && next.is_none_or(char::is_whitespace) {
                push_sentence(&mut out, &mut current);
            }
        }
    }
    push_sentence(&mut out, &mut current);
    out
}

/// "e.g.", "i.e.", "Mr.", "Dr." and friends end with a dot that does not
/// end the sentence. `current` ends with that dot.
fn is_abbreviation(current: &str) -> bool {
    const TITLES: &[&str] = &[
        "mr", "mrs", "ms", "dr", "prof", "st", "vs", "etc", "no", "fig", "approx", "jr", "sr",
    ];
    let word = current
        .trim_end_matches('.')
        .rsplit(|c: char| c.is_whitespace() || c == '(')
        .next()
        .unwrap_or("");
    word.contains('.') || TITLES.contains(&word.to_lowercase().as_str())
}

fn push_sentence(out: &mut Vec<String>, current: &mut String) {
    let s = current.trim().trim_start_matches('#').trim();
    if s.chars().filter(|c| c.is_alphanumeric()).count() >= 8 {
        out.push(s.to_string());
    }
    current.clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sentences_split_on_punctuation_and_lines_but_not_decimals() {
        let s = split_sentences(
            "# Receipt\nCoffee cost 4.50 EUR at the station. Paid by card! \
             See e.g. the log kept by Dr. Alves.",
        );
        assert_eq!(
            s,
            [
                "Coffee cost 4.50 EUR at the station.",
                "Paid by card!",
                "See e.g. the log kept by Dr. Alves."
            ]
        );
    }

    #[test]
    fn answers_quote_the_sentence_that_covers_the_question() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let body = "The lease starts in May. Monthly rent is 950 EUR, due on the first. \
                    The landlord is Mr. Alves.";
        s.put_card(
            1,
            "/x/lease.md",
            "Lease",
            "md",
            "doc",
            "{}",
            1,
            1,
            body,
            &[body.into()],
        )
        .unwrap();
        let other = "Rent a bike near the river for 10 EUR a day.";
        s.put_card(
            1,
            "/x/bike.md",
            "Bikes",
            "md",
            "doc",
            "{}",
            1,
            1,
            other,
            &[other.into()],
        )
        .unwrap();
        let a = s
            .answer("how much is the monthly rent", None, None, None)
            .unwrap();
        assert!(!a.sentences.is_empty());
        assert_eq!(
            a.sentences[0].text,
            "Monthly rent is 950 EUR, due on the first."
        );
        let src = &a.sources[a.sentences[0].source - 1];
        assert_eq!(src.title, "Lease");
        assert_eq!(src.n, a.sentences[0].source);
    }

    /// The index folds accents (unicode61 remove_diacritics 2), so a question
    /// typed without them finds the passage; the sentence chosen from it must
    /// be scored the same way, in either direction.
    #[test]
    fn accents_do_not_change_which_sentence_answers() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let body = "La mudanza llega en junio con todo el equipo. La renovación llega en marzo de cada año. \
                    El dueño vive en Oporto desde hace tiempo.";
        s.put_card(
            1,
            "/x/contrato.md",
            "Contrato",
            "md",
            "doc",
            "{}",
            1,
            1,
            body,
            &[body.into()],
        )
        .unwrap();
        for question in ["renovacion", "¿renovación?", "RENOVACIÓN"] {
            let a = s.answer(question, None, None, None).unwrap();
            assert_eq!(
                a.sentences.first().map(|x| x.text.as_str()),
                Some("La renovación llega en marzo de cada año."),
                "{question}"
            );
        }
    }

    /// Spanish function words must not outvote the word the question is about.
    #[test]
    fn spanish_function_words_do_not_choose_the_answer() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let body = "La mudanza es la semana del lunes, en junio. Renovación en marzo, cada año, sin falta.";
        s.put_card(
            1,
            "/x/notas.md",
            "Notas",
            "md",
            "doc",
            "{}",
            1,
            1,
            body,
            &[body.into()],
        )
        .unwrap();
        let a = s
            .answer("¿cuándo es la renovación?", None, None, None)
            .unwrap();
        assert_eq!(
            a.sentences.first().map(|x| x.text.as_str()),
            Some("Renovación en marzo, cada año, sin falta.")
        );
    }

    #[test]
    fn no_sources_means_no_answer_rather_than_a_guess() {
        let s = Store::in_memory().unwrap();
        s.add_shelf("T", &crate::test_root()).unwrap();
        let a = s
            .answer("what is the airspeed of a swallow", None, None, None)
            .unwrap();
        assert!(a.sentences.is_empty() && a.sources.is_empty());
    }
}

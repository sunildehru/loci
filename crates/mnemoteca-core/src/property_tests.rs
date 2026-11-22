//! Property tests: invariants that must hold for any input, not just the
//! examples in the unit tests.

use crate::answer_split as split_sentences;
use crate::query::Query;
use crate::text;
use crate::textembed::{cosine_q8, quantize};
use proptest::prelude::*;

proptest! {
    #![proptest_config(ProptestConfig::with_cases(400))]

    /// Any text a user can type parses without panicking, and the FTS
    /// expression it produces never contains an unbalanced quote.
    #[test]
    fn any_query_parses_to_balanced_fts(input in r"\PC{0,80}") {
        let q = Query::parse(&input);
        for strict in [true, false] {
            if let Some(expr) = q.fts(strict) {
                prop_assert_eq!(expr.matches('"').count() % 2, 0, "{}", expr);
            }
        }
    }

    /// Filters are never mistaken for words to search.
    #[test]
    fn kind_filters_never_leak_into_terms(word in "[a-z]{3,10}") {
        let q = Query::parse(&format!("{word} kind:pdf ext:md"));
        prop_assert!(!q.terms.iter().any(|t| t == "kind" || t == "pdf" || t == "ext"));
        prop_assert_eq!(q.kinds, vec!["pdf".to_string()]);
    }

    /// Chunks cover the text: every word of the input appears in some chunk,
    /// and no chunk is empty.
    #[test]
    fn chunks_cover_every_word(words in proptest::collection::vec("[a-z]{1,12}", 1..400)) {
        let body = words.join(" ");
        let chunks = text::chunk(&body);
        prop_assert!(chunks.iter().all(|c| !c.trim().is_empty()));
        let joined = chunks.join(" ");
        for w in &words {
            prop_assert!(joined.contains(w.as_str()));
        }
    }

    /// Sentence splitting never invents or loses alphanumeric characters
    /// beyond the fragments it deliberately drops (too short to quote).
    #[test]
    fn sentences_are_substrings_of_the_passage(text in r"[A-Za-z0-9 .,!?\n]{0,300}") {
        for s in split_sentences(&text) {
            prop_assert!(text.contains(s.trim_start_matches('#').trim()) || s.chars().count() < 8, "{}", s);
        }
    }

    /// int8 quantisation keeps cosine similarity within 2%.
    #[test]
    fn quantised_cosine_stays_close(v in proptest::collection::vec(-1.0f32..1.0, 384), w in proptest::collection::vec(-1.0f32..1.0, 384)) {
        let norm = |x: &[f32]| x.iter().map(|a| a * a).sum::<f32>().sqrt();
        prop_assume!(norm(&v) > 0.1 && norm(&w) > 0.1);
        let v: Vec<f32> = v.iter().map(|a| a / norm(&v)).collect();
        let w: Vec<f32> = w.iter().map(|a| a / norm(&w)).collect();
        let exact: f32 = v.iter().zip(&w).map(|(a, b)| a * b).sum();
        prop_assert!((exact - cosine_q8(&v, &quantize(&w))).abs() < 0.02);
    }
}

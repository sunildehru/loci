//! Call (answers), related cards, duplicates, timeline and places.

use crate::settings::{self, is_local_endpoint};
use crate::{blocking, ensure_text, ensure_visual, err};
use mnemoteca_core::{Answer, Card, DuplicateGroup, Hit, MonthBucket, Place};
use std::time::Duration;

#[tauri::command]
pub async fn ask(
    app: tauri::AppHandle,
    question: String,
    shelf_id: Option<i64>,
) -> Result<Answer, String> {
    blocking(app, move |state| {
        let words = mnemoteca_core::query::Query::parse(&question).semantic_text();
        let image_vec = ensure_visual(state).and_then(|v| v.embed_text(&words));
        let text = ensure_text(state);
        let mut answer = state
            .library
            .read()
            .answer(&question, image_vec.as_deref(), text.as_deref(), shelf_id)
            .map_err(err)?;
        let config = settings::load(state);
        if config.llm_enabled && !answer.sources.is_empty() {
            match generate(&config, &answer) {
                Ok(text) => {
                    answer.generated = Some(text);
                    answer.model = Some(config.llm_model.clone());
                }
                // The extractive answer still stands; say why there is no summary.
                Err(error) => tracing::warn!(%error, "local model did not answer"),
            }
        }
        Ok(answer)
    })
    .await
}

/// The grounded prompt: numbered passages and the question, nothing else.
pub fn prompt(answer: &Answer) -> String {
    let mut p = String::from(
        "Answer the question using ONLY the numbered passages from the user's own files. \
         Cite passages like [1]. If the passages do not contain the answer, reply exactly: \
         \"Not found in your library.\" Be brief.\n\n",
    );
    for s in &answer.sources {
        let passage: String = s.passage.chars().take(1500).collect();
        p.push_str(&format!("[{}] {}\n{}\n\n", s.n, s.title, passage));
    }
    p.push_str(&format!("Question: {}\nAnswer:", answer.question));
    p
}

fn generate(config: &settings::Settings, answer: &Answer) -> Result<String, String> {
    // Re-checked at use: a hand-edited database must not redirect passages.
    if !is_local_endpoint(&config.llm_endpoint) {
        return Err("model endpoint is not on this computer".into());
    }
    let url = format!("{}/api/generate", config.llm_endpoint.trim_end_matches('/'));
    let body = serde_json::json!({
        "model": config.llm_model,
        "prompt": prompt(answer),
        "stream": false,
        "options": { "temperature": 0.1 }
    });
    let response = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(90))
        .redirects(0)
        .build()
        .post(&url)
        .set("Content-Type", "application/json")
        .send_string(&body.to_string())
        .map_err(err)?
        .into_string()
        .map_err(err)?;
    let value: serde_json::Value = serde_json::from_str(&response).map_err(err)?;
    value["response"]
        .as_str()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "the model returned no text".into())
}

#[tauri::command]
pub async fn related(
    app: tauri::AppHandle,
    id: i64,
    limit: Option<usize>,
) -> Result<Vec<Hit>, String> {
    blocking(app, move |state| {
        state
            .library
            .read()
            .related(id, limit.unwrap_or(8))
            .map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn duplicates(
    app: tauri::AppHandle,
    shelf_id: Option<i64>,
) -> Result<Vec<DuplicateGroup>, String> {
    blocking(app, move |state| {
        state.library.read().duplicates(shelf_id).map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn timeline(
    app: tauri::AppHandle,
    shelf_id: Option<i64>,
) -> Result<Vec<MonthBucket>, String> {
    blocking(app, move |state| {
        state.library.read().timeline(shelf_id).map_err(err)
    })
    .await
}

/// Files changed per day over the last `days` days (local calendar days).
#[tauri::command]
pub async fn activity_days(
    app: tauri::AppHandle,
    days: u32,
    shelf_id: Option<i64>,
) -> Result<Vec<mnemoteca_core::DayBucket>, String> {
    let days = days.clamp(1, 366) as i64;
    let since = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
        - days * 86_400;
    blocking(app, move |state| {
        state.library.read().days(since, shelf_id).map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn month_cards(
    app: tauri::AppHandle,
    month: String,
    shelf_id: Option<i64>,
) -> Result<Vec<Card>, String> {
    blocking(app, move |state| {
        state
            .library
            .read()
            .month_cards(&month, shelf_id, 500)
            .map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn on_this_day(app: tauri::AppHandle, limit: Option<usize>) -> Result<Vec<Card>, String> {
    blocking(app, move |state| {
        state
            .library
            .read()
            .on_this_day(mnemoteca_core::now(), limit.unwrap_or(12))
            .map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn places(app: tauri::AppHandle, shelf_id: Option<i64>) -> Result<Vec<Place>, String> {
    blocking(app, move |state| {
        state.library.read().places(shelf_id).map_err(err)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use mnemoteca_core::Source;

    #[test]
    fn the_prompt_contains_only_numbered_sources_and_the_question() {
        let answer = Answer {
            question: "when is rent due".into(),
            sentences: vec![],
            sources: vec![Source {
                n: 1,
                card_id: 7,
                title: "Lease".into(),
                path: "C:/private/lease.md".into(),
                kind: "doc".into(),
                passage: "Rent is due on the first.".into(),
            }],
            generated: None,
            model: None,
        };
        let p = prompt(&answer);
        assert!(p.contains("[1] Lease\nRent is due on the first."));
        assert!(p.ends_with("Question: when is rent due\nAnswer:"));
        assert!(!p.contains("C:/private"), "paths never go to the model");
    }
}

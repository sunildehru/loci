//! App settings persisted in the library database (not webview storage).
//! Only whitelisted keys can be written, each with its own validation.

use crate::{blocking, err, AppState};
use mnemoteca_core::Ocr;
use serde::Serialize;
use std::sync::Arc;

pub const TESSERACT_LANGUAGES: &str = "ocr.tesseract_languages";
pub const INDEX_THREADS: &str = "index.threads";
/// Optional local LLM for the Call view (an Ollama-compatible endpoint).
pub const LLM_ENABLED: &str = "llm.enabled";
pub const LLM_ENDPOINT: &str = "llm.endpoint";
pub const LLM_MODEL: &str = "llm.model";

#[derive(Serialize, Clone)]
pub struct Settings {
    pub tesseract_languages: String,
    /// 0 = automatic (cores - 1, max 8).
    pub index_threads: usize,
    pub llm_enabled: bool,
    pub llm_endpoint: String,
    pub llm_model: String,
}

pub fn load(state: &AppState) -> Settings {
    let store = state.library.read();
    let get = |k: &str| store.setting(k).ok().flatten();
    Settings {
        tesseract_languages: get(TESSERACT_LANGUAGES).unwrap_or_else(|| "eng".into()),
        index_threads: get(INDEX_THREADS).and_then(|v| v.parse().ok()).unwrap_or(0),
        llm_enabled: get(LLM_ENABLED).as_deref() == Some("true"),
        llm_endpoint: get(LLM_ENDPOINT).unwrap_or_else(|| "http://127.0.0.1:11434".into()),
        llm_model: get(LLM_MODEL).unwrap_or_else(|| "llama3.2".into()),
    }
}

/// Only loopback endpoints: the Call view must never send passages off the
/// machine, whatever the setting says.
pub fn is_local_endpoint(url: &str) -> bool {
    let rest = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"));
    let Some(rest) = rest else { return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host = host.rsplit_once('@').map_or(host, |(_, h)| h);
    let host = if let Some(v6) = host.strip_prefix('[') {
        v6.split(']').next().unwrap_or("")
    } else {
        host.split(':').next().unwrap_or("")
    };
    matches!(host, "localhost" | "127.0.0.1" | "::1")
}

fn validate(key: &str, value: &str) -> Result<(), String> {
    let ok = match key {
        TESSERACT_LANGUAGES => mnemoteca_core::ocr::valid_tesseract_languages(value),
        INDEX_THREADS => value.parse::<usize>().is_ok_and(|n| n <= 32),
        LLM_ENABLED => value == "true" || value == "false",
        LLM_ENDPOINT => is_local_endpoint(value),
        LLM_MODEL => {
            !value.is_empty()
                && value.len() <= 80
                && value
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-_.:/".contains(c))
        }
        _ => return Err(format!("unknown setting {key}")),
    };
    if ok {
        Ok(())
    } else if key == LLM_ENDPOINT {
        Err("the model endpoint must be on this computer (localhost)".into())
    } else {
        Err(format!("invalid value for {key}"))
    }
}

#[tauri::command]
pub async fn get_settings(app: tauri::AppHandle) -> Result<Settings, String> {
    blocking(app, |state| Ok(load(state))).await
}

#[tauri::command]
pub async fn set_setting(
    app: tauri::AppHandle,
    key: String,
    value: String,
) -> Result<Settings, String> {
    blocking(app, move |state| {
        let value = value.trim().to_string();
        validate(&key, &value)?;
        state
            .library
            .write()
            .set_setting(&key, &value)
            .map_err(err)?;
        if key == TESSERACT_LANGUAGES {
            let ocr = Ocr::new(&state.models_dir).with_tesseract_languages(&value);
            *state.ocr.write().map_err(err)? = Arc::new(ocr);
        }
        Ok(load(state))
    })
    .await
}

/// Interface state kept in the library (so it is backed up, restored and
/// securely deleted with it) rather than in webview storage.
const UI_KEYS: &[&str] = &["ui.saved_searches", "ui.workflow_runs"];
const UI_MAX_BYTES: usize = 64 * 1024;

#[tauri::command]
pub async fn get_ui_state(
    app: tauri::AppHandle,
) -> Result<std::collections::HashMap<String, String>, String> {
    blocking(app, |state| {
        let store = state.library.read();
        let mut out = std::collections::HashMap::new();
        for key in UI_KEYS {
            if let Some(v) = store.setting(key).map_err(err)? {
                out.insert(key.to_string(), v);
            }
        }
        Ok(out)
    })
    .await
}

#[tauri::command]
pub async fn set_ui_state(app: tauri::AppHandle, key: String, value: String) -> Result<(), String> {
    if !UI_KEYS.contains(&key.as_str()) {
        return Err(format!("unknown interface state {key}"));
    }
    if value.len() > UI_MAX_BYTES || serde_json::from_str::<serde_json::Value>(&value).is_err() {
        return Err("interface state must be JSON under 64 KB".into());
    }
    blocking(app, move |state| {
        state.library.write().set_setting(&key, &value).map_err(err)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_loopback_endpoints_are_accepted() {
        for ok in [
            "http://127.0.0.1:11434",
            "http://localhost:11434/",
            "https://[::1]:8080/v1",
        ] {
            assert!(is_local_endpoint(ok), "{ok}");
        }
        for bad in [
            "http://192.168.1.4:11434",
            "https://api.example.com",
            "http://localhost.evil.com",
            "http://user@evil.com",
            "http://127.0.0.1.nip.io",
            "ftp://localhost",
            "localhost:11434",
        ] {
            assert!(!is_local_endpoint(bad), "{bad}");
        }
    }

    #[test]
    fn settings_are_whitelisted_and_validated() {
        assert!(validate("ocr.tesseract_languages", "eng+deu").is_ok());
        assert!(validate("ocr.tesseract_languages", "eng; rm").is_err());
        assert!(validate("index.threads", "4").is_ok());
        assert!(validate("index.threads", "999").is_err());
        assert!(validate("llm.model", "llama3.2:3b").is_ok());
        assert!(validate("something.else", "x").is_err());
    }
}

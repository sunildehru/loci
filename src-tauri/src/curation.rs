//! Tags, notes, collections and per-shelf rules. Thin wrappers: reads use
//! the reader pool, writes the writer, and nothing here waits on indexing
//! longer than a single short transaction.

use crate::{blocking, err};
use mnemoteca_core::{Card, Collection, ShelfRules};
use serde::Serialize;

#[derive(Serialize)]
pub struct CardExtras {
    tags: Vec<String>,
    note: Option<String>,
    collections: Vec<i64>,
}

#[tauri::command]
pub async fn card_extras(app: tauri::AppHandle, id: i64) -> Result<CardExtras, String> {
    blocking(app, move |state| {
        let store = state.library.read();
        Ok(CardExtras {
            tags: store.tags_for(id).map_err(err)?,
            note: store.note_for(id).map_err(err)?,
            collections: store.collections_for(id).map_err(err)?,
        })
    })
    .await
}

#[tauri::command]
pub async fn set_tags(
    app: tauri::AppHandle,
    id: i64,
    tags: Vec<String>,
) -> Result<Vec<String>, String> {
    blocking(app, move |state| {
        state.library.write().set_tags(id, &tags).map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn set_note(app: tauri::AppHandle, id: i64, note: String) -> Result<(), String> {
    blocking(app, move |state| {
        state.library.write().set_note(id, &note).map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn all_tags(app: tauri::AppHandle) -> Result<Vec<(String, i64)>, String> {
    blocking(app, |state| state.library.read().all_tags().map_err(err)).await
}

#[tauri::command]
pub async fn collections(app: tauri::AppHandle) -> Result<Vec<Collection>, String> {
    blocking(app, |state| state.library.read().collections().map_err(err)).await
}

#[tauri::command]
pub async fn create_collection(
    app: tauri::AppHandle,
    name: String,
    query: Option<String>,
) -> Result<Vec<Collection>, String> {
    blocking(app, move |state| {
        let store = state.library.write();
        store
            .create_collection(&name, query.as_deref())
            .map_err(err)?;
        store.collections().map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn rename_collection(
    app: tauri::AppHandle,
    id: i64,
    name: String,
) -> Result<Vec<Collection>, String> {
    blocking(app, move |state| {
        let store = state.library.write();
        store.rename_collection(id, &name).map_err(err)?;
        store.collections().map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn delete_collection(app: tauri::AppHandle, id: i64) -> Result<Vec<Collection>, String> {
    blocking(app, move |state| {
        let store = state.library.write();
        store.delete_collection(id).map_err(err)?;
        store.collections().map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn add_to_collection(app: tauri::AppHandle, id: i64, card_id: i64) -> Result<(), String> {
    blocking(app, move |state| {
        state
            .library
            .write()
            .add_to_collection(id, card_id)
            .map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn remove_from_collection(
    app: tauri::AppHandle,
    id: i64,
    card_id: i64,
) -> Result<(), String> {
    blocking(app, move |state| {
        state
            .library
            .write()
            .remove_from_collection(id, card_id)
            .map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn collection_cards(
    app: tauri::AppHandle,
    id: i64,
    limit: Option<usize>,
) -> Result<Vec<Card>, String> {
    blocking(app, move |state| {
        state
            .library
            .read()
            .collection_cards(id, limit.unwrap_or(200))
            .map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn shelf_rules(app: tauri::AppHandle, id: i64) -> Result<ShelfRules, String> {
    blocking(app, move |state| {
        state.library.read().shelf_rules(id).map_err(err)
    })
    .await
}

#[tauri::command]
pub async fn set_shelf_rules(
    app: tauri::AppHandle,
    id: i64,
    rules: ShelfRules,
) -> Result<ShelfRules, String> {
    blocking(app, move |state| {
        let store = state.library.write();
        store.set_shelf_rules(id, &rules).map_err(err)?;
        let saved = store.shelf_rules(id).map_err(err)?;
        drop(store);
        crate::watch::sync(state);
        Ok(saved)
    })
    .await
}

//! Forgetting, backup and restore.

use crate::{blocking, err};
use std::path::{Path, PathBuf};

const RESTORE_FILE: &str = "library.restore.db";

/// Remove a card from the library (never the file). With `exclude`, also add
/// its path to the shelf's exclude rules so the next scan does not re-add it.
#[tauri::command]
pub async fn forget_card(app: tauri::AppHandle, id: i64, exclude: bool) -> Result<(), String> {
    blocking(app, move |state| {
        let store = state.library.write();
        if exclude {
            let card = store
                .card(id)
                .map_err(err)?
                .ok_or_else(|| "that card is no longer in the library".to_string())?
                .card;
            let shelf = store
                .shelf(card.shelf_id)
                .map_err(err)?
                .ok_or_else(|| "shelf not found".to_string())?;
            if let Ok(rel) = Path::new(&card.path).strip_prefix(&shelf.path) {
                let mut rules = store.shelf_rules(shelf.id).map_err(err)?;
                let pattern = rel
                    .to_string_lossy()
                    .replace(std::path::MAIN_SEPARATOR, "/");
                // Escape glob metacharacters: this is a literal path.
                let pattern = globset::escape(&pattern);
                if !rules.exclude.contains(&pattern) {
                    rules.exclude.push(pattern);
                    store.set_shelf_rules(shelf.id, &rules).map_err(err)?;
                }
            }
        }
        store.forget_card(id).map_err(err)
    })
    .await
}

/// Write a consistent snapshot of the library to `dest`.
#[tauri::command]
pub async fn export_library(app: tauri::AppHandle, dest: String) -> Result<(), String> {
    blocking(app, move |state| {
        state
            .library
            .read()
            .backup_to(Path::new(&dest))
            .map_err(err)
    })
    .await
}

/// Verify a backup and stage it; it replaces the library at next launch,
/// when no connection is open. The current library is kept alongside.
#[tauri::command]
pub async fn stage_restore(app: tauri::AppHandle, source: String) -> Result<i64, String> {
    blocking(app, move |state| {
        let (_, cards) = mnemoteca_core::Store::inspect_backup(Path::new(&source)).map_err(err)?;
        let target = restore_path(state.library.path());
        std::fs::copy(&source, &target).map_err(err)?;
        Ok(cards)
    })
    .await
}

fn restore_path(library: &Path) -> PathBuf {
    library.with_file_name(RESTORE_FILE)
}

/// Before opening the library: if a restore is staged, keep the current
/// database as `library.before-restore-<unix>.db` and move the backup in.
pub fn apply_staged_restore(library: &Path) -> std::io::Result<bool> {
    let staged = restore_path(library);
    if !staged.exists() {
        return Ok(false);
    }
    if mnemoteca_core::Store::inspect_backup(&staged).is_err() {
        tracing::warn!("discarding a staged restore that no longer verifies");
        std::fs::remove_file(&staged)?;
        return Ok(false);
    }
    if library.exists() {
        let keep = library.with_file_name(format!(
            "library.before-restore-{}.db",
            mnemoteca_core::now()
        ));
        std::fs::rename(library, keep)?;
    }
    for suffix in ["-wal", "-shm"] {
        let mut side = library.as_os_str().to_owned();
        side.push(suffix);
        let _ = std::fs::remove_file(PathBuf::from(side));
    }
    std::fs::rename(&staged, library)?;
    tracing::info!("restored the library from a backup");
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_staged_restore_replaces_the_library_and_keeps_the_old_one() {
        let dir = tempfile::tempdir().unwrap();
        let live = dir.path().join("library.db");
        let s = mnemoteca_core::Store::open(&live).unwrap();
        s.add_shelf("Old", dir.path().to_str().unwrap()).unwrap();
        let backup = dir.path().join("b.db");
        s.backup_to(&backup).unwrap();
        s.add_shelf("Newer", dir.path().join("..").to_str().unwrap())
            .unwrap();
        drop(s);

        std::fs::copy(&backup, restore_path(&live)).unwrap();
        assert!(apply_staged_restore(&live).unwrap());
        assert!(!restore_path(&live).exists());
        let restored = mnemoteca_core::Store::open(&live).unwrap();
        assert_eq!(restored.shelves().unwrap().len(), 1);
        let kept = std::fs::read_dir(dir.path())
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("library.before-restore-")
            });
        assert!(kept, "the replaced library must be kept");
        assert!(!apply_staged_restore(&live).unwrap());
    }
}

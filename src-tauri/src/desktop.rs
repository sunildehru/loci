//! OS integration: a global quick-search shortcut and a tray icon.
//!
//! Both are registered from Rust, so the webview needs no extra capability.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::Wry;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Ctrl+Shift+Space (Cmd+Shift+Space on macOS).
fn quick_search_shortcut() -> Shortcut {
    #[cfg(target_os = "macos")]
    let modifiers = Modifiers::SUPER | Modifiers::SHIFT;
    #[cfg(not(target_os = "macos"))]
    let modifiers = Modifiers::CONTROL | Modifiers::SHIFT;
    Shortcut::new(Some(modifiers), Code::Space)
}

/// Bring the window forward and open the command palette in search mode.
pub fn summon(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit("app://quick-search", ());
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();
    let shortcut = quick_search_shortcut();
    let registered = handle.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app, pressed, event| {
                if pressed == &shortcut && event.state() == ShortcutState::Pressed {
                    summon(app);
                }
            })
            .build(),
    );
    match registered.and_then(|_| {
        handle
            .global_shortcut()
            .register(quick_search_shortcut())
            .map_err(|e| tauri::Error::Anyhow(e.into()))
    }) {
        Ok(()) => tracing::info!("quick-search shortcut registered"),
        // Another app may own the chord; the rest of the app still works.
        Err(error) => tracing::warn!(%error, "could not register the quick-search shortcut"),
    }

    // English until the interface sends its own words (set_tray_labels).
    let open = MenuItem::with_id(handle, "open", "Open Mnemoteca", true, None::<&str>)?;
    let search = MenuItem::with_id(handle, "search", "Quick search…", true, None::<&str>)?;
    let quit = MenuItem::with_id(handle, "quit", "Quit", true, None::<&str>)?;
    app.manage(TrayItems {
        open: open.clone(),
        search: search.clone(),
        quit: quit.clone(),
    });
    let menu = Menu::with_items(
        handle,
        &[
            &open,
            &search,
            &PredefinedMenuItem::separator(handle)?,
            &quit,
        ],
    )?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Mnemoteca")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.unminimize();
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            "search" => summon(app),
            "quit" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = handle.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(handle)?;
    Ok(())
}

/// The tray's menu items, kept so their text can follow the interface language.
pub struct TrayItems {
    open: MenuItem<Wry>,
    search: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

/// A menu label from the webview: trimmed, one line, at most 64 characters.
fn clean_label(raw: &str) -> Option<String> {
    let label = raw.trim();
    let ok =
        !label.is_empty() && label.chars().count() <= 64 && !label.chars().any(char::is_control);
    ok.then(|| label.to_string())
}

/// Relabel the tray menu in the interface's language. Invalid text keeps the
/// current label rather than failing the whole call.
#[tauri::command]
pub fn set_tray_labels(
    items: tauri::State<'_, TrayItems>,
    open: String,
    search: String,
    quit: String,
) -> Result<(), String> {
    for (item, raw) in [
        (&items.open, &open),
        (&items.search, &search),
        (&items.quit, &quit),
    ] {
        if let Some(label) = clean_label(raw) {
            item.set_text(label).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::clean_label;

    #[test]
    fn labels_are_one_short_line() {
        assert_eq!(
            clean_label("  Abrir Mnemoteca "),
            Some("Abrir Mnemoteca".into())
        );
        assert_eq!(clean_label(""), None);
        assert_eq!(clean_label("   "), None);
        assert_eq!(clean_label("Salir\nahora"), None);
        assert_eq!(clean_label(&"x".repeat(65)), None);
        assert_eq!(clean_label(&"ñ".repeat(64)), Some("ñ".repeat(64)));
    }
}

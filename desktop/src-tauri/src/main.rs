// AgentDeck Desktop: zeigt eine AgentDeck-Instanz in einem eigenen Fenster (ohne Adressleiste und Tabs).
// Shows an AgentDeck instance in its own window (no address bar, no tabs). Texte: Deutsch und Englisch.
// Läuft unter Windows (WebView2) und Linux (WebKitGTK).
// Beim ersten Start (oder mit --setup) fragt eine kleine lokale Seite nach der Adresse; sie wird in
// config.json im Konfigurationsordner der App gespeichert (Windows: %APPDATA%\de.ice-cue.agentdeck-desktop,
// Linux: ~/.config/de.ice-cue.agentdeck-desktop). Die Anmeldung bleibt im Browser-Profil der App erhalten.
// Fenstergröße und -position merkt sich das Window-State-Plugin.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs, path::PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{webview::NewWindowResponse, AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

#[derive(Serialize, Deserialize, Default)]
struct Config {
    url: Option<String>,
}

fn config_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("config.json"))
}

fn load_config(app: &AppHandle) -> Config {
    config_path(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

// Meldungen in der Sprache der Einrichtungsseite (die Seite schickt "de" oder "en" mit)
fn msg(lang: &str, de: &str, en: &str) -> String {
    if lang == "de" { de.to_string() } else { en.to_string() }
}

fn save_config(app: &AppHandle, cfg: &Config, lang: &str) -> Result<(), String> {
    let path = config_path(app).ok_or_else(|| msg(lang, "Kein Konfigurationsordner gefunden.", "No configuration folder found."))?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())
}

// Nur http(s) mit Host; ein Pfad wird auf „/“ gesetzt, damit immer die Startseite von AgentDeck geöffnet wird
fn parse_url(input: &str, lang: &str) -> Result<Url, String> {
    let trimmed = input.trim();
    let with_scheme = if trimmed.contains("://") { trimmed.to_string() } else { format!("https://{trimmed}") };
    let mut url = Url::parse(&with_scheme).map_err(|_| msg(lang, "Das ist keine gültige Adresse.", "That is not a valid address."))?;
    if url.scheme() != "https" && url.scheme() != "http" {
        return Err(msg(lang, "Nur https:// (oder http://) ist möglich.", "Only https:// (or http://) is possible."));
    }
    if url.host_str().is_none() {
        return Err(msg(lang, "Die Adresse braucht einen Rechnernamen, z. B. agentdeck.example.de.", "The address needs a host name, e.g. agentdeck.example.com."));
    }
    url.set_path("/");
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

// Bleibt diese Adresse in der App? Ja für die eigene AgentDeck-Adresse (gleicher Ursprung, auch Popout-
// Fenster), die lokale Einrichtungsseite und interne Adressen (about:, blob:, data:). Alles andere – externe
// Links, Test-Server auf anderen Ports, mailto: – öffnet der Standardbrowser des Systems.
fn stays_in_app(app: &AppHandle, url: &Url) -> bool {
    match url.scheme() {
        "about" | "blob" | "data" | "tauri" => return true,
        _ => {}
    }
    if url.host_str() == Some("tauri.localhost") {
        return true;
    }
    match load_config(app).url.as_deref().and_then(|u| Url::parse(u).ok()) {
        Some(base) => base.origin() == url.origin(),
        None => false,
    }
}

fn open_outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

#[tauri::command]
fn get_url(app: AppHandle) -> Option<String> {
    load_config(&app).url
}

#[tauri::command]
fn set_url(app: AppHandle, url: String, lang: Option<String>) -> Result<(), String> {
    let lang = lang.unwrap_or_default();
    let parsed = parse_url(&url, &lang)?;
    save_config(&app, &Config { url: Some(parsed.to_string()) }, &lang)?;
    let win = app.get_webview_window("main").ok_or_else(|| msg(&lang, "Hauptfenster fehlt.", "Main window missing."))?;
    win.navigate(parsed).map_err(|e| e.to_string())
}

fn main() {
    // Linux: WebKitGTK zeigt mit dem DMA-BUF-Renderer unter Wayland und mit NVIDIA-Treibern oft nur ein
    // leeres Fenster. Abschalten, außer der Nutzer hat die Variable selbst gesetzt.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    tauri::Builder::default()
        // zweiter Start: vorhandenes Fenster nach vorn holen statt ein zweites zu öffnen
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![get_url, set_url])
        .setup(|app| {
            let cfg = load_config(app.handle());
            let setup = std::env::args().any(|a| a == "--setup");
            let target = match (&cfg.url, setup) {
                (Some(u), false) => match parse_url(u, "en") {
                    Ok(url) => WebviewUrl::External(url),
                    Err(_) => WebviewUrl::App("index.html".into()),
                },
                _ => WebviewUrl::App("index.html".into()),
            };
            // AgentDeck erkennt die App, ihre Version und das System (Einstellungen → Konto & Geräte,
            // Update-Hinweis mit der passenden Datei). Nur Angaben für die Seite, kein Zugriff auf Tauri-Befehle.
            let version_script = format!(
                "window.agentdeckDesktop = Object.freeze({{ version: {:?}, platform: {:?} }});",
                app.package_info().version.to_string(),
                std::env::consts::OS
            );
            let nav_app = app.handle().clone();
            let win_app = app.handle().clone();
            let builder = WebviewWindowBuilder::new(app, "main", target)
                .title("AgentDeck")
                .inner_size(1400.0, 900.0)
                .min_inner_size(480.0, 360.0)
                .theme(Some(tauri::Theme::Dark))
                // Sonst fängt Tauri Datei-Drops ab und die Seite bekommt kein drop-Ereignis
                // (Dateien ins Terminal oder in den Explorer ziehen)
                .initialization_script(&version_script)
                .disable_drag_drop_handler()
                // Externe Links im Standardbrowser statt in der App (Link im selben Fenster …)
                .on_navigation(move |url| {
                    if stays_in_app(&nav_app, url) {
                        true
                    } else {
                        open_outside(&nav_app, url);
                        false
                    }
                })
                // … und neue Fenster (target="_blank", window.open): eigene Seiten wie bisher in der App
                .on_new_window(move |url, _features| {
                    if stays_in_app(&win_app, &url) {
                        NewWindowResponse::Allow
                    } else {
                        open_outside(&win_app, &url);
                        NewWindowResponse::Deny
                    }
                })
                // Kein Zoomen: Strg+Mausrad, Strg+Plus/Minus und Touchpad-Pinch würden sonst die ganze
                // Oberfläche skalieren und verschieben.
                .zoom_hotkeys_enabled(false);
            // Nur WebView2: --disable-pinch schaltet das Pinch-Zoomen ab; die übrigen Schalter sind Tauris
            // Standardwerte, die beim Überschreiben erhalten bleiben müssen.
            #[cfg(windows)]
            let builder = builder.additional_browser_args(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-pinch",
            );
            builder.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("AgentDeck Desktop could not start");
}

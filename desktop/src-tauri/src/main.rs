// AgentDeck Desktop: zeigt eine AgentDeck-Instanz in einem eigenen Fenster (ohne Adressleiste und Tabs).
// Shows an AgentDeck instance in its own window (no address bar, no tabs). Texte: Deutsch und Englisch.
// Läuft unter Windows (WebView2) und Linux (WebKitGTK).
// Beim ersten Start (oder mit --setup) fragt eine kleine lokale Seite nach der Adresse; sie wird in
// config.json im Konfigurationsordner der App gespeichert (Windows: %APPDATA%\de.ice-cue.agentdeck-desktop,
// Linux: ~/.config/de.ice-cue.agentdeck-desktop). Die Anmeldung bleibt im Browser-Profil der App erhalten.
// Fenstergröße und -position merkt sich das Window-State-Plugin. Schalter: agentdeck-desktop --help.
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

// Schalter auf der Befehlszeile (von Hand ausgewertet, kein zusätzliches Crate)
struct Args {
    setup: bool,
    kiosk: bool,
    url: Option<String>,
}

// Sprache der Konsolen-Ausgaben: Deutsch, wenn die Umgebung auf Deutsch steht, sonst Englisch
fn cli_lang() -> &'static str {
    for var in ["LC_ALL", "LC_MESSAGES", "LANG", "LANGUAGE"] {
        if let Ok(v) = std::env::var(var) {
            if !v.is_empty() {
                return if v.starts_with("de") { "de" } else { "en" };
            }
        }
    }
    "en"
}

fn help_text(lang: &str, version: &str) -> String {
    if lang == "de" {
        format!(
            "AgentDeck Desktop {version} – AgentDeck im eigenen Fenster

Aufruf: agentdeck-desktop [Schalter]

  --url <adresse>  Adresse der AgentDeck-Instanz speichern und öffnen
  --setup          Einrichtungsseite zeigen (Adresse ändern)
  --kiosk          Vollbild ohne Rahmen; Strg+Q beendet. Ohne grafische
                   Oberfläche (Textkonsole) startet die App über cage.
  --version        Version ausgeben
  --help           Diese Hilfe
"
        )
    } else {
        format!(
            "AgentDeck Desktop {version} – AgentDeck in its own window

Usage: agentdeck-desktop [options]

  --url <address>  save and open the address of the AgentDeck instance
  --setup          show the setup page (change the address)
  --kiosk          full screen without frame; Ctrl+Q quits. Without a
                   graphical session (text console) the app starts via cage.
  --version        print the version
  --help           this help
"
        )
    }
}

fn parse_args() -> Args {
    let lang = cli_lang();
    let version = env!("CARGO_PKG_VERSION");
    let mut args = Args { setup: false, kiosk: false, url: None };
    let mut it = std::env::args().skip(1);
    while let Some(a) = it.next() {
        match a.as_str() {
            "--setup" => args.setup = true,
            "--kiosk" => args.kiosk = true,
            "--url" => match it.next() {
                Some(u) => args.url = Some(u),
                None => {
                    eprintln!("{}", msg(lang, "--url braucht eine Adresse, z. B. --url https://agentdeck.example.de", "--url needs an address, e.g. --url https://agentdeck.example.com"));
                    std::process::exit(2);
                }
            },
            "--version" | "-V" => {
                println!("AgentDeck Desktop {version}");
                std::process::exit(0);
            }
            "--help" | "-h" => {
                print!("{}", help_text(lang, version));
                std::process::exit(0);
            }
            _ if a.starts_with("--url=") => args.url = Some(a["--url=".len()..].to_string()),
            // Unbekanntes wird übergangen (z. B. Schalter, die eine AppImage selbst auswertet)
            _ => {}
        }
    }
    args
}

// Linux ohne grafische Oberfläche (Textkonsole): --kiosk startet die App in cage, einem kleinen
// Wayland-Compositor für genau ein Vollbild-Fenster mit Maus und Tastatur. Innerhalb von cage ist
// WAYLAND_DISPLAY gesetzt, dort geht es normal weiter. Endet die App, endet cage, und die Konsole ist zurück.
#[cfg(target_os = "linux")]
fn relaunch_in_cage_if_needed(args: &Args) {
    let graphical = std::env::var_os("WAYLAND_DISPLAY").is_some() || std::env::var_os("DISPLAY").is_some();
    if !args.kiosk || graphical {
        return;
    }
    let lang = cli_lang();
    // AppImage: der Pfad der AppImage selbst (current_exe läge im vorübergehend eingehängten Abbild)
    let exe = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .or_else(|| std::env::current_exe().ok());
    let Some(exe) = exe else {
        eprintln!("{}", msg(lang, "Programmpfad nicht gefunden.", "Program path not found."));
        std::process::exit(1);
    };
    // -s: Wechsel auf andere Konsolen (Strg+Alt+F2 …) bleibt möglich
    match std::process::Command::new("cage").arg("-s").arg("--").arg(&exe).args(std::env::args_os().skip(1)).status() {
        Ok(status) => std::process::exit(status.code().unwrap_or(1)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            eprintln!(
                "{}",
                msg(
                    lang,
                    "Für den Kiosk-Modus ohne grafische Oberfläche fehlt cage.\n  Debian/Ubuntu: sudo apt install cage\n  Arch/CachyOS:  sudo pacman -S cage",
                    "Kiosk mode without a graphical session needs cage.\n  Debian/Ubuntu: sudo apt install cage\n  Arch/CachyOS:  sudo pacman -S cage",
                )
            );
            std::process::exit(1);
        }
        Err(e) => {
            eprintln!("cage: {e}");
            std::process::exit(1);
        }
    }
}

// Symbol in Titelleiste und Taskleiste unter Wayland: Der Desktop nimmt es aus der Startdatei, die so heißt wie das
// Programm (agentdeck-desktop.desktop). Die Pakete bringen sie mit (linux/agentdeck-desktop.desktop). Eine AppImage ist
// nicht installiert, darum legt sie die Datei im Benutzerordner an: im Menü unsichtbar (NoDisplay), mit TryExec, damit
// sie nach dem Löschen der AppImage nicht mehr zählt. Eine fremde Datei gleichen Namens bleibt unberührt.
#[cfg(any(target_os = "linux", test))]
const DESKTOP_MARK: &str = "X-AgentDeck-AppImage=true";

#[cfg(any(target_os = "linux", test))]
fn desktop_entry(appimage: &str, icon: &str) -> Option<String> {
    // Zeilenumbrüche im Pfad würden weitere Einträge einschleusen
    if appimage.chars().chain(icon.chars()).any(char::is_control) {
        return None;
    }
    // Werte: Backslash verdoppeln. Exec zusätzlich in Anführungszeichen mit eigenen Regeln, % ist ein Platzhalter
    let value = |s: &str| s.replace('\\', "\\\\");
    let mut exec = String::new();
    for c in appimage.chars() {
        match c {
            '"' | '`' | '$' | '\\' => exec.extend(['\\', c]),
            '%' => exec.push_str("%%"),
            _ => exec.push(c),
        }
    }
    Some(format!(
        "[Desktop Entry]\nType=Application\nName=AgentDeck\nExec=\"{}\"\nTryExec={}\nIcon={}\nStartupWMClass=agentdeck-desktop\nCategories=Development;\nTerminal=false\nNoDisplay=true\n{DESKTOP_MARK}\n",
        value(&exec),
        value(appimage),
        value(icon)
    ))
}

#[cfg(target_os = "linux")]
fn install_appimage_icon() {
    let Some(appimage) = std::env::var_os("APPIMAGE") else { return };
    let data = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")));
    let Some(data) = data else { return };
    let entry = data.join("applications/agentdeck-desktop.desktop");
    let old = fs::read_to_string(&entry).ok();
    if entry.exists() && !old.as_deref().is_some_and(|s| s.contains(DESKTOP_MARK)) {
        return;
    }
    // Paket ist installiert: dessen Startdatei gilt
    if old.is_none() && ["/usr/share", "/usr/local/share"].iter().any(|d| PathBuf::from(d).join("applications/agentdeck-desktop.desktop").exists()) {
        return;
    }
    // fester Pfad statt Name: ein gerade erst angelegtes Symbol kennt der Symbol-Zwischenspeicher noch nicht
    let icon = data.join("icons/hicolor/128x128/apps/agentdeck-desktop.png");
    let (Some(app), Some(icon_path)) = (appimage.to_str(), icon.to_str()) else { return };
    let Some(text) = desktop_entry(app, icon_path) else { return };
    // nur ein Schönheitsfehler: Scheitert etwas, startet die App trotzdem
    let write = |path: &PathBuf, bytes: &[u8]| -> std::io::Result<()> {
        if fs::read(path).is_ok_and(|b| b == bytes) {
            return Ok(());
        }
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        fs::write(path, bytes)
    };
    if write(&icon, include_bytes!("../icons/128x128.png")).is_ok() {
        let _ = write(&entry, text.as_bytes());
    }
}

// Kiosk: Strg+Q öffnet diese Adresse als neues Fenster; on_new_window erkennt sie und beendet die App.
// (Die AgentDeck-Seite hat bewusst keinen Zugriff auf Tauri-Befehle, und window.close() ist für sie gesperrt.)
const QUIT_URL: &str = "agentdeck-quit:now";
const KIOSK_SCRIPT: &str = r#"window.addEventListener("keydown", (e) => {
  if (e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && (e.key === "q" || e.key === "Q")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    window.open("agentdeck-quit:now");
  }
}, true);"#;

fn main() {
    let args = parse_args();

    // Linux: WebKitGTK zeigt mit dem DMA-BUF-Renderer unter Wayland und mit NVIDIA-Treibern oft nur ein
    // leeres Fenster. Abschalten, außer der Nutzer hat die Variable selbst gesetzt.
    #[cfg(target_os = "linux")]
    {
        relaunch_in_cage_if_needed(&args);
        install_appimage_icon();
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }

    let kiosk = args.kiosk;
    // Ohne das Klick-Skript des Plugins: Es fängt Links mit target="_blank" ab und ruft einen Befehl auf, den die
    // AgentDeck-Seite nicht ausführen darf – der Klick verpufft. on_new_window öffnet sie stattdessen.
    let opener = tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build();
    let mut builder = tauri::Builder::default().plugin(opener);
    if !kiosk {
        // Zweiter Start: vorhandenes Fenster nach vorn holen statt ein zweites zu öffnen. Nicht im Kiosk:
        // Der läuft oft auf einem eigenen Bildschirm (Textkonsole mit cage), während in der Desktop-Sitzung
        // desselben Benutzers schon ein Fenster offen ist – er würde sich sonst sofort wieder beenden.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }));
        // Fenstergröße und -position nur im normalen Fenster merken; im Kiosk würde das Plugin das Vollbild
        // überschreiben bzw. den Vollbild-Zustand für den nächsten normalen Start speichern.
        builder = builder.plugin(tauri_plugin_window_state::Builder::default().build());
    }
    builder
        .invoke_handler(tauri::generate_handler![get_url, set_url])
        .setup(move |app| {
            // --url: Adresse prüfen und speichern, bevor das Fenster sie öffnet
            if let Some(u) = &args.url {
                let lang = cli_lang();
                let saved = parse_url(u, lang).and_then(|url| save_config(app.handle(), &Config { url: Some(url.to_string()) }, lang));
                if let Err(e) = saved {
                    eprintln!("{e}");
                    std::process::exit(2);
                }
            }
            let cfg = load_config(app.handle());
            let target = match (&cfg.url, args.setup) {
                (Some(u), false) => match parse_url(u, "en") {
                    Ok(url) => WebviewUrl::External(url),
                    Err(_) => WebviewUrl::App("index.html".into()),
                },
                _ => WebviewUrl::App("index.html".into()),
            };
            // AgentDeck erkennt die App, ihre Version und das System (Einstellungen → Konto & Geräte,
            // Update-Hinweis mit der passenden Datei). Nur Angaben für die Seite, kein Zugriff auf Tauri-Befehle.
            let version_script = format!(
                "window.agentdeckDesktop = Object.freeze({{ version: {:?}, platform: {:?}, kiosk: {} }});",
                app.package_info().version.to_string(),
                std::env::consts::OS,
                kiosk
            );
            let nav_app = app.handle().clone();
            let win_app = app.handle().clone();
            let mut builder = WebviewWindowBuilder::new(app, "main", target)
                .title("AgentDeck")
                .inner_size(1400.0, 900.0)
                .min_inner_size(480.0, 360.0)
                .theme(Some(tauri::Theme::Dark))
                .initialization_script(&version_script)
                // Sonst fängt Tauri Datei-Drops ab und die Seite bekommt kein drop-Ereignis
                // (Dateien ins Terminal oder in den Explorer ziehen)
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
                    if kiosk && url.as_str() == QUIT_URL {
                        win_app.exit(0);
                        return NewWindowResponse::Deny;
                    }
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
            if kiosk {
                builder = builder.fullscreen(true).decorations(false).initialization_script(KIOSK_SCRIPT);
            }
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

#[cfg(test)]
mod tests {
    use super::desktop_entry;

    #[test]
    fn exec_wird_richtig_maskiert() {
        let e = desktop_entry("/home/a b/Agent$Deck 100%\".AppImage", "/i.png").unwrap();
        assert!(e.contains("Exec=\"/home/a b/Agent\\\\$Deck 100%%\\\\\".AppImage\"\n"), "{e}");
        assert!(e.contains("TryExec=/home/a b/Agent$Deck 100%\".AppImage\n"), "{e}");
    }

    #[test]
    fn zeilenumbruch_im_pfad_wird_abgelehnt() {
        assert!(desktop_entry("/x\nExec=boese", "/i.png").is_none());
    }
}

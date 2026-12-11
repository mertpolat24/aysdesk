#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod capture;
mod config;
mod service_helper;
mod updater;
mod win_input;

use base64::Engine;
use config::{load_effective_branding, save_user_server_settings, BrandingConfig};
use std::fs;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{
    ipc::Response,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindowBuilder,
};
use updater::{UpdateCheckResult, UpdateInstallResult};
use win_input::{ClipboardPollResult, DisplayBounds, RemoteControlEvent, ScreenInfo};

static ACTIVE_SCREEN: AtomicUsize = AtomicUsize::new(0);
static QUITTING: AtomicBool = AtomicBool::new(false);
static SINGLE_INSTANCE_HANDLE: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

pub fn release_single_instance() {
    #[cfg(windows)]
    {
        let h = SINGLE_INSTANCE_HANDLE.swap(0, Ordering::SeqCst);
        if h != 0 {
            unsafe {
                windows_sys::Win32::Foundation::CloseHandle(h as *mut _);
            }
        }
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalFilePayload {
    name: String,
    size: u64,
    data_base64: String,
}

fn get_active_bounds() -> DisplayBounds {
    let screens = win_input::enumerate_screens();
    let idx = ACTIVE_SCREEN.load(Ordering::Relaxed);
    screens
        .get(idx)
        .or_else(|| screens.first())
        .map(|s| s.bounds.clone())
        .unwrap_or(DisplayBounds { x: 0, y: 0, width: 1920, height: 1080 })
}

#[tauri::command]
fn get_branding() -> BrandingConfig {
    load_effective_branding()
}

#[tauri::command]
fn get_device_id() -> String {
    if detect_pro_mode() {
        config::get_pro_device_id()
    } else {
        config::get_stable_device_id()
    }
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn set_viewer_shortcut_capture(app: AppHandle, window: tauri::WebviewWindow, enabled: bool) {
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        win_input::set_viewer_keyboard_hook(&app, hwnd.0 as isize, enabled);
    }
}

#[tauri::command]
fn get_hostname() -> String {
    hostname::get()
        .ok()
        .and_then(|s| s.into_string().ok())
        .unwrap_or_else(|| "AysDesk PC".into())
}

#[tauri::command]
fn get_windows_username() -> String {
    std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_default()
}

fn extract_enroll_code_from_exe_name() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    let stem = exe.file_stem()?.to_str()?;
    // Örn: AysDesk-K7M9P2X4 veya AysDesk-K7M9P2X4 (1)
    let stripped = stem
        .strip_prefix("AysDesk-")
        .or_else(|| stem.strip_prefix("aysdesk-"))?;
    let token: String = stripped
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric())
        .collect();
    if token.len() >= 6 && token.len() <= 20 {
        Some(token.to_ascii_uppercase())
    } else {
        None
    }
}

#[tauri::command]
fn get_startup_enroll_code() -> Option<String> {
    extract_enroll_code_from_exe_name()
}

fn find_connect_uri_in_args() -> Option<String> {
    std::env::args().find(|a| {
        let low = a.to_ascii_lowercase();
        low.starts_with("aysdesk://") || low.starts_with("aysdeskpro://")
    })
}

#[tauri::command]
fn get_startup_connect_uri() -> Option<String> {
    find_connect_uri_in_args()
}

fn detect_pro_mode() -> bool {
    if std::env::args().any(|a| a.eq_ignore_ascii_case("--pro")) {
        return true;
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(stem) = exe.file_stem().and_then(|s| s.to_str()) {
            let lower = stem.to_ascii_lowercase();
            if lower.starts_with("aysdeskpro") || lower.starts_with("aysdesk-pro") || lower.contains("professional") {
                return true;
            }
        }
    }
    false
}

#[tauri::command]
fn is_pro_mode() -> bool {
    detect_pro_mode()
}

fn pending_uri_file_path() -> Option<std::path::PathBuf> {
    let base = dirs::data_local_dir()?;
    let dir = base.join("AysDesk");
    let _ = fs::create_dir_all(&dir);
    let name = if detect_pro_mode() {
        "pending_uri_pro.txt"
    } else {
        "pending_uri.txt"
    };
    Some(dir.join(name))
}

fn build_pro_icon() -> Option<tauri::image::Image<'static>> {
    tauri::image::Image::from_bytes(include_bytes!("../icons/icon-pro.png"))
        .ok()
        .map(|img| img.to_owned())
}

#[cfg(windows)]
fn register_uri_protocol() {
    use std::ptr::null_mut;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE,
        REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let Some(exe_str) = exe.to_str() else {
        return;
    };

    unsafe fn set_reg_sz(subkey: &str, name: Option<&str>, value: &str) {
        let subkey_w: Vec<u16> = subkey.encode_utf16().chain(std::iter::once(0)).collect();
        let mut hkey: HKEY = null_mut();
        let status = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            subkey_w.as_ptr(),
            0,
            null_mut(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            null_mut(),
            &mut hkey,
            null_mut(),
        );
        if status != 0 || hkey.is_null() {
            return;
        }
        let name_w: Option<Vec<u16>> =
            name.map(|n| n.encode_utf16().chain(std::iter::once(0)).collect());
        let val_w: Vec<u16> = value.encode_utf16().chain(std::iter::once(0)).collect();
        let _ = RegSetValueExW(
            hkey,
            name_w.as_ref().map(|v| v.as_ptr()).unwrap_or(null_mut()),
            0,
            REG_SZ,
            val_w.as_ptr() as *const u8,
            (val_w.len() * 2) as u32,
        );
        let _ = RegCloseKey(hkey);
    }

    let is_pro = detect_pro_mode();
    let (scheme, title_desc) = if is_pro {
        ("aysdeskpro", "URL:AysDesk Professional Protocol")
    } else {
        ("aysdesk", "URL:AysDesk Protocol")
    };

    unsafe {
        let base_key = format!("Software\\Classes\\{}", scheme);
        set_reg_sz(&base_key, None, title_desc);
        set_reg_sz(&base_key, Some("URL Protocol"), "");
        set_reg_sz(
            &format!("{}\\DefaultIcon", base_key),
            None,
            &format!("\"{}\",0", exe_str),
        );
        set_reg_sz(
            &format!("{}\\shell\\open\\command", base_key),
            None,
            &format!("\"{}\" \"%1\"", exe_str),
        );
    }
}

#[tauri::command]
fn save_server_settings(server_url: String, server_public_key: String) -> BrandingConfig {
    save_user_server_settings(&server_url, &server_public_key)
}

#[tauri::command]
fn get_screens() -> Vec<ScreenInfo> {
    win_input::enumerate_screens()
}

#[tauri::command]
fn set_active_screen(app: AppHandle, index: usize) {
    ACTIVE_SCREEN.store(index, Ordering::Relaxed);
    capture::reset_capture_diff();
    let bounds = get_active_bounds();
    if let Some(win) = app.get_webview_window("remote-cursor") {
        let _ = win.set_position(PhysicalPosition::new(bounds.x, bounds.y));
        let _ = win.set_size(PhysicalSize::new(bounds.width as u32, bounds.height as u32));
    }
}

#[tauri::command]
fn focus_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(1200));
            if let Some(mw) = app_clone.get_webview_window("main") {
                let _ = mw.set_always_on_top(false);
            }
        });
    }
}

#[tauri::command]
fn focus_session_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.maximize();
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(900));
            if let Some(mw) = app_clone.get_webview_window("main") {
                let _ = mw.set_always_on_top(false);
            }
        });
    }
}

#[tauri::command]
fn close_current_window(window: tauri::WebviewWindow) {
    let _ = window.close();
}

#[tauri::command]
fn set_fullscreen(window: tauri::WebviewWindow, enabled: bool) -> bool {
    let _ = window.set_fullscreen(enabled);
    window.is_fullscreen().unwrap_or(enabled)
}

static POPOUT_PAYLOADS: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> =
    std::sync::OnceLock::new();

fn popout_payload_store() -> &'static std::sync::Mutex<std::collections::HashMap<String, String>> {
    POPOUT_PAYLOADS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

#[tauri::command]
fn take_popout_payload(popout_key: String) -> Option<String> {
    let safe_key: String = popout_key
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(48)
        .collect();
    if safe_key.is_empty() {
        return None;
    }
    popout_payload_store().lock().ok()?.remove(&safe_key)
}

#[tauri::command]
async fn open_viewer_popout(
    app: AppHandle,
    popout_key: String,
    title: String,
    x: Option<i32>,
    y: Option<i32>,
    payload_json: Option<String>,
) -> Result<String, String> {
    let safe_key: String = popout_key
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(48)
        .collect();
    if safe_key.is_empty() {
        return Err("Geçersiz pencere anahtarı".into());
    }
    if let Some(json) = payload_json {
        if let Ok(mut guard) = popout_payload_store().lock() {
            if guard.len() > 32 {
                guard.clear();
            }
            guard.insert(safe_key.clone(), json);
        }
    }
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let label = format!("viewer-popout-{}", ts);
    let url = format!("index.html?popoutKey={}", safe_key);
    let builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(url.into()))
        .title(&title)
        .inner_size(1060.0, 680.0)
        .min_inner_size(640.0, 420.0)
        .resizable(true)
        .decorations(true);

    let builder = if let (Some(px), Some(py)) = (x, y) {
        builder.position((px - 140).max(0) as f64, (py - 20).max(0) as f64)
    } else {
        builder.center()
    };
    let win = match builder.build() {
        Ok(w) => w,
        Err(e) => {
            if let Ok(mut guard) = popout_payload_store().lock() {
                guard.remove(&safe_key);
            }
            return Err(e.to_string());
        }
    };
    if detect_pro_mode() {
        if let Some(ic) = build_pro_icon() {
            let _ = win.set_icon(ic);
        }
    }
    let _ = win.set_focus();
    Ok(label)
}

#[tauri::command]
fn get_service_status() -> service_helper::ServiceStatusInfo {
    service_helper::get_service_status()
}

#[tauri::command]
async fn install_system_service() -> Result<service_helper::ServiceStatusInfo, String> {
    tokio::task::spawn_blocking(service_helper::install_service_elevated)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn is_window_hidden(app: AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(true);
        let minimized = w.is_minimized().unwrap_or(false);
        return !visible || minimized;
    }
    false
}

#[tauri::command]
fn sync_clipboard_seq() {
    #[cfg(windows)]
    win_input::sync_clipboard_sequence();
}

#[tauri::command]
async fn poll_clipboard(force: bool) -> ClipboardPollResult {
    #[cfg(windows)]
    {
        return tokio::task::spawn_blocking(move || win_input::poll_clipboard(force))
            .await
            .unwrap_or(ClipboardPollResult {
                changed: false,
                text: None,
                files: Vec::new(),
            });
    }
    #[cfg(not(windows))]
    {
        let _ = force;
        ClipboardPollResult {
            changed: false,
            text: None,
            files: Vec::new(),
        }
    }
}

#[tauri::command]
fn set_clipboard_text(text: String) {
    #[cfg(windows)]
    win_input::write_clipboard_text(&text);
}

#[tauri::command]
fn set_clipboard_files(paths: Vec<String>) {
    #[cfg(windows)]
    win_input::write_clipboard_files(&paths);
}

#[tauri::command]
fn read_local_file_base64(path: String) -> Result<LocalFilePayload, String> {
    let p = std::path::Path::new(&path);
    let meta = fs::metadata(p).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("Sadece dosya kopyalanabilir.".into());
    }
    if meta.len() > 25 * 1024 * 1024 {
        return Err("Dosya 25 MB sınırını aşıyor.".into());
    }
    let name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("dosya.bin")
        .to_string();
    let bytes = fs::read(p).map_err(|e| e.to_string())?;
    let data_base64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(LocalFilePayload {
        name,
        size: meta.len(),
        data_base64,
    })
}

#[tauri::command]
fn save_clipboard_file(batch_id: String, file_name: String, data_base64: String) -> Result<String, String> {
    let safe_batch: String = batch_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(36)
        .collect();
    let safe_name: String = std::path::Path::new(&file_name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("dosya.bin")
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    let dir = std::env::temp_dir()
        .join("AysDeskClipboard")
        .join(if safe_batch.is_empty() { "latest".to_string() } else { safe_batch });
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let target = dir.join(safe_name);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64)
        .map_err(|e| e.to_string())?;
    fs::write(&target, bytes).map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
async fn wake_display() {
    let _ = tokio::task::spawn_blocking(win_input::wake_display).await;
}

#[tauri::command]
async fn set_privacy_screen(app: AppHandle, enabled: bool) -> bool {
    // Mevcut gizlilik pencerelerini kapat
    for (label, win) in app.webview_windows() {
        if label.starts_with("privacy-") {
            let _ = win.destroy();
        }
    }
    if !enabled {
        return false;
    }

    let screens = win_input::enumerate_screens();
    for s in screens {
        let label = format!("privacy-{}", s.index);
        if let Ok(win) = WebviewWindowBuilder::new(
            &app,
            &label,
            WebviewUrl::App("overlay-privacy.html".into()),
        )
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .build()
        {
            let _ = win.set_position(PhysicalPosition::new(s.bounds.x, s.bounds.y));
            let _ = win.set_size(PhysicalSize::new(s.bounds.width as u32, s.bounds.height as u32));
            let _ = win.set_ignore_cursor_events(true);
            #[cfg(windows)]
            if let Ok(hwnd) = win.hwnd() {
                win_input::exclude_hwnd_from_capture(hwnd.0 as isize);
            }
        }
    }
    true
}

#[tauri::command]
async fn start_remote_cursor(app: AppHandle, label: String) {
    if let Some(old) = app.get_webview_window("remote-cursor") {
        let _ = old.destroy();
    }
    let bounds = get_active_bounds();
    let safe_label = label
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | '&' | '"' | '\''))
        .take(32)
        .collect::<String>();

    if let Ok(win) = WebviewWindowBuilder::new(
        &app,
        "remote-cursor",
        WebviewUrl::App("overlay-cursor.html".into()),
    )
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focused(false)
    .shadow(false)
    .build()
    {
        let _ = win.set_position(PhysicalPosition::new(bounds.x, bounds.y));
        let _ = win.set_size(PhysicalSize::new(bounds.width as u32, bounds.height as u32));
        let _ = win.set_ignore_cursor_events(true);
        // Host kendi ekranında mavi imleci görür; fakat bağlanan kullanıcının yayınında görünmez
        #[cfg(windows)]
        if let Ok(hwnd) = win.hwnd() {
            win_input::exclude_hwnd_from_capture(hwnd.0 as isize);
        }
        let label_json = serde_json::to_string(&safe_label).unwrap_or_else(|_| "\"Uzak Kullanıcı\"".into());
        let win_clone = win.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let _ = win_clone.eval(&format!("window.__setLabel && window.__setLabel({});", label_json));
        });
        #[cfg(windows)]
        win_input::start_host_cursor_monitor(app.clone());
        capture::reset_capture_diff();
    }
}

#[tauri::command]
fn stop_remote_cursor(app: AppHandle) {
    #[cfg(windows)]
    win_input::stop_host_cursor_monitor();
    win_input::reset_input_state();
    if let Some(old) = app.get_webview_window("remote-cursor") {
        let _ = old.hide();
        let _ = old.close();
        let _ = old.destroy();
    }
}

#[tauri::command]
async fn open_host_toolbar(app: AppHandle, peer_label: String, control_enabled: bool) {
    if let Some(old) = app.get_webview_window("host-toolbar") {
        let _ = old.destroy();
    }
    let safe_peer = peer_label
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | '&' | '"' | '\''))
        .take(26)
        .collect::<String>();

    if let Ok(win) = WebviewWindowBuilder::new(
        &app,
        "host-toolbar",
        WebviewUrl::App("overlay-toolbar.html".into()),
    )
    .inner_size(448.0, 54.0)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .build()
    {
        if let Ok(Some(mon)) = win.primary_monitor() {
            let sf = mon.scale_factor();
            let mon_w = mon.size().width as f64 / sf;
            let x = ((mon_w - 448.0) / 2.0).max(12.0) * sf;
            let y = 12.0 * sf;
            let _ = win.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
        }
        #[cfg(windows)]
        if let Ok(hwnd) = win.hwnd() {
            win_input::exclude_hwnd_from_capture(hwnd.0 as isize);
            win_input::set_host_toolbar_hwnd(hwnd.0 as isize);
        }
        let branding = load_effective_branding();
        let peer_json = serde_json::to_string(&safe_peer).unwrap_or_else(|_| "\"Uzak Kullanıcı\"".into());
        let logo_json = serde_json::to_string(&branding.logo_data_url.unwrap_or_default()).unwrap_or_else(|_| "\"\"".into());
        let ctrl_str = if control_enabled { "true" } else { "false" };
        let win_clone = win.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let _ = win_clone.eval(&format!(
                "window.__initToolbar && window.__initToolbar({}, {}, {});",
                peer_json, ctrl_str, logo_json
            ));
        });
    }
}

#[tauri::command]
fn update_host_toolbar(app: AppHandle, control_enabled: bool) {
    if let Some(win) = app.get_webview_window("host-toolbar") {
        let _ = win.eval(&format!(
            "window.__setControlEnabled && window.__setControlEnabled({});",
            if control_enabled { "true" } else { "false" }
        ));
    }
}

#[tauri::command]
fn close_host_toolbar(app: AppHandle) {
    #[cfg(windows)]
    win_input::set_host_toolbar_hwnd(0);
    if let Some(old) = app.get_webview_window("host-toolbar") {
        let _ = old.hide();
        let _ = old.close();
        let _ = old.destroy();
    }
}

#[tauri::command]
fn toolbar_move(app: AppHandle, dx: i32, dy: i32) {
    if let Some(win) = app.get_webview_window("host-toolbar") {
        if let Ok(pos) = win.outer_position() {
            let _ = win.set_position(PhysicalPosition::new(pos.x + dx, pos.y + dy));
        }
    }
}

#[tauri::command]
fn toolbar_resize(app: AppHandle, collapsed: bool) {
    if let Some(win) = app.get_webview_window("host-toolbar") {
        let sf = win.scale_factor().unwrap_or(1.0);
        let next_w = ((if collapsed { 54.0 } else { 448.0 }) * sf).round() as u32;
        let next_h = (54.0 * sf).round() as u32;
        if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
            let next_x = pos.x + ((size.width as i32 - next_w as i32) / 2);
            let _ = win.set_position(PhysicalPosition::new(next_x, pos.y));
        }
        let _ = win.set_size(PhysicalSize::new(next_w, next_h));
    }
}

#[tauri::command]
fn toolbar_action(app: AppHandle, action: String) {
    if action == "disconnect" {
        close_host_toolbar(app.clone());
        stop_remote_cursor(app.clone());
        if let Some(mw) = app.get_webview_window("main") {
            let _ = mw.eval("window.__aysHostDisconnect && window.__aysHostDisconnect();");
        }
    } else if action == "toggle-chat" {
        focus_window(app.clone());
    }
    let _ = app.emit("ays:host-toolbar-action", action);
}

#[tauri::command]
fn save_received_file(file_name: String, data_base64: String) -> Result<String, String> {
    let safe_name: String = std::path::Path::new(&file_name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("dosya.bin")
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    let dir = dirs::download_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("AysDesk");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let target = dir.join(format!("{}-{}", ts, safe_name));
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64)
        .map_err(|e| e.to_string())?;
    fs::write(&target, bytes).map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
async fn check_update(app: AppHandle) -> UpdateCheckResult {
    let current = app.package_info().version.to_string();
    updater::check_update(&current).await
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    download_url: String,
    silent_background: Option<bool>,
) -> UpdateInstallResult {
    QUITTING.store(true, Ordering::SeqCst);
    let res = updater::install_update(&app, &download_url, silent_background.unwrap_or(false)).await;
    if !res.ok {
        QUITTING.store(false, Ordering::SeqCst);
    }
    res
}

static WAS_SECURE_DESKTOP: AtomicBool = AtomicBool::new(false);

#[tauri::command]
async fn capture_frame(
    quality: Option<u8>,
    max_width: Option<i32>,
    force: Option<bool>,
) -> Response {
    let bounds = get_active_bounds();
    let q = quality.unwrap_or(68);
    let mw = max_width.unwrap_or(1920);
    let f = force.unwrap_or(false);
    let jpeg = tokio::task::spawn_blocking(move || {
        if !service_helper::is_input_desktop_accessible() {
            WAS_SECURE_DESKTOP.store(true, Ordering::Relaxed);
            if let Some(frame) = service_helper::pipe_capture_monitor_jpeg(&bounds, q, mw, f) {
                return Some(frame);
            }
            return None;
        }
        let recovered_from_lock = WAS_SECURE_DESKTOP.swap(false, Ordering::Relaxed);
        capture::capture_monitor_jpeg(&bounds, q, mw, f || recovered_from_lock)
    })
    .await
    .ok()
    .flatten()
    .unwrap_or_default();
    Response::new(jpeg)
}

#[tauri::command]
fn inject_input(app: AppHandle, evt: serde_json::Value) {
    let bounds = get_active_bounds();
    let parsed: RemoteControlEvent = match serde_json::from_value(evt.clone()) {
        Ok(p) => p,
        Err(_) => return,
    };

    if let RemoteControlEvent::Shortcut { name } = &parsed {
        if name == "ctrl-alt-del" {
            service_helper::trigger_ctrl_alt_del();
            return;
        }
    }

    #[cfg(windows)]
    if !service_helper::is_input_desktop_accessible() {
        if let Ok(json_bytes) = serde_json::to_vec(&evt) {
            if service_helper::pipe_inject_input_json(&json_bytes, &bounds) {
                return;
            }
        }
    }

    // Bağlanan kişi tıkladığında kontrol tekrar ona geçer (birebir AnyDesk)
    if matches!(parsed, RemoteControlEvent::MouseDown { .. }) {
        #[cfg(windows)]
        win_input::claim_remote_cursor(&app);
    }

    // Bağlanan kişinin imleci host AysDesk penceresinin engelli alanına gelince tıklanamaz imleç bildir
    if let RemoteControlEvent::MouseMove { x, y } = &parsed {
        #[cfg(windows)]
        win_input::check_blocked_hover(&app, *x, *y, &bounds);
    }

    if !win_input::is_host_owning_cursor() {
        if let Some(cur) = app.get_webview_window("remote-cursor") {
            let sf = cur.scale_factor().unwrap_or(1.0);
            let logical_w = (bounds.width as f64 / sf).max(1.0);
            let logical_h = (bounds.height as f64 / sf).max(1.0);
            match &parsed {
                RemoteControlEvent::MouseMove { x, y }
                | RemoteControlEvent::MouseDown { x, y, .. }
                | RemoteControlEvent::MouseUp { x, y, .. } => {
                    let px = (x.clamp(0.0, 1.0) * (logical_w - 1.0)).round() as i32;
                    let py = (y.clamp(0.0, 1.0) * (logical_h - 1.0)).round() as i32;
                    let _ = cur.eval(&format!("window.__moveCursor&&window.__moveCursor({},{})", px, py));
                }
                _ => {}
            }
        }
    }

    win_input::inject(&parsed, &bounds);
}

#[cfg(windows)]
fn ensure_single_instance() -> bool {
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS};
    use windows_sys::Win32::System::Threading::{
        CreateMutexW, OpenEventW, SetEvent, EVENT_MODIFY_STATE,
    };

    let (mutex_str, event_str) = if detect_pro_mode() {
        ("Local\\AysDeskPro_SingleInstance_Mutex\0", "Local\\AysDeskPro_ShowWindow_Event\0")
    } else {
        ("Local\\AysDesk_SingleInstance_Mutex\0", "Local\\AysDesk_ShowWindow_Event\0")
    };
    let mutex_name: Vec<u16> = mutex_str.encode_utf16().collect();
    let event_name: Vec<u16> = event_str.encode_utf16().collect();
    unsafe {
        let h = CreateMutexW(null_mut(), 0, mutex_name.as_ptr());
        if !h.is_null() && GetLastError() == ERROR_ALREADY_EXISTS {
            if let Some(uri) = find_connect_uri_in_args() {
                if let Some(path) = pending_uri_file_path() {
                    let _ = fs::write(path, uri);
                }
            }
            let ev = OpenEventW(EVENT_MODIFY_STATE, 0, event_name.as_ptr());
            if !ev.is_null() {
                SetEvent(ev);
                CloseHandle(ev);
            }
            CloseHandle(h);
            return false;
        }
        SINGLE_INSTANCE_HANDLE.store(h as isize, Ordering::SeqCst);
    }
    true
}

#[cfg(windows)]
fn start_show_window_listener(app: AppHandle) {
    use std::ptr::null_mut;
    use windows_sys::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};

    std::thread::spawn(move || {
        let event_str = if detect_pro_mode() {
            "Local\\AysDeskPro_ShowWindow_Event\0"
        } else {
            "Local\\AysDesk_ShowWindow_Event\0"
        };
        let event_name: Vec<u16> = event_str.encode_utf16().collect();
        unsafe {
            let ev = CreateEventW(null_mut(), 0, 0, event_name.as_ptr());
            if ev.is_null() {
                return;
            }
            loop {
                if WaitForSingleObject(ev, INFINITE) == 0 {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.unminimize();
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                    if let Some(path) = pending_uri_file_path() {
                        if let Ok(uri) = fs::read_to_string(&path) {
                            let _ = fs::remove_file(&path);
                            let trimmed = uri.trim().to_string();
                            if !trimmed.is_empty() {
                                let _ = app.emit("ays:connect-uri", trimmed);
                            }
                        }
                    }
                }
            }
        }
    });
}

#[cfg(windows)]
fn configure_webview_data_dir() {
    if let Some(base) = dirs::data_local_dir() {
        let folder = if detect_pro_mode() {
            base.join("AysDeskPro").join("WebView2")
        } else {
            base.join("AysDesk").join("WebView2")
        };
        let _ = fs::create_dir_all(&folder);
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &folder);
    }
}

fn main() {
    if std::env::args().any(|a| a == "--service") {
        service_helper::run_windows_service();
        return;
    }
    if std::env::args().any(|a| a == "--secure-agent") {
        service_helper::run_secure_agent();
        return;
    }
    if std::env::args().any(|a| a == "--install-service") {
        let _ = service_helper::install_service_direct();
        return;
    }
    if std::env::args().any(|a| a == "--uninstall-service") {
        service_helper::uninstall_service_direct();
        return;
    }

    #[cfg(windows)]
    if !ensure_single_instance() {
        return;
    }

    #[cfg(windows)]
    configure_webview_data_dir();

    tauri::Builder::default()
        .setup(|app| {
            let branding = load_effective_branding();
            let start_bg = std::env::args().any(|a| a == "--background");
            let pro_mode = detect_pro_mode();
            let pro_icon = if pro_mode { build_pro_icon() } else { None };
            if let Some(w) = app.get_webview_window("main") {
                #[cfg(windows)]
                if let Ok(hwnd) = w.hwnd() {
                    win_input::set_main_app_hwnd(hwnd.0 as isize);
                }
                let title = if pro_mode {
                    format!("AysDesk Professional — {}", branding.powered_by_text)
                } else {
                    format!("{} — {}", branding.app_name, branding.powered_by_text)
                };
                let _ = w.set_title(&title);
                if let Some(ref ic) = pro_icon {
                    let _ = w.set_icon(ic.clone());
                }
                let _ = w.unmaximize();
                if pro_mode {
                    let _ = w.set_size(LogicalSize::new(1040.0, 680.0));
                } else {
                    let _ = w.set_size(LogicalSize::new(780.0, 520.0));
                }
                let _ = w.center();
                if start_bg {
                    let _ = w.hide();
                }
            }

            // Sistem tepsisi (sağ alt bildirim alanı / arka plan servisi — Standart ve Pro ayrı)
            let show_label = if pro_mode {
                "AysDesk Professional'ı Göster"
            } else {
                "AysDesk'i Göster"
            };
            let tray_id = if pro_mode { "aysdesk-pro-tray" } else { "aysdesk-tray" };
            let tray_tooltip = if pro_mode {
                format!("AysDesk Professional — {}", branding.powered_by_text)
            } else {
                format!("{} — {}", branding.app_name, branding.powered_by_text)
            };
            let show_item = MenuItem::with_id(app, "show", show_label, true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id(tray_id)
                .tooltip(tray_tooltip)
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => {
                        QUITTING.store(true, Ordering::SeqCst);
                        win_input::reset_input_state();
                        for (label, w) in app.webview_windows() {
                            if label != "main" {
                                let _ = w.destroy();
                            }
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                });
            if let Some(ic) = pro_icon {
                tray_builder = tray_builder.icon(ic);
            } else if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;
            #[cfg(windows)]
            start_show_window_listener(app.handle().clone());
            #[cfg(windows)]
            register_uri_protocol();
            updater::cleanup_old_update_binary();
            Ok(())
        })
        .on_window_event(|win, event| {
            if win.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    if !QUITTING.load(Ordering::SeqCst) {
                        // Pencere kapatıldığında sistem tepsisine gizlenip arka planda çalışmaya devam et
                        api.prevent_close();
                        let _ = win.hide();
                        return;
                    }
                    win_input::reset_input_state();
                    let app = win.app_handle();
                    for (label, w) in app.webview_windows() {
                        if label != "main" {
                            let _ = w.destroy();
                        }
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_branding,
            get_device_id,
            get_app_version,
            set_viewer_shortcut_capture,
            get_hostname,
            get_windows_username,
            get_startup_enroll_code,
            get_startup_connect_uri,
            is_pro_mode,
            save_server_settings,
            get_screens,
            set_active_screen,
            focus_window,
            focus_session_window,
            set_fullscreen,
            take_popout_payload,
            open_viewer_popout,
            close_current_window,
            get_service_status,
            install_system_service,
            is_window_hidden,
            sync_clipboard_seq,
            poll_clipboard,
            set_clipboard_text,
            set_clipboard_files,
            read_local_file_base64,
            save_clipboard_file,
            wake_display,
            set_privacy_screen,
            start_remote_cursor,
            stop_remote_cursor,
            open_host_toolbar,
            update_host_toolbar,
            close_host_toolbar,
            toolbar_move,
            toolbar_resize,
            toolbar_action,
            save_received_file,
            check_update,
            install_update,
            capture_frame,
            inject_input,
        ])
        .run(tauri::generate_context!())
        .expect("AysDesk başlatılamadı");
}

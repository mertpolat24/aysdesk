use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DisplayBounds {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenInfo {
    pub id: String,
    pub name: String,
    pub index: usize,
    pub bounds: DisplayBounds,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardPollResult {
    pub changed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    pub files: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum RemoteControlEvent {
    MouseMove { x: f64, y: f64 },
    MouseDown { button: String, x: f64, y: f64 },
    MouseUp { button: String, x: f64, y: f64 },
    MouseWheel {
        #[serde(rename = "deltaX")]
        _delta_x: f64,
        #[serde(rename = "deltaY")]
        delta_y: f64,
        x: Option<f64>,
        y: Option<f64>,
    },
    KeyDown {
        key: String,
        #[serde(default)]
        ctrl: bool,
        #[serde(default)]
        alt: bool,
        #[serde(default)]
        meta: bool,
    },
    KeyUp {
        key: String,
    },
    ReleaseModifiers,
    Shortcut { name: String },
    ClipboardSync { text: String },
    #[serde(other)]
    Other,
}

#[cfg(windows)]
mod win {
    use super::*;
    use std::mem::size_of;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::{BOOL, LPARAM, POINT, RECT};
    use windows_sys::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber,
        IsClipboardFormatAvailable, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT,
    };
    use windows_sys::Win32::UI::Shell::{DragQueryFileW, DROPFILES, HDROP};
    use windows_sys::Win32::System::Power::{
        SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED,
    };
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        keybd_event, mouse_event, GetAsyncKeyState, SendInput, VkKeyScanW, INPUT, INPUT_0,
        INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP,
        KEYEVENTF_UNICODE, MOUSEEVENTF_ABSOLUTE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
        MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN,
        MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_VIRTUALDESK, MOUSEEVENTF_WHEEL, MOUSEINPUT,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, FindWindowW, GetAncestor, GetCursorPos,
        GetForegroundWindow, GetMessageW, GetSystemMetrics, SendMessageW, SetCursorPos,
        SetWindowDisplayAffinity, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx,
        WindowFromPoint, GA_ROOT, HHOOK, KBDLLHOOKSTRUCT, MSG, SM_CXSCREEN, SM_CXVIRTUALSCREEN,
        SM_CYSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
        WDA_EXCLUDEFROMCAPTURE, WH_KEYBOARD_LL, WM_KEYDOWN, WM_NCHITTEST, WM_SYSKEYDOWN,
    };
    use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter, Manager};

    const CF_UNICODETEXT: u32 = 13;
    const CF_HDROP: u32 = 15;
    const HTMINBUTTON: isize = 8;
    const HTMAXBUTTON: isize = 9;
    static LAST_CLIPBOARD_SEQ: AtomicU32 = AtomicU32::new(0);
    static MAIN_APP_HWND: AtomicIsize = AtomicIsize::new(0);
    static HOST_TOOLBAR_HWND: AtomicIsize = AtomicIsize::new(0);
    static HOST_OWNS_CURSOR: AtomicBool = AtomicBool::new(false);
    static MONITOR_ACTIVE: AtomicBool = AtomicBool::new(false);
    static LAST_HOVER_BLOCKED: AtomicBool = AtomicBool::new(false);

    pub fn is_host_owning_cursor() -> bool {
        HOST_OWNS_CURSOR.load(Ordering::Relaxed)
    }

    pub fn check_blocked_hover(app: &AppHandle, norm_x: f64, norm_y: f64, bounds: &DisplayBounds) {
        let (px, py) = to_physical(norm_x, norm_y, bounds);
        let blocked = is_blocked_aysdesk_point(px, py);
        if LAST_HOVER_BLOCKED.swap(blocked, Ordering::Relaxed) != blocked {
            let _ = app.emit("ays:cursor-blocked", blocked);
        }
    }

    pub fn claim_remote_cursor(app: &AppHandle) {
        if HOST_OWNS_CURSOR.swap(false, Ordering::Relaxed) {
            if let Some(cur) = app.get_webview_window("remote-cursor") {
                let _ = cur.eval("window.__setVisible && window.__setVisible(true);");
            }
            let _ = app.emit("ays:cursor-owner", "remote");
        }
    }

    pub fn start_host_cursor_monitor(app: AppHandle) {
        HOST_OWNS_CURSOR.store(false, Ordering::Relaxed);
        if let Ok(mut st) = CURSOR_STATE.lock() {
            let mut pt = POINT { x: 0, y: 0 };
            if unsafe { GetCursorPos(&mut pt) } != 0 {
                st.last_injected = Some((pt.x, pt.y));
            }
        }
        if MONITOR_ACTIVE.swap(true, Ordering::SeqCst) {
            return;
        }
        std::thread::spawn(move || {
            let mut prev = POINT { x: 0, y: 0 };
            unsafe {
                GetCursorPos(&mut prev);
            }
            while MONITOR_ACTIVE.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(40));
                let mut curr = POINT { x: 0, y: 0 };
                if unsafe { GetCursorPos(&mut curr) } == 0 {
                    continue;
                }
                let moved_from_prev = (curr.x - prev.x).abs() > 6 || (curr.y - prev.y).abs() > 6;
                prev = curr;
                if !moved_from_prev {
                    continue;
                }
                let last_inj = CURSOR_STATE.lock().ok().and_then(|s| s.last_injected);
                let is_local_move = match last_inj {
                    Some((ix, iy)) => (curr.x - ix).abs() > 14 || (curr.y - iy).abs() > 14,
                    None => true,
                };
                if is_local_move && !HOST_OWNS_CURSOR.swap(true, Ordering::Relaxed) {
                    if let Some(cur) = app.get_webview_window("remote-cursor") {
                        let _ = cur.eval("window.__setVisible && window.__setVisible(false);");
                    }
                    let _ = app.emit("ays:cursor-owner", "host");
                }
            }
        });
    }

    pub fn stop_host_cursor_monitor() {
        MONITOR_ACTIVE.store(false, Ordering::SeqCst);
        HOST_OWNS_CURSOR.store(false, Ordering::Relaxed);
        LAST_HOVER_BLOCKED.store(false, Ordering::Relaxed);
    }

    pub fn set_main_app_hwnd(hwnd: isize) {
        MAIN_APP_HWND.store(hwnd, Ordering::Relaxed);
    }

    pub fn set_host_toolbar_hwnd(hwnd: isize) {
        HOST_TOOLBAR_HWND.store(hwnd, Ordering::Relaxed);
    }

    fn is_blocked_aysdesk_point(px: i32, py: i32) -> bool {
        let main_hwnd = MAIN_APP_HWND.load(Ordering::Relaxed);
        let toolbar_hwnd = HOST_TOOLBAR_HWND.load(Ordering::Relaxed);
        if main_hwnd == 0 && toolbar_hwnd == 0 {
            return false;
        }
        unsafe {
            let hit = WindowFromPoint(POINT { x: px, y: py });
            if hit.is_null() {
                return false;
            }
            let root = GetAncestor(hit, GA_ROOT) as isize;
            if toolbar_hwnd != 0 && root == toolbar_hwnd {
                return true;
            }
            if main_hwnd != 0 && root == main_hwnd {
                let lparam = ((py as i16 as u16 as isize) << 16) | (px as i16 as u16 as isize);
                let ht = SendMessageW(root as *mut _, WM_NCHITTEST, 0, lparam);
                // Host AysDesk penceresinde yalnızca Windows'un Küçült (arka plana at) ve Büyüt (tam ekran yap) tuşlarına izin ver
                return ht != HTMINBUTTON && ht != HTMAXBUTTON;
            }
        }
        false
    }

    fn is_main_app_foreground() -> bool {
        let main_hwnd = MAIN_APP_HWND.load(Ordering::Relaxed);
        if main_hwnd == 0 {
            return false;
        }
        unsafe { GetForegroundWindow() as isize == main_hwnd }
    }
    const VK_SHIFT: u8 = 0x10;
    const VK_CONTROL: u8 = 0x11;
    const VK_MENU: u8 = 0x12;
    const VK_LSHIFT: u8 = 0xa0;
    const VK_RSHIFT: u8 = 0xa1;
    const VK_LCONTROL: u8 = 0xa2;
    const VK_RCONTROL: u8 = 0xa3;
    const VK_LMENU: u8 = 0xa4;
    const VK_RMENU: u8 = 0xa5;
    const VK_LWIN: u8 = 0x5b;
    const VK_RWIN: u8 = 0x5c;
    const VK_TAB: u8 = 0x09;
    const VK_ESCAPE: u8 = 0x1b;

    struct CursorRestoreState {
        dragging: bool,
        context_menu_open: bool,
        saved: Option<(i32, i32)>,
        last_injected: Option<(i32, i32)>,
        restore_at: Option<Instant>,
    }

    static CURSOR_STATE: Mutex<CursorRestoreState> = Mutex::new(CursorRestoreState {
        dragging: false,
        context_menu_open: false,
        saved: None,
        last_injected: None,
        restore_at: None,
    });

    fn is_popup_menu_open() -> bool {
        // Standart Windows sağ tık menü pencere sınıfı: "#32768"
        const MENU_CLASS: [u16; 7] = [
            b'#' as u16,
            b'3' as u16,
            b'2' as u16,
            b'7' as u16,
            b'6' as u16,
            b'8' as u16,
            0,
        ];
        unsafe { !FindWindowW(MENU_CLASS.as_ptr(), null()).is_null() }
    }

    unsafe extern "system" fn monitor_enum_proc(
        _hmon: HMONITOR,
        _hdc: HDC,
        lprect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        if lprect.is_null() || lparam == 0 {
            return 1;
        }
        let list = &mut *(lparam as *mut Vec<DisplayBounds>);
        let r = *lprect;
        list.push(DisplayBounds {
            x: r.left,
            y: r.top,
            width: (r.right - r.left).max(1),
            height: (r.bottom - r.top).max(1),
        });
        1
    }

    pub fn enumerate_screens() -> Vec<ScreenInfo> {
        let mut raw: Vec<DisplayBounds> = Vec::new();
        unsafe {
            EnumDisplayMonitors(
                null_mut(),
                null(),
                Some(monitor_enum_proc),
                (&mut raw as *mut Vec<DisplayBounds>) as LPARAM,
            );
        }
        if raw.is_empty() {
            let w = unsafe { GetSystemMetrics(SM_CXSCREEN) }.max(1);
            let h = unsafe { GetSystemMetrics(SM_CYSCREEN) }.max(1);
            raw.push(DisplayBounds { x: 0, y: 0, width: w, height: h });
        }
        // Primary monitor (0,0) her zaman 0. index olsun
        raw.sort_by_key(|b| if b.x == 0 && b.y == 0 { (0, 0, 0) } else { (1, b.x, b.y) });
        raw.into_iter()
            .enumerate()
            .map(|(i, b)| ScreenInfo {
                id: format!("screen:{}", i),
                name: format!("Monitör {} ({}x{})", i + 1, b.width, b.height),
                index: i,
                bounds: b,
            })
            .collect()
    }

    pub fn exclude_hwnd_from_capture(hwnd: isize) -> bool {
        unsafe { SetWindowDisplayAffinity(hwnd as *mut _, WDA_EXCLUDEFROMCAPTURE) != 0 }
    }

    pub fn wake_display() {
        unsafe {
            SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED);
            SendMessageW(0xffff as *mut _, 0x0112, 0xf170, -1);
            mouse_event(MOUSEEVENTF_MOVE, 1, 0, 0, 0);
            mouse_event(MOUSEEVENTF_MOVE, -1, 0, 0, 0);
        }
    }

    pub fn write_clipboard_text(text: &str) {
        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = wide.len() * 2;
        unsafe {
            if OpenClipboard(null_mut()) == 0 {
                return;
            }
            EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes);
            if !hmem.is_null() {
                let ptr = GlobalLock(hmem) as *mut u16;
                if !ptr.is_null() {
                    std::ptr::copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
                    GlobalUnlock(hmem);
                    SetClipboardData(CF_UNICODETEXT, hmem);
                }
            }
            CloseClipboard();
            LAST_CLIPBOARD_SEQ.store(GetClipboardSequenceNumber(), Ordering::Relaxed);
        }
    }

    pub fn write_clipboard_files(paths: &[String]) {
        if paths.is_empty() {
            return;
        }
        let mut wide_list: Vec<u16> = Vec::new();
        for p in paths {
            wide_list.extend(p.encode_utf16());
            wide_list.push(0);
        }
        wide_list.push(0); // double-null terminator

        let header_size = size_of::<DROPFILES>();
        let total_bytes = header_size + wide_list.len() * 2;
        unsafe {
            if OpenClipboard(null_mut()) == 0 {
                return;
            }
            EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, total_bytes);
            if !hmem.is_null() {
                let ptr = GlobalLock(hmem) as *mut u8;
                if !ptr.is_null() {
                    let df = DROPFILES {
                        pFiles: header_size as u32,
                        pt: POINT { x: 0, y: 0 },
                        fNC: 0,
                        fWide: 1,
                    };
                    std::ptr::write_unaligned(ptr as *mut DROPFILES, df);
                    std::ptr::copy_nonoverlapping(
                        wide_list.as_ptr() as *const u8,
                        ptr.add(header_size),
                        wide_list.len() * 2,
                    );
                    GlobalUnlock(hmem);
                    SetClipboardData(CF_HDROP, hmem);
                }
            }
            CloseClipboard();
            LAST_CLIPBOARD_SEQ.store(GetClipboardSequenceNumber(), Ordering::Relaxed);
        }
    }

    pub fn sync_clipboard_sequence() {
        let seq = unsafe { GetClipboardSequenceNumber() };
        LAST_CLIPBOARD_SEQ.store(seq, Ordering::Relaxed);
    }

    pub fn poll_clipboard(force: bool) -> ClipboardPollResult {
        let seq = unsafe { GetClipboardSequenceNumber() };
        let prev = LAST_CLIPBOARD_SEQ.load(Ordering::Relaxed);
        if !force && seq == prev {
            return ClipboardPollResult {
                changed: false,
                text: None,
                files: Vec::new(),
            };
        }
        LAST_CLIPBOARD_SEQ.store(seq, Ordering::Relaxed);

        unsafe {
            if OpenClipboard(null_mut()) == 0 {
                return ClipboardPollResult {
                    changed: false,
                    text: None,
                    files: Vec::new(),
                };
            }

            let mut files: Vec<String> = Vec::new();
            let mut text: Option<String> = None;

            if IsClipboardFormatAvailable(CF_HDROP) != 0 {
                let h = GetClipboardData(CF_HDROP);
                if !h.is_null() {
                    let hdrop = h as HDROP;
                    let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, null_mut(), 0);
                    let mut total_size: u64 = 0;
                    for i in 0..count.min(12) {
                        let len = DragQueryFileW(hdrop, i, null_mut(), 0);
                        if len > 0 && len < 4096 {
                            let mut buf = vec![0u16; (len + 1) as usize];
                            DragQueryFileW(hdrop, i, buf.as_mut_ptr(), len + 1);
                            let path_str = String::from_utf16_lossy(&buf[..len as usize]);
                            if let Ok(meta) = std::fs::metadata(&path_str) {
                                if meta.is_file() && total_size + meta.len() <= 25 * 1024 * 1024 {
                                    total_size += meta.len();
                                    files.push(path_str);
                                }
                            }
                        }
                    }
                }
            } else if IsClipboardFormatAvailable(CF_UNICODETEXT) != 0 {
                let h = GetClipboardData(CF_UNICODETEXT);
                if !h.is_null() {
                    let ptr = GlobalLock(h as _) as *const u16;
                    if !ptr.is_null() {
                        let mut len = 0usize;
                        while len < 262_144 && *ptr.add(len) != 0 {
                            len += 1;
                        }
                        let slice = std::slice::from_raw_parts(ptr, len);
                        text = Some(String::from_utf16_lossy(slice));
                        GlobalUnlock(h as _);
                    }
                }
            }

            CloseClipboard();
            ClipboardPollResult {
                changed: !files.is_empty() || text.is_some(),
                text,
                files,
            }
        }
    }

    fn is_extended(vk: u8) -> bool {
        matches!(
            vk,
            0x21..=0x28 | 0x2e | VK_LWIN | VK_RWIN | VK_RMENU | VK_RCONTROL
        )
    }

    pub fn release_all_modifiers() {
        let mods = [
            VK_SHIFT, VK_LSHIFT, VK_RSHIFT, VK_CONTROL, VK_LCONTROL, VK_RCONTROL,
            VK_MENU, VK_LMENU, VK_RMENU, VK_LWIN, VK_RWIN,
        ];
        unsafe {
            for vk in mods {
                let ext = if is_extended(vk) { KEYEVENTF_EXTENDEDKEY } else { 0 };
                keybd_event(vk, 0, ext | KEYEVENTF_KEYUP, 0);
            }
        }
    }

    pub fn reset_input_state() {
        release_all_modifiers();
        if let Ok(mut st) = CURSOR_STATE.lock() {
            st.dragging = false;
            st.context_menu_open = false;
            st.restore_at = None;
            st.last_injected = None;
            if let Some((x, y)) = st.saved.take() {
                unsafe {
                    SetCursorPos(x, y);
                }
            }
        }
    }

    fn send_unicode_char(ch: char, is_down: bool) -> bool {
        let mut buf = [0u16; 2];
        let units = ch.encode_utf16(&mut buf);
        let flags = KEYEVENTF_UNICODE | if is_down { 0 } else { KEYEVENTF_KEYUP };
        for &u in units.iter() {
            let input = INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: 0,
                        wScan: u,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            };
            let sent = unsafe { SendInput(1, &input, size_of::<INPUT>() as i32) };
            if sent == 0 {
                return false;
            }
        }
        true
    }

    fn send_vk_char(ch: char, is_down: bool) {
        let mut buf = [0u16; 2];
        let units = ch.encode_utf16(&mut buf);
        if units.is_empty() {
            return;
        }
        let res = unsafe { VkKeyScanW(units[0]) };
        if res == -1 {
            return;
        }
        let vk = (res & 0xff) as u8;
        let shift_state = ((res >> 8) & 0xff) as u8;
        let need_shift = (shift_state & 1) != 0;
        let need_ctrl = (shift_state & 2) != 0;
        let need_alt = (shift_state & 4) != 0;
        unsafe {
            if is_down {
                if need_ctrl { keybd_event(VK_CONTROL, 0, 0, 0); }
                if need_alt { keybd_event(VK_MENU, 0, 0, 0); }
                if need_shift { keybd_event(VK_SHIFT, 0, 0, 0); }
                keybd_event(vk, 0, 0, 0);
            } else {
                keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
                if need_shift { keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, 0); }
                if need_alt { keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0); }
                if need_ctrl { keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0); }
            }
        }
    }

    fn special_vk(key: &str) -> Option<u8> {
        match key {
            "Backspace" => Some(0x08),
            "Tab" => Some(0x09),
            "Enter" => Some(0x0d),
            "Shift" => Some(VK_SHIFT),
            "Control" => Some(VK_CONTROL),
            "Alt" => Some(VK_MENU),
            "AltGraph" => Some(VK_RMENU),
            "Escape" => Some(VK_ESCAPE),
            " " => Some(0x20),
            "PageUp" => Some(0x21),
            "PageDown" => Some(0x22),
            "End" => Some(0x23),
            "Home" => Some(0x24),
            "ArrowLeft" => Some(0x25),
            "ArrowUp" => Some(0x26),
            "ArrowRight" => Some(0x27),
            "ArrowDown" => Some(0x28),
            "Delete" => Some(0x2e),
            "Meta" => Some(VK_LWIN),
            s if s.starts_with('F') => s[1..].parse::<u8>().ok().filter(|&n| (1..=12).contains(&n)).map(|n| 0x6f + n),
            _ => None,
        }
    }

    fn send_shortcut(name: &str) {
        release_all_modifiers();
        unsafe {
            match name {
                "win" => {
                    keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY, 0);
                    keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0);
                }
                "win-d" => {
                    keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY, 0);
                    keybd_event(0x44, 0, 0, 0);
                    keybd_event(0x44, 0, KEYEVENTF_KEYUP, 0);
                    keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0);
                }
                "alt-tab" => {
                    keybd_event(VK_MENU, 0, 0, 0);
                    keybd_event(VK_TAB, 0, 0, 0);
                    keybd_event(VK_TAB, 0, KEYEVENTF_KEYUP, 0);
                    keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
                }
                "task-manager" => {
                    keybd_event(VK_CONTROL, 0, 0, 0);
                    keybd_event(VK_SHIFT, 0, 0, 0);
                    keybd_event(VK_ESCAPE, 0, 0, 0);
                    keybd_event(VK_ESCAPE, 0, KEYEVENTF_KEYUP, 0);
                    keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, 0);
                    keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0);
                }
                _ => {}
            }
        }
    }

    fn to_physical(norm_x: f64, norm_y: f64, bounds: &DisplayBounds) -> (i32, i32) {
        let cx = norm_x.clamp(0.0, 1.0);
        let cy = norm_y.clamp(0.0, 1.0);
        let px = bounds.x + (cx * (bounds.width - 1).max(1) as f64).round() as i32;
        let py = bounds.y + (cy * (bounds.height - 1).max(1) as f64).round() as i32;
        (px, py)
    }

    fn send_mouse_input(flags: u32, dx: i32, dy: i32, mouse_data: u32) {
        let input = INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx,
                    dy,
                    mouseData: mouse_data,
                    dwFlags: flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        unsafe {
            SendInput(1, &input, size_of::<INPUT>() as i32);
        }
    }

    fn move_absolute_physical(px: i32, py: i32) {
        if let Ok(mut st) = CURSOR_STATE.lock() {
            st.last_injected = Some((px, py));
        }
        unsafe {
            SetCursorPos(px, py);
            let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN).max(GetSystemMetrics(SM_CXSCREEN)).max(1);
            let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN).max(GetSystemMetrics(SM_CYSCREEN)).max(1);
            let abs_x = (((px - vx) as i64 * 65535) / (vw - 1).max(1) as i64).clamp(0, 65535) as i32;
            let abs_y = (((py - vy) as i64 * 65535) / (vh - 1).max(1) as i64).clamp(0, 65535) as i32;
            send_mouse_input(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, abs_x, abs_y, 0);
        }
    }

    // Viewer odaktayken Alt+Tab ve Win tuşlarını Windows'tan önce yakalayıp karşı bilgisayara iletir
    static HOOK_ACTIVE: AtomicBool = AtomicBool::new(false);
    static VIEWER_HWND: AtomicIsize = AtomicIsize::new(0);
    static HOOK_STARTED: AtomicBool = AtomicBool::new(false);
    static HOOK_APP: OnceLock<AppHandle> = OnceLock::new();

    unsafe extern "system" fn ll_keyboard_proc(code: i32, wparam: usize, lparam: isize) -> isize {
        if code >= 0 && HOOK_ACTIVE.load(Ordering::Relaxed) {
            let target_hwnd = VIEWER_HWND.load(Ordering::Relaxed);
            let fg = GetForegroundWindow() as isize;
            if target_hwnd != 0 && fg == target_hwnd && (wparam as u32 == WM_KEYDOWN || wparam as u32 == WM_SYSKEYDOWN) {
                let kb = &*(lparam as *const KBDLLHOOKSTRUCT);
                let vk = kb.vkCode as u8;
                let alt_down = (GetAsyncKeyState(VK_MENU as i32) as u16 & 0x8000) != 0 || (kb.flags & 0x20) != 0;
                if alt_down && vk == VK_TAB {
                    if let Some(app) = HOOK_APP.get() {
                        let _ = app.emit("ays:viewer-shortcut", "alt-tab");
                    }
                    return 1;
                }
                if vk == VK_LWIN || vk == VK_RWIN {
                    if let Some(app) = HOOK_APP.get() {
                        let _ = app.emit("ays:viewer-shortcut", "win");
                    }
                    return 1;
                }
            }
        }
        CallNextHookEx(null_mut(), code, wparam, lparam)
    }

    pub fn set_viewer_keyboard_hook(app: &AppHandle, main_hwnd: isize, enabled: bool) {
        let _ = HOOK_APP.set(app.clone());
        VIEWER_HWND.store(main_hwnd, Ordering::Relaxed);
        HOOK_ACTIVE.store(enabled, Ordering::Relaxed);
        if enabled && !HOOK_STARTED.swap(true, Ordering::SeqCst) {
            std::thread::spawn(|| unsafe {
                let hmod = GetModuleHandleW(null());
                let hook: HHOOK = SetWindowsHookExW(WH_KEYBOARD_LL, Some(ll_keyboard_proc), hmod, 0);
                if hook.is_null() {
                    HOOK_STARTED.store(false, Ordering::SeqCst);
                    return;
                }
                let mut msg: MSG = std::mem::zeroed();
                while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                UnhookWindowsHookEx(hook);
            });
        }
    }

    pub fn get_host_display_cursor() -> Option<(i32, i32)> {
        // Uzak tıklama/sürükleme anında yakalanan görüntüde yerel imleci ışınlanmış göstermek yerine
        // yerel kullanıcının gerçek kayıtlı konumunu döndür
        if let Ok(st) = CURSOR_STATE.lock() {
            if let Some((sx, sy)) = st.saved {
                return Some((sx, sy));
            }
        }
        let mut pt = POINT { x: 0, y: 0 };
        if unsafe { GetCursorPos(&mut pt) } != 0 {
            Some((pt.x, pt.y))
        } else {
            None
        }
    }

    fn restore_cursor_immediately() {
        if let Ok(mut st) = CURSOR_STATE.lock() {
            st.restore_at = None;
            st.last_injected = None;
            if let Some((rx, ry)) = st.saved.take() {
                unsafe {
                    SetCursorPos(rx, ry);
                }
            }
        }
    }

    fn capture_local_cursor_if_idle() {
        if let Ok(mut st) = CURSOR_STATE.lock() {
            st.restore_at = None;
            if st.saved.is_none() {
                let mut pt = POINT { x: 0, y: 0 };
                if unsafe { GetCursorPos(&mut pt) } != 0 {
                    st.saved = Some((pt.x, pt.y));
                }
            }
        }
    }

    fn schedule_restore_cursor() {
        let target_time = Instant::now() + Duration::from_millis(35);
        if let Ok(mut st) = CURSOR_STATE.lock() {
            st.restore_at = Some(target_time);
        }
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(38));
            if let Ok(mut st) = CURSOR_STATE.lock() {
                if st.dragging {
                    return;
                }
                if let Some(at) = st.restore_at {
                    if Instant::now() < at {
                        return;
                    }
                } else {
                    return;
                }
                st.restore_at = None;
                let expected = st.last_injected.take();
                if let Some((rx, ry)) = st.saved.take() {
                    let mut curr = POINT { x: 0, y: 0 };
                    if let Some((ex, ey)) = expected {
                        if unsafe { GetCursorPos(&mut curr) } != 0
                            && ((curr.x - ex).abs() > 8 || (curr.y - ey).abs() > 8)
                        {
                            return;
                        }
                    }
                    unsafe {
                        SetCursorPos(rx, ry);
                    }
                }
            }
        });
    }

    pub fn inject(evt: &RemoteControlEvent, bounds: &DisplayBounds) {
        match evt {
            RemoteControlEvent::ReleaseModifiers => release_all_modifiers(),
            RemoteControlEvent::Shortcut { name } => send_shortcut(name),
            RemoteControlEvent::ClipboardSync { text } => write_clipboard_text(text),
            RemoteControlEvent::MouseMove { x, y } => {
                // Kontrol host kullanıcısındayken bağlanan imleci hareket ettiremez (birebir AnyDesk)
                if HOST_OWNS_CURSOR.load(Ordering::Relaxed) {
                    return;
                }
                let (px, py) = to_physical(*x, *y, bounds);
                let dragging = CURSOR_STATE
                    .lock()
                    .map(|mut s| {
                        s.last_injected = Some((px, py));
                        s.dragging
                    })
                    .unwrap_or(false);
                if dragging {
                    move_absolute_physical(px, py);
                } else {
                    unsafe {
                        SetCursorPos(px, py);
                    }
                }
            }
            RemoteControlEvent::MouseDown { button, x, y } => {
                let (px, py) = to_physical(*x, *y, bounds);
                if is_blocked_aysdesk_point(px, py) {
                    return;
                }
                if let Ok(mut st) = CURSOR_STATE.lock() {
                    st.dragging = true;
                    st.last_injected = Some((px, py));
                }
                move_absolute_physical(px, py);
                let flag = match button.as_str() {
                    "right" => MOUSEEVENTF_RIGHTDOWN,
                    "middle" => MOUSEEVENTF_MIDDLEDOWN,
                    _ => MOUSEEVENTF_LEFTDOWN,
                };
                send_mouse_input(flag, 0, 0, 0);
            }
            RemoteControlEvent::MouseUp { button, x, y } => {
                let (px, py) = to_physical(*x, *y, bounds);
                let was_dragging = CURSOR_STATE.lock().map(|s| s.dragging).unwrap_or(false);
                if is_blocked_aysdesk_point(px, py) && !was_dragging {
                    return;
                }
                if let Ok(mut st) = CURSOR_STATE.lock() {
                    st.dragging = false;
                    st.last_injected = Some((px, py));
                }
                move_absolute_physical(px, py);
                let flag = match button.as_str() {
                    "right" => MOUSEEVENTF_RIGHTUP,
                    "middle" => MOUSEEVENTF_MIDDLEUP,
                    _ => MOUSEEVENTF_LEFTUP,
                };
                send_mouse_input(flag, 0, 0, 0);
            }
            RemoteControlEvent::MouseWheel { delta_y, x, y, .. } => {
                if HOST_OWNS_CURSOR.load(Ordering::Relaxed) {
                    return;
                }
                let delta: u32 = (if *delta_y > 0.0 { -120i32 } else { 120i32 }) as u32;
                if let (Some(nx), Some(ny)) = (x, y) {
                    let (px, py) = to_physical(*nx, *ny, bounds);
                    if is_blocked_aysdesk_point(px, py) {
                        return;
                    }
                    if let Ok(mut st) = CURSOR_STATE.lock() {
                        st.last_injected = Some((px, py));
                    }
                    unsafe {
                        SetCursorPos(px, py);
                    }
                    send_mouse_input(MOUSEEVENTF_WHEEL, 0, 0, delta);
                } else {
                    send_mouse_input(MOUSEEVENTF_WHEEL, 0, 0, delta);
                }
            }
            RemoteControlEvent::KeyDown { key, ctrl, alt, meta } => {
                if is_main_app_foreground() {
                    return;
                }
                if let Some(vk) = special_vk(key) {
                    let ext = if is_extended(vk) { KEYEVENTF_EXTENDEDKEY } else { 0 };
                    unsafe { keybd_event(vk, 0, ext, 0) };
                } else if key.chars().count() == 1 {
                    let ch = key.chars().next().unwrap();
                    if !ctrl && !alt && !meta {
                        if !send_unicode_char(ch, true) {
                            send_vk_char(ch, true);
                        }
                    } else {
                        send_vk_char(ch, true);
                    }
                }
            }
            RemoteControlEvent::KeyUp { key } => {
                if is_main_app_foreground() {
                    return;
                }
                if let Some(vk) = special_vk(key) {
                    let ext = if is_extended(vk) { KEYEVENTF_EXTENDEDKEY } else { 0 };
                    unsafe { keybd_event(vk, 0, ext | KEYEVENTF_KEYUP, 0) };
                } else if key.chars().count() == 1 {
                    let ch = key.chars().next().unwrap();
                    if !send_unicode_char(ch, false) {
                        send_vk_char(ch, false);
                    }
                }
            }
            RemoteControlEvent::Other => {}
        }
    }
}

#[cfg(windows)]
pub use win::*;

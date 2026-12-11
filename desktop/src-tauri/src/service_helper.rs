use crate::capture;
use crate::win_input::{self, DisplayBounds, RemoteControlEvent};
use std::io;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceStatusInfo {
    pub installed: bool,
    pub running: bool,
    pub secure_desktop: bool,
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use std::sync::atomic::AtomicUsize;
    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, LocalFree, BOOL, ERROR_ALREADY_EXISTS, ERROR_PIPE_CONNECTED,
        GENERIC_ALL, GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE,
    };
    use windows_sys::Win32::Security::Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW;
    use windows_sys::Win32::Security::{
        DuplicateTokenEx, SecurityImpersonation, SetTokenInformation, TokenPrimary, TokenSessionId,
        SECURITY_ATTRIBUTES, TOKEN_ALL_ACCESS,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FlushFileBuffers, ReadFile, WriteFile, FILE_ATTRIBUTE_NORMAL,
        FILE_SHARE_NONE, OPEN_EXISTING, PIPE_ACCESS_DUPLEX,
    };
    use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows_sys::Win32::System::Pipes::{
        ConnectNamedPipe, CreateNamedPipeW, DisconnectNamedPipe, GetNamedPipeClientProcessId,
        WaitNamedPipeW, PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_WAIT,
    };
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_WRITE,
        REG_DWORD, REG_OPTION_NON_VOLATILE,
    };
    use windows_sys::Win32::System::RemoteDesktop::{
        ProcessIdToSessionId, WTSGetActiveConsoleSessionId,
    };
    use windows_sys::Win32::System::Services::{
        ChangeServiceConfigW, CloseServiceHandle, ControlService, CreateServiceW, DeleteService,
        OpenSCManagerW, OpenServiceW, QueryServiceStatusEx, RegisterServiceCtrlHandlerExW,
        SetServiceStatus, StartServiceCtrlDispatcherW, StartServiceW, SC_MANAGER_ALL_ACCESS,
        SC_MANAGER_CONNECT, SC_STATUS_PROCESS_INFO, SERVICE_ACCEPT_STOP, SERVICE_ALL_ACCESS,
        SERVICE_AUTO_START, SERVICE_CONTROL_INTERROGATE, SERVICE_CONTROL_STOP,
        SERVICE_ERROR_NORMAL, SERVICE_NO_CHANGE, SERVICE_QUERY_STATUS, SERVICE_RUNNING,
        SERVICE_START_PENDING, SERVICE_STATUS, SERVICE_STATUS_HANDLE, SERVICE_STATUS_PROCESS,
        SERVICE_STOPPED, SERVICE_STOP_PENDING, SERVICE_TABLE_ENTRYW, SERVICE_WIN32_OWN_PROCESS,
    };
    use windows_sys::Win32::System::StationsAndDesktops::{
        CloseDesktop, OpenInputDesktop, SetThreadDesktop,
    };
    use windows_sys::Win32::System::Threading::{
        CreateProcessAsUserW, GetCurrentProcess, OpenProcess, OpenProcessToken,
        QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject, CREATE_NO_WINDOW,
        PROCESS_INFORMATION, PROCESS_QUERY_LIMITED_INFORMATION, STARTUPINFOW,
    };
    use windows_sys::Win32::UI::Shell::ShellExecuteW;

    const SERVICE_NAME: &str = "AysDeskService";
    const PIPE_PATH: &str = r"\\.\pipe\AysDeskSecureAgent";
    const DESKTOP_READOBJECTS: u32 = 0x0001;
    const DESKTOP_WRITEOBJECTS: u32 = 0x0080;
    const DESKTOP_SWITCHDESKTOP: u32 = 0x0100;

    const CMD_CAPTURE: u8 = 1;
    const CMD_INJECT: u8 = 2;
    const CMD_SAS: u8 = 3;
    const CMD_PING: u8 = 4;

    static IS_SECURE_AGENT: AtomicBool = AtomicBool::new(false);
    static SERVICE_STOPPING: AtomicBool = AtomicBool::new(false);
    static STATUS_HANDLE_RAW: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

    pub fn is_secure_agent_process() -> bool {
        IS_SECURE_AGENT.load(Ordering::Relaxed)
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Açık kullanıcı masaüstü (`Default`) erişilemezse (örn. Win+L kilit ekranı veya UAC),
    /// `OpenInputDesktop` normal kullanıcıda `NULL` döner.
    pub fn is_input_desktop_accessible() -> bool {
        if is_secure_agent_process() {
            return true;
        }
        unsafe {
            let h = OpenInputDesktop(0, 0, DESKTOP_SWITCHDESKTOP);
            if h.is_null() {
                false
            } else {
                CloseDesktop(h);
                true
            }
        }
    }

    /// `--secure-agent` (SYSTEM) worker thread'ini o anki aktif giriş masaüstüne (`Default` veya `Winlogon`) bağlar.
    fn sync_thread_to_input_desktop(prev_desk: &mut isize) {
        unsafe {
            let h = OpenInputDesktop(
                0,
                0,
                DESKTOP_READOBJECTS | DESKTOP_WRITEOBJECTS | DESKTOP_SWITCHDESKTOP | GENERIC_ALL,
            );
            if !h.is_null() {
                if SetThreadDesktop(h) != 0 {
                    if *prev_desk != 0 && *prev_desk != h as isize {
                        CloseDesktop(*prev_desk as *mut _);
                    }
                    *prev_desk = h as isize;
                } else {
                    CloseDesktop(h);
                }
            }
        }
    }

    /// `sas.dll!SendSAS(FALSE)` ile Ctrl+Alt+Del (SAS) sinyali üretir.
    fn invoke_send_sas_direct() -> bool {
        unsafe {
            let dll = to_wide("sas.dll");
            let hmod = LoadLibraryW(dll.as_ptr());
            if hmod.is_null() {
                return false;
            }
            let sym = b"SendSAS\0";
            let proc = GetProcAddress(hmod, sym.as_ptr());
            if let Some(p) = proc {
                let func: extern "system" fn(BOOL) = std::mem::transmute(p);
                func(0);
                return true;
            }
            false
        }
    }

    fn read_exact_handle(h: HANDLE, buf: &mut [u8]) -> io::Result<()> {
        let mut offset = 0usize;
        while offset < buf.len() {
            let mut read: u32 = 0;
            let ok = unsafe {
                ReadFile(
                    h,
                    buf[offset..].as_mut_ptr(),
                    (buf.len() - offset) as u32,
                    &mut read,
                    null_mut(),
                )
            };
            if ok == 0 || read == 0 {
                return Err(io::Error::new(io::ErrorKind::BrokenPipe, "pipe read eof"));
            }
            offset += read as usize;
        }
        Ok(())
    }

    fn write_all_handle(h: HANDLE, buf: &[u8]) -> io::Result<()> {
        let mut offset = 0usize;
        while offset < buf.len() {
            let mut written: u32 = 0;
            let ok = unsafe {
                WriteFile(
                    h,
                    buf[offset..].as_ptr(),
                    (buf.len() - offset) as u32,
                    &mut written,
                    null_mut(),
                )
            };
            if ok == 0 || written == 0 {
                return Err(io::Error::new(io::ErrorKind::BrokenPipe, "pipe write error"));
            }
            offset += written as usize;
        }
        Ok(())
    }

    fn connect_pipe_client() -> Option<HANDLE> {
        let path_w = to_wide(PIPE_PATH);
        unsafe {
            let mut h = CreateFileW(
                path_w.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_NONE,
                null_mut(),
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                null_mut(),
            );
            if h == INVALID_HANDLE_VALUE {
                if WaitNamedPipeW(path_w.as_ptr(), 120) != 0 {
                    h = CreateFileW(
                        path_w.as_ptr(),
                        GENERIC_READ | GENERIC_WRITE,
                        FILE_SHARE_NONE,
                        null_mut(),
                        OPEN_EXISTING,
                        FILE_ATTRIBUTE_NORMAL,
                        null_mut(),
                    );
                }
            }
            if h == INVALID_HANDLE_VALUE || h.is_null() {
                None
            } else {
                Some(h)
            }
        }
    }

    pub fn pipe_capture_monitor_jpeg(
        bounds: &DisplayBounds,
        quality: u8,
        max_width: i32,
        force_keyframe: bool,
    ) -> Option<Vec<u8>> {
        let h = connect_pipe_client()?;
        let mut req = Vec::with_capacity(23);
        req.push(CMD_CAPTURE);
        req.extend_from_slice(&bounds.x.to_le_bytes());
        req.extend_from_slice(&bounds.y.to_le_bytes());
        req.extend_from_slice(&bounds.width.to_le_bytes());
        req.extend_from_slice(&bounds.height.to_le_bytes());
        req.push(quality);
        req.extend_from_slice(&max_width.to_le_bytes());
        req.push(if force_keyframe { 1 } else { 0 });

        let res = (|| -> Option<Vec<u8>> {
            write_all_handle(h, &req).ok()?;
            let mut status = [0u8; 1];
            read_exact_handle(h, &mut status).ok()?;
            if status[0] != 1 {
                return None;
            }
            let mut len_buf = [0u8; 4];
            read_exact_handle(h, &mut len_buf).ok()?;
            let len = u32::from_le_bytes(len_buf) as usize;
            if len == 0 || len > 16 * 1024 * 1024 {
                return None;
            }
            let mut data = vec![0u8; len];
            read_exact_handle(h, &mut data).ok()?;
            Some(data)
        })();
        unsafe { CloseHandle(h) };
        res
    }

    pub fn pipe_inject_input_json(json_bytes: &[u8], bounds: &DisplayBounds) -> bool {
        let Some(h) = connect_pipe_client() else {
            return false;
        };
        let mut req = Vec::with_capacity(21 + json_bytes.len());
        req.push(CMD_INJECT);
        req.extend_from_slice(&bounds.x.to_le_bytes());
        req.extend_from_slice(&bounds.y.to_le_bytes());
        req.extend_from_slice(&bounds.width.to_le_bytes());
        req.extend_from_slice(&bounds.height.to_le_bytes());
        req.extend_from_slice(&(json_bytes.len() as u32).to_le_bytes());
        req.extend_from_slice(&json_bytes);

        let mut ok_flag = false;
        if write_all_handle(h, &req).is_ok() {
            let mut ack = [0u8; 1];
            if read_exact_handle(h, &mut ack).is_ok() {
                ok_flag = ack[0] == 1;
            }
        }
        unsafe { CloseHandle(h) };
        ok_flag
    }

    pub fn trigger_ctrl_alt_del() -> bool {
        if is_secure_agent_process() {
            return invoke_send_sas_direct();
        }
        if let Some(h) = connect_pipe_client() {
            let ok = write_all_handle(h, &[CMD_SAS]).is_ok() && {
                let mut ack = [0u8; 1];
                read_exact_handle(h, &mut ack).is_ok() && ack[0] == 1
            };
            unsafe { CloseHandle(h) };
            if ok {
                return true;
            }
        }
        invoke_send_sas_direct()
    }

    fn handle_pipe_connection(h: HANDLE, prev_desk: &mut isize) {
        loop {
            let mut cmd = [0u8; 1];
            if read_exact_handle(h, &mut cmd).is_err() {
                break;
            }
            match cmd[0] {
                CMD_PING => {
                    let _ = write_all_handle(h, &[1]);
                }
                CMD_CAPTURE => {
                    let mut hdr = [0u8; 22];
                    if read_exact_handle(h, &mut hdr).is_err() {
                        break;
                    }
                    let bounds = DisplayBounds {
                        x: i32::from_le_bytes(hdr[0..4].try_into().unwrap()),
                        y: i32::from_le_bytes(hdr[4..8].try_into().unwrap()),
                        width: i32::from_le_bytes(hdr[8..12].try_into().unwrap()),
                        height: i32::from_le_bytes(hdr[12..16].try_into().unwrap()),
                    };
                    let quality = hdr[16];
                    let max_width = i32::from_le_bytes(hdr[17..21].try_into().unwrap());
                    let force = hdr[21] != 0;

                    sync_thread_to_input_desktop(prev_desk);
                    if let Some(jpeg) = capture::capture_monitor_jpeg(&bounds, quality, max_width, force) {
                        let mut resp = Vec::with_capacity(5 + jpeg.len());
                        resp.push(1);
                        resp.extend_from_slice(&(jpeg.len() as u32).to_le_bytes());
                        resp.extend_from_slice(&jpeg);
                        if write_all_handle(h, &resp).is_err() {
                            break;
                        }
                    } else if write_all_handle(h, &[0]).is_err() {
                        break;
                    }
                }
                CMD_INJECT => {
                    let mut hdr = [0u8; 20];
                    if read_exact_handle(h, &mut hdr).is_err() {
                        break;
                    }
                    let bounds = DisplayBounds {
                        x: i32::from_le_bytes(hdr[0..4].try_into().unwrap()),
                        y: i32::from_le_bytes(hdr[4..8].try_into().unwrap()),
                        width: i32::from_le_bytes(hdr[8..12].try_into().unwrap()),
                        height: i32::from_le_bytes(hdr[12..16].try_into().unwrap()),
                    };
                    let json_len = u32::from_le_bytes(hdr[16..20].try_into().unwrap()) as usize;
                    if json_len == 0 || json_len > 262_144 {
                        let _ = write_all_handle(h, &[0]);
                        break;
                    }
                    let mut payload = vec![0u8; json_len];
                    if read_exact_handle(h, &mut payload).is_err() {
                        break;
                    }
                    sync_thread_to_input_desktop(prev_desk);
                    let parsed: Result<RemoteControlEvent, _> = serde_json::from_slice(&payload);
                    if let Ok(evt) = parsed {
                        if matches!(
                            evt,
                            RemoteControlEvent::MouseDown { .. } | RemoteControlEvent::KeyDown { .. }
                        ) {
                            win_input::wake_display();
                        }
                        win_input::inject(&evt, &bounds);
                        if write_all_handle(h, &[1]).is_err() {
                            break;
                        }
                    } else if write_all_handle(h, &[0]).is_err() {
                        break;
                    }
                }
                CMD_SAS => {
                    sync_thread_to_input_desktop(prev_desk);
                    let ok = invoke_send_sas_direct();
                    if write_all_handle(h, &[if ok { 1 } else { 0 }]).is_err() {
                        break;
                    }
                }
                _ => break,
            }
        }
    }

    fn is_authorized_pipe_client(h_pipe: HANDLE) -> bool {
        unsafe {
            let mut client_pid: u32 = 0;
            if GetNamedPipeClientProcessId(h_pipe, &mut client_pid) == 0 || client_pid == 0 {
                return false;
            }
            let mut client_sid: u32 = u32::MAX;
            if ProcessIdToSessionId(client_pid, &mut client_sid) == 0 {
                return false;
            }
            let active_sid = WTSGetActiveConsoleSessionId();
            if active_sid == 0xFFFF_FFFF || client_sid != active_sid {
                return false;
            }
            let h_proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, client_pid);
            if h_proc.is_null() {
                return false;
            }
            let mut buf = vec![0u16; 1024];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(h_proc, 0, buf.as_mut_ptr(), &mut len) != 0;
            CloseHandle(h_proc);
            if !ok || len == 0 {
                return false;
            }
            let path_str = String::from_utf16_lossy(&buf[..len as usize]).to_ascii_lowercase();
            let file_name = std::path::Path::new(&path_str)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            const BLOCKED_INTERPRETERS: &[&str] = &[
                "cmd.exe",
                "powershell.exe",
                "pwsh.exe",
                "python.exe",
                "pythonw.exe",
                "wscript.exe",
                "cscript.exe",
                "mshta.exe",
                "rundll32.exe",
                "node.exe",
            ];
            if file_name.is_empty() || BLOCKED_INTERPRETERS.contains(&file_name) {
                return false;
            }
            true
        }
    }

    pub fn run_secure_agent() {
        IS_SECURE_AGENT.store(true, Ordering::SeqCst);
        let pipe_w = to_wide(PIPE_PATH);
        // Sadece SYSTEM, Built-in Administrators ve aktif etkileşimli oturum (IU) erişebilir
        let sddl_w = to_wide("D:(A;;GA;;;SY)(A;;GA;;;BA)(A;;GRGW;;;IU)");
        static ACTIVE_CLIENTS: AtomicUsize = AtomicUsize::new(0);
        const MAX_PIPE_CLIENTS: usize = 8;

        loop {
            unsafe {
                let mut psd: *mut c_void = null_mut();
                let mut sa: SECURITY_ATTRIBUTES = zeroed();
                let sa_ptr = if ConvertStringSecurityDescriptorToSecurityDescriptorW(
                    sddl_w.as_ptr(),
                    1,
                    &mut psd,
                    null_mut(),
                ) != 0
                {
                    sa.nLength = size_of::<SECURITY_ATTRIBUTES>() as u32;
                    sa.lpSecurityDescriptor = psd;
                    sa.bInheritHandle = 0;
                    &mut sa as *mut SECURITY_ATTRIBUTES
                } else {
                    null_mut()
                };

                let h_pipe = CreateNamedPipeW(
                    pipe_w.as_ptr(),
                    PIPE_ACCESS_DUPLEX,
                    PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                    MAX_PIPE_CLIENTS as u32,
                    1024 * 1024,
                    64 * 1024,
                    0,
                    sa_ptr,
                );
                if !psd.is_null() {
                    LocalFree(psd as *mut _);
                }
                if h_pipe == INVALID_HANDLE_VALUE || h_pipe.is_null() {
                    std::thread::sleep(std::time::Duration::from_millis(500));
                    continue;
                }

                let connected =
                    ConnectNamedPipe(h_pipe, null_mut()) != 0 || GetLastError() == ERROR_PIPE_CONNECTED;
                if connected {
                    if !is_authorized_pipe_client(h_pipe)
                        || ACTIVE_CLIENTS.load(Ordering::Acquire) >= MAX_PIPE_CLIENTS
                    {
                        let _ = DisconnectNamedPipe(h_pipe);
                        CloseHandle(h_pipe);
                        continue;
                    }
                    ACTIVE_CLIENTS.fetch_add(1, Ordering::AcqRel);
                    let raw_handle = h_pipe as isize;
                    std::thread::spawn(move || {
                        let h = raw_handle as HANDLE;
                        let mut prev_desk: isize = 0;
                        handle_pipe_connection(h, &mut prev_desk);
                        unsafe {
                            if prev_desk != 0 {
                                CloseDesktop(prev_desk as *mut _);
                            }
                            let _ = FlushFileBuffers(h);
                            let _ = DisconnectNamedPipe(h);
                            CloseHandle(h);
                        }
                        ACTIVE_CLIENTS.fetch_sub(1, Ordering::AcqRel);
                    });
                } else {
                    CloseHandle(h_pipe);
                }
            }
        }
    }

    unsafe extern "system" fn service_ctrl_handler(
        control: u32,
        _event_type: u32,
        _event_data: *mut c_void,
        _context: *mut c_void,
    ) -> u32 {
        match control {
            SERVICE_CONTROL_STOP => {
                SERVICE_STOPPING.store(true, Ordering::SeqCst);
                report_service_status(SERVICE_STOP_PENDING, 0, 3000);
                0
            }
            SERVICE_CONTROL_INTERROGATE => 0,
            _ => 0,
        }
    }

    unsafe fn report_service_status(state: u32, exit_code: u32, wait_hint: u32) {
        let sh = STATUS_HANDLE_RAW.load(Ordering::Acquire) as SERVICE_STATUS_HANDLE;
        if sh.is_null() {
            return;
        }
        let mut status: SERVICE_STATUS = zeroed();
        status.dwServiceType = SERVICE_WIN32_OWN_PROCESS;
        status.dwCurrentState = state;
        status.dwWin32ExitCode = exit_code;
        status.dwWaitHint = wait_hint;
        status.dwControlsAccepted = if state == SERVICE_START_PENDING {
            0
        } else {
            SERVICE_ACCEPT_STOP
        };
        SetServiceStatus(sh, &status);
    }

    fn spawn_agent_in_session(session_id: u32) -> Option<HANDLE> {
        let exe = std::env::current_exe().ok()?;
        let cmd_line = format!("\"{}\" --secure-agent", exe.display());
        let mut cmd_w = to_wide(&cmd_line);
        let desktop_w = to_wide("winsta0\\default");

        unsafe {
            let mut h_tok: HANDLE = null_mut();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &mut h_tok) == 0 {
                return None;
            }
            let mut h_dup: HANDLE = null_mut();
            let dup_ok = DuplicateTokenEx(
                h_tok,
                TOKEN_ALL_ACCESS,
                null_mut(),
                SecurityImpersonation,
                TokenPrimary,
                &mut h_dup,
            );
            CloseHandle(h_tok);
            if dup_ok == 0 {
                return None;
            }
            let sid = session_id;
            let set_ok = SetTokenInformation(
                h_dup,
                TokenSessionId,
                &sid as *const u32 as *const c_void,
                size_of::<u32>() as u32,
            );
            if set_ok == 0 {
                CloseHandle(h_dup);
                return None;
            }

            let mut si: STARTUPINFOW = zeroed();
            si.cb = size_of::<STARTUPINFOW>() as u32;
            si.lpDesktop = desktop_w.as_ptr() as *mut _;
            let mut pi: PROCESS_INFORMATION = zeroed();
            let ok = CreateProcessAsUserW(
                h_dup,
                null(),
                cmd_w.as_mut_ptr(),
                null_mut(),
                null_mut(),
                0,
                CREATE_NO_WINDOW,
                null(),
                null(),
                &si,
                &mut pi,
            );
            CloseHandle(h_dup);
            if ok == 0 {
                return None;
            }
            CloseHandle(pi.hThread);
            Some(pi.hProcess)
        }
    }

    unsafe extern "system" fn service_main(_argc: u32, _argv: *mut *mut u16) {
        let svc_w = to_wide(SERVICE_NAME);
        let sh = RegisterServiceCtrlHandlerExW(
            svc_w.as_ptr(),
            Some(service_ctrl_handler),
            null_mut(),
        );
        if sh.is_null() {
            return;
        }
        STATUS_HANDLE_RAW.store(sh as isize, Ordering::Release);
        report_service_status(SERVICE_START_PENDING, 0, 2000);
        report_service_status(SERVICE_RUNNING, 0, 0);

        let mut agent_proc: Option<HANDLE> = None;
        let mut active_sid: u32 = u32::MAX;

        while !SERVICE_STOPPING.load(Ordering::Relaxed) {
            let console_sid = WTSGetActiveConsoleSessionId();
            let mut alive = false;
            if let Some(hp) = agent_proc {
                if WaitForSingleObject(hp, 0) != 0 {
                    alive = true;
                } else {
                    CloseHandle(hp);
                    agent_proc = None;
                }
            }

            if console_sid != 0xFFFF_FFFF && (!alive || active_sid != console_sid) {
                if let Some(hp) = agent_proc.take() {
                    TerminateProcess(hp, 0);
                    CloseHandle(hp);
                }
                if let Some(hp) = spawn_agent_in_session(console_sid) {
                    agent_proc = Some(hp);
                    active_sid = console_sid;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(600));
        }

        if let Some(hp) = agent_proc.take() {
            TerminateProcess(hp, 0);
            CloseHandle(hp);
        }
        report_service_status(SERVICE_STOPPED, 0, 0);
    }

    pub fn run_windows_service() {
        let svc_w = to_wide(SERVICE_NAME);
        let table = [
            SERVICE_TABLE_ENTRYW {
                lpServiceName: svc_w.as_ptr() as *mut _,
                lpServiceProc: Some(service_main),
            },
            SERVICE_TABLE_ENTRYW {
                lpServiceName: null_mut(),
                lpServiceProc: None,
            },
        ];
        unsafe {
            StartServiceCtrlDispatcherW(table.as_ptr());
        }
    }

    fn enable_software_sas_policy() {
        let subkey = to_wide(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System");
        let name = to_wide("SoftwareSASGeneration");
        let val: u32 = 3;
        unsafe {
            let mut hkey: HKEY = null_mut();
            if RegCreateKeyExW(
                HKEY_LOCAL_MACHINE,
                subkey.as_ptr(),
                0,
                null_mut(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                null_mut(),
                &mut hkey,
                null_mut(),
            ) == 0
                && !hkey.is_null()
            {
                RegSetValueExW(
                    hkey,
                    name.as_ptr(),
                    0,
                    REG_DWORD,
                    &val as *const u32 as *const u8,
                    4,
                );
                RegCloseKey(hkey);
            }
        }
    }

    fn service_target_exe_path() -> std::path::PathBuf {
        // Yönetici yazma izinli Program Files dizini kullanılır (ProgramData LPE önlenir)
        let base = std::env::var_os("ProgramFiles")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from(r"C:\Program Files"));
        base.join("AysDesk").join("AysDeskService.exe")
    }

    pub fn install_service_direct() -> Result<(), String> {
        let current = std::env::current_exe().map_err(|e| e.to_string())?;
        let dest = service_target_exe_path();
        if let Some(parent) = dest.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        // Çalışan eski servis varsa durdurup ikiliyi güncelleyebilmek için önce durdur
        let scm_w = to_wide(SERVICE_NAME);
        let disp_w = to_wide("AysDesk Sistem Servisi (Kilit Ekranı & UAC)");
        unsafe {
            let scm = OpenSCManagerW(null(), null(), SC_MANAGER_ALL_ACCESS);
            if scm.is_null() {
                return Err("Servis yöneticisi açılamadı (Yönetici izni gerekli).".into());
            }
            let existing = OpenServiceW(scm, scm_w.as_ptr(), SERVICE_ALL_ACCESS);
            if !existing.is_null() {
                let mut st: SERVICE_STATUS = zeroed();
                ControlService(existing, SERVICE_CONTROL_STOP, &mut st);
                for _ in 0..25 {
                    let mut ssp: SERVICE_STATUS_PROCESS = zeroed();
                    let mut needed = 0u32;
                    if QueryServiceStatusEx(
                        existing,
                        SC_STATUS_PROCESS_INFO,
                        &mut ssp as *mut _ as *mut u8,
                        size_of::<SERVICE_STATUS_PROCESS>() as u32,
                        &mut needed,
                    ) != 0
                        && ssp.dwCurrentState == SERVICE_STOPPED
                    {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(150));
                }
                CloseServiceHandle(existing);
            }

            if current != dest {
                if let Err(e) = std::fs::copy(&current, &dest) {
                    CloseServiceHandle(scm);
                    return Err(format!("Servis dosyası kopyalanamadı: {}", e));
                }
            }
            enable_software_sas_policy();

            let bin_cmd = format!("\"{}\" --service", dest.display());
            let bin_w = to_wide(&bin_cmd);

            let svc = OpenServiceW(scm, scm_w.as_ptr(), SERVICE_ALL_ACCESS);
            let h_svc = if svc.is_null() {
                CreateServiceW(
                    scm,
                    scm_w.as_ptr(),
                    disp_w.as_ptr(),
                    SERVICE_ALL_ACCESS,
                    SERVICE_WIN32_OWN_PROCESS,
                    SERVICE_AUTO_START,
                    SERVICE_ERROR_NORMAL,
                    bin_w.as_ptr(),
                    null(),
                    null_mut(),
                    null(),
                    null(),
                    null(),
                )
            } else {
                ChangeServiceConfigW(
                    svc,
                    SERVICE_WIN32_OWN_PROCESS,
                    SERVICE_AUTO_START,
                    SERVICE_ERROR_NORMAL,
                    bin_w.as_ptr(),
                    null(),
                    null_mut(),
                    null(),
                    null(),
                    null(),
                    disp_w.as_ptr(),
                );
                svc
            };

            if h_svc.is_null() {
                CloseServiceHandle(scm);
                return Err("Windows servisi oluşturulamadı.".into());
            }
            let _ = StartServiceW(h_svc, 0, null());
            CloseServiceHandle(h_svc);
            CloseServiceHandle(scm);
        }
        let _ = SERVICE_NO_CHANGE;
        let _ = ERROR_ALREADY_EXISTS;
        Ok(())
    }

    pub fn uninstall_service_direct() {
        let svc_w = to_wide(SERVICE_NAME);
        unsafe {
            let scm = OpenSCManagerW(null(), null(), SC_MANAGER_ALL_ACCESS);
            if scm.is_null() {
                return;
            }
            let svc = OpenServiceW(scm, svc_w.as_ptr(), SERVICE_ALL_ACCESS);
            if !svc.is_null() {
                let mut st: SERVICE_STATUS = zeroed();
                ControlService(svc, SERVICE_CONTROL_STOP, &mut st);
                DeleteService(svc);
                CloseServiceHandle(svc);
            }
            CloseServiceHandle(scm);
        }
    }

    pub fn get_service_status() -> ServiceStatusInfo {
        let mut installed = false;
        let mut running = false;
        let svc_w = to_wide(SERVICE_NAME);
        unsafe {
            let scm = OpenSCManagerW(null(), null(), SC_MANAGER_CONNECT);
            if !scm.is_null() {
                let svc = OpenServiceW(scm, svc_w.as_ptr(), SERVICE_QUERY_STATUS);
                if !svc.is_null() {
                    installed = true;
                    let mut ssp: SERVICE_STATUS_PROCESS = zeroed();
                    let mut needed = 0u32;
                    if QueryServiceStatusEx(
                        svc,
                        SC_STATUS_PROCESS_INFO,
                        &mut ssp as *mut _ as *mut u8,
                        size_of::<SERVICE_STATUS_PROCESS>() as u32,
                        &mut needed,
                    ) != 0
                    {
                        running = ssp.dwCurrentState == SERVICE_RUNNING;
                    }
                    CloseServiceHandle(svc);
                }
                CloseServiceHandle(scm);
            }
        }
        if !running {
            if let Some(h) = connect_pipe_client() {
                if write_all_handle(h, &[CMD_PING]).is_ok() {
                    let mut ack = [0u8; 1];
                    if read_exact_handle(h, &mut ack).is_ok() && ack[0] == 1 {
                        running = true;
                        installed = true;
                    }
                }
                unsafe { CloseHandle(h) };
            }
        }
        ServiceStatusInfo {
            installed,
            running,
            secure_desktop: !is_input_desktop_accessible(),
        }
    }

    pub fn install_service_elevated() -> Result<ServiceStatusInfo, String> {
        let st = get_service_status();
        if st.installed && st.running {
            return Ok(st);
        }
        if install_service_direct().is_ok() {
            return Ok(get_service_status());
        }
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let verb = to_wide("runas");
        let file = to_wide(&exe.to_string_lossy());
        let args = to_wide("--install-service");
        let res = unsafe {
            ShellExecuteW(
                null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                args.as_ptr(),
                null(),
                0,
            )
        };
        if (res as isize) <= 32 {
            return Err("Yönetici onayı iptal edildi veya başlatılamadı.".into());
        }
        for _ in 0..30 {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let s = get_service_status();
            if s.running {
                return Ok(s);
            }
        }
        Ok(get_service_status())
    }
}

#[cfg(windows)]
pub use imp::*;

#[cfg(not(windows))]
mod non_win {
    use super::*;
    pub fn is_secure_agent_process() -> bool { false }
    pub fn is_input_desktop_accessible() -> bool { true }
    pub fn pipe_capture_monitor_jpeg(_: &DisplayBounds, _: u8, _: i32, _: bool) -> Option<Vec<u8>> { None }
    pub fn pipe_inject_input_json(_: &[u8], _: &DisplayBounds) -> bool { false }
    pub fn trigger_ctrl_alt_del() -> bool { false }
    pub fn run_secure_agent() {}
    pub fn run_windows_service() {}
    pub fn install_service_direct() -> Result<(), String> { Ok(()) }
    pub fn uninstall_service_direct() {}
    pub fn get_service_status() -> ServiceStatusInfo {
        ServiceStatusInfo { installed: false, running: false, secure_desktop: false }
    }
    pub fn install_service_elevated() -> Result<ServiceStatusInfo, String> {
        Ok(get_service_status())
    }
}

#[cfg(not(windows))]
pub use non_win::*;

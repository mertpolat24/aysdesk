use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;

pub const EMBEDDED_CONFIG_MAGIC: &[u8; 16] = b"AYSDESK_CFG_V1\0\0";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPermissions {
    #[serde(default = "default_true")]
    pub control_input: bool,
    #[serde(default = "default_true")]
    pub clipboard: bool,
    #[serde(default = "default_true")]
    pub file_transfer: bool,
    #[serde(default = "default_true")]
    pub audio: bool,
    #[serde(default)]
    pub privacy_screen: bool,
}

fn default_true() -> bool {
    true
}

impl Default for SessionPermissions {
    fn default() -> Self {
        Self {
            control_input: true,
            clipboard: true,
            file_transfer: true,
            audio: true,
            privacy_screen: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrandingConfig {
    pub app_name: String,
    pub company_name: String,
    pub tagline: String,
    pub accent_color: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logo_data_url: Option<String>,
    pub server_url: String,
    pub server_public_key: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bootstrap_url: Option<String>,
    #[serde(default)]
    pub is_custom_client: bool,
    #[serde(default)]
    pub lock_server_config: bool,
    #[serde(default = "default_true")]
    pub allow_unattended: bool,
    #[serde(default)]
    pub default_permissions: SessionPermissions,
    #[serde(default)]
    pub ip_whitelist: Vec<String>,
    #[serde(default)]
    pub lan_only_mode: bool,
    pub powered_by_text: String,
}

impl Default for BrandingConfig {
    fn default() -> Self {
        Self {
            app_name: "AysDesk".into(),
            company_name: "Alaca Yazılım".into(),
            tagline: "Hızlı, güvenli ve açık kaynaklı uzak masaüstü.".into(),
            accent_color: "#0071E3".into(),
            logo_data_url: None,
            server_url: "wss://aysdesk.com".into(),
            server_public_key: String::new(),
            bootstrap_url: Some("https://aysdesk.com/api/client-bootstrap".into()),
            is_custom_client: false,
            lock_server_config: true,
            allow_unattended: true,
            default_permissions: SessionPermissions::default(),
            ip_whitelist: Vec::new(),
            lan_only_mode: false,
            powered_by_text: "Powered by AysDesk · Alaca Yazılım".into(),
        }
    }
}

pub fn read_embedded_trailer_bytes(exe_path: &PathBuf) -> Option<Vec<u8>> {
    let mut file = File::open(exe_path).ok()?;
    let size = file.metadata().ok()?.len();
    if size < 32 {
        return None;
    }
    file.seek(SeekFrom::End(-20)).ok()?;
    let mut tail = [0u8; 20];
    file.read_exact(&mut tail).ok()?;
    if &tail[4..20] != EMBEDDED_CONFIG_MAGIC {
        return None;
    }
    let json_len = u32::from_le_bytes([tail[0], tail[1], tail[2], tail[3]]) as u64;
    if json_len == 0 || json_len > 5 * 1024 * 1024 || json_len + 20 > size {
        return None;
    }
    let total_len = (json_len + 20) as usize;
    file.seek(SeekFrom::End(-(total_len as i64))).ok()?;
    let mut buf = vec![0u8; total_len];
    file.read_exact(&mut buf).ok()?;
    Some(buf)
}

fn read_embedded_trailer_json() -> Option<Value> {
    let exe_path = std::env::current_exe().ok()?;
    let trailer = read_embedded_trailer_bytes(&exe_path)?;
    if trailer.len() <= 20 {
        return None;
    }
    let json_slice = &trailer[..trailer.len() - 20];
    serde_json::from_slice::<Value>(json_slice).ok()
}

fn read_sidecar_json() -> Option<Value> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("aysdesk.config.json"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("aysdesk.config.json"));
    }
    for path in candidates {
        if let Ok(text) = fs::read_to_string(&path) {
            if let Ok(val) = serde_json::from_str::<Value>(&text) {
                return Some(val);
            }
        }
    }
    None
}

fn get_user_settings_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("AysDesk").join("user-settings.json")
}

fn merge_json_value(base: &mut Value, overlay: Value) {
    if let (Value::Object(b), Value::Object(o)) = (base, overlay) {
        for (k, v) in o {
            if !v.is_null() {
                b.insert(k, v);
            }
        }
    }
}

pub fn load_effective_branding() -> BrandingConfig {
    let default_cfg = BrandingConfig::default();
    let mut merged = serde_json::to_value(&default_cfg).unwrap_or(Value::Null);

    if let Some(embedded) = read_embedded_trailer_json().or_else(read_sidecar_json) {
        merge_json_value(&mut merged, embedded);
    }

    let mut cfg: BrandingConfig = serde_json::from_value(merged).unwrap_or(default_cfg.clone());
    cfg.powered_by_text = default_cfg.powered_by_text;

    if !cfg.lock_server_config {
        let user_path = get_user_settings_path();
        if let Ok(text) = fs::read_to_string(&user_path) {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                if let Some(s) = v.get("serverUrl").and_then(|x| x.as_str()) {
                    if !s.is_empty() {
                        cfg.server_url = s.to_string();
                    }
                }
                if let Some(k) = v.get("serverPublicKey").and_then(|x| x.as_str()) {
                    cfg.server_public_key = k.to_string();
                }
            }
        }
    }

    cfg
}

pub fn save_user_server_settings(server_url: &str, server_public_key: &str) -> BrandingConfig {
    let current = load_effective_branding();
    if current.lock_server_config {
        return current;
    }
    let user_path = get_user_settings_path();
    if let Some(parent) = user_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let payload = serde_json::json!({
        "serverUrl": server_url.trim(),
        "serverPublicKey": server_public_key.trim(),
    });
    let _ = fs::write(&user_path, serde_json::to_string_pretty(&payload).unwrap_or_default());
    load_effective_branding()
}

fn fnv1a_nine_digit(seed: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in seed.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    let num = 100_000_000 + (hash % 900_000_000);
    format!("{:09}", num)
}

#[cfg(windows)]
fn read_windows_machine_guid() -> Option<String> {
    use std::ptr::null_mut;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
        KEY_WOW64_64KEY,
    };

    let subkey: Vec<u16> = "SOFTWARE\\Microsoft\\Cryptography\0".encode_utf16().collect();
    let value_name: Vec<u16> = "MachineGuid\0".encode_utf16().collect();
    let mut hkey: HKEY = null_mut();
    let status = unsafe {
        RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            subkey.as_ptr(),
            0,
            KEY_READ | KEY_WOW64_64KEY,
            &mut hkey,
        )
    };
    if status != 0 || hkey.is_null() {
        return None;
    }
    let mut buf = [0u16; 128];
    let mut byte_len: u32 = (buf.len() * 2) as u32;
    let q = unsafe {
        RegQueryValueExW(
            hkey,
            value_name.as_ptr(),
            null_mut(),
            null_mut(),
            buf.as_mut_ptr() as *mut u8,
            &mut byte_len,
        )
    };
    unsafe { RegCloseKey(hkey) };
    if q != 0 || byte_len < 2 {
        return None;
    }
    let u16_len = (byte_len as usize / 2).min(buf.len());
    let s = String::from_utf16_lossy(&buf[..u16_len])
        .trim_end_matches('\0')
        .trim()
        .to_string();
    if s.is_empty() { None } else { Some(s) }
}

/// Bilgisayarın donanım/OS MachineGuid değerinden deterministik ve kalıcı 9 haneli ID üretir.
/// Uygulama silinip yeniden yüklense bile bu bilgisayarın AysDesk ID'si değişmez.
pub fn get_stable_device_id() -> String {
    #[cfg(windows)]
    if let Some(guid) = read_windows_machine_guid() {
        return fnv1a_nine_digit(&format!("AYSDESK-V2-{}", guid));
    }

    let id_file = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("AysDesk")
        .join("device-id.txt");
    if let Ok(existing) = fs::read_to_string(&id_file) {
        let digits: String = existing.chars().filter(|c| c.is_ascii_digit()).collect();
        if digits.len() == 9 {
            return digits;
        }
    }
    let host = hostname::get()
        .ok()
        .and_then(|s| s.into_string().ok())
        .unwrap_or_else(|| "aysdesk-host".into());
    let generated = fnv1a_nine_digit(&format!("AYSDESK-HOST-{}", host));
    if let Some(parent) = id_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::write(&id_file, &generated);
    generated
}

/// AysDesk Professional için aynı bilgisayarda Standart AysDesk ile ID çakışmasını önleyen ayrı kalıcı 9 haneli ID.
pub fn get_pro_device_id() -> String {
    #[cfg(windows)]
    if let Some(guid) = read_windows_machine_guid() {
        return fnv1a_nine_digit(&format!("AYSDESK-PRO-V2-{}", guid));
    }
    let host = hostname::get()
        .ok()
        .and_then(|s| s.into_string().ok())
        .unwrap_or_else(|| "aysdesk-pro".into());
    fnv1a_nine_digit(&format!("AYSDESK-PRO-HOST-{}", host))
}

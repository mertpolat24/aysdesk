use crate::config::{load_effective_branding, read_embedded_trailer_bytes, EMBEDDED_CONFIG_MAGIC};
use futures_util::StreamExt;
use serde::Serialize;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::process::Command;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub has_update: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latest_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub download_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstallResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateProgressPayload {
    pub percent: u32,
    #[serde(rename = "downloadedMB")]
    pub downloaded_mb: f64,
    #[serde(rename = "totalMB")]
    pub total_mb: f64,
}

pub async fn check_update(current_version: &str) -> UpdateCheckResult {
    let client = match reqwest::Client::builder().user_agent("AysDesk-Updater").build() {
        Ok(c) => c,
        Err(_) => {
            return UpdateCheckResult {
                has_update: false,
                latest_version: Some(current_version.into()),
                download_url: None,
            }
        }
    };
    let resp = match client
        .get("https://api.github.com/repos/mertpolat24/aysdesk/releases/latest")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => {
            return UpdateCheckResult {
                has_update: false,
                latest_version: Some(current_version.into()),
                download_url: None,
            }
        }
    };
    let json: serde_json::Value = match resp.json().await {
        Ok(v) => v,
        Err(_) => {
            return UpdateCheckResult {
                has_update: false,
                latest_version: Some(current_version.into()),
                download_url: None,
            }
        }
    };
    let latest = json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim_start_matches(['v', 'V'])
        .to_string();

    let assets = json.get("assets").and_then(|v| v.as_array());
    let exe_url = assets.and_then(|arr| {
        arr.iter()
            .find(|a| {
                a.get("name")
                    .and_then(|n| n.as_str())
                    .map(|n| n.eq_ignore_ascii_case("aysdesk.exe"))
                    .unwrap_or(false)
            })
            .or_else(|| {
                arr.iter().find(|a| {
                    a.get("name")
                        .and_then(|n| n.as_str())
                        .map(|n| n.eq_ignore_ascii_case("aysdesk-template.exe"))
                        .unwrap_or(false)
                })
            })
            .and_then(|a| a.get("browser_download_url").and_then(|u| u.as_str()))
            .map(|s| s.to_string())
    });

    if !latest.is_empty() && latest != current_version {
        if let Some(url) = exe_url {
            return UpdateCheckResult {
                has_update: true,
                latest_version: Some(latest),
                download_url: Some(url),
            };
        }
    }

    UpdateCheckResult {
        has_update: false,
        latest_version: Some(current_version.into()),
        download_url: None,
    }
}

pub async fn install_update(app: &AppHandle, download_url: &str, silent_background: bool) -> UpdateInstallResult {
    let target_exe = match std::env::current_exe() {
        Ok(p) if p.exists() => p,
        _ => {
            return UpdateInstallResult {
                ok: false,
                reason: Some("Çalışan uygulama yolu bulunamadı.".into()),
            }
        }
    };

    let branding = load_effective_branding();
    let mut candidates: Vec<String> = Vec::new();
    if let Some(boot) = branding.bootstrap_url {
        if let Ok(parsed) = reqwest::Url::parse(&boot) {
            if let Some(host) = parsed.host_str() {
                let port_part = parsed.port().map(|p| format!(":{}", p)).unwrap_or_default();
                candidates.push(format!("{}://{}{}/api/download/update", parsed.scheme(), host, port_part));
            }
        }
    }
    if !download_url.is_empty() {
        candidates.push(download_url.to_string());
    }

    let client = match reqwest::Client::builder().user_agent("AysDesk-Updater").build() {
        Ok(c) => c,
        Err(e) => {
            return UpdateInstallResult {
                ok: false,
                reason: Some(e.to_string()),
            }
        }
    };

    let mut response = None;
    for url in candidates {
        if let Ok(r) = client.get(&url).send().await {
            if r.status().is_success() {
                response = Some(r);
                break;
            }
        }
    }
    let resp = match response {
        Some(r) => r,
        None => {
            return UpdateInstallResult {
                ok: false,
                reason: Some("Güncelleme dosyası indirilemedi.".into()),
            }
        }
    };

    let total_bytes = resp
        .content_length()
        .or_else(|| {
            resp.headers()
                .get("content-length")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok())
        })
        .unwrap_or(0);
    // Cloudflare/Nginx chunked akışta Content-Length yoksa ~4.2 MB tahmini tavan kullan (asla %0'da takılmaz)
    let effective_total = if total_bytes > 0 { total_bytes } else { 4_400_000 };
    let mut new_exe = target_exe.clone();
    new_exe.set_file_name(format!(
        "{}.new",
        target_exe.file_name().and_then(|s| s.to_str()).unwrap_or("AysDesk.exe")
    ));

    let mut out = match fs::File::create(&new_exe) {
        Ok(f) => f,
        Err(e) => {
            return UpdateInstallResult {
                ok: false,
                reason: Some(format!("Dosya yazılamadı: {}", e)),
            }
        }
    };

    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_pct: i32 = -1;
    let mut last_emit_bytes: u64 = 0;
    let mut tail_ring: Vec<u8> = Vec::new();

    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                let _ = fs::remove_file(&new_exe);
                return UpdateInstallResult {
                    ok: false,
                    reason: Some(format!("İndirme kesildi: {}", e)),
                };
            }
        };
        if let Err(e) = out.write_all(&chunk) {
            let _ = fs::remove_file(&new_exe);
            return UpdateInstallResult {
                ok: false,
                reason: Some(format!("Yazma hatası: {}", e)),
            };
        }
        downloaded += chunk.len() as u64;
        tail_ring.extend_from_slice(&chunk);
        if tail_ring.len() > 64 {
            let drain = tail_ring.len() - 64;
            tail_ring.drain(0..drain);
        }
        let pct = if total_bytes > 0 {
            ((downloaded * 100) / total_bytes).min(99) as i32
        } else {
            ((downloaded * 100) / effective_total).min(95) as i32
        };
        if pct != last_pct || downloaded.saturating_sub(last_emit_bytes) >= 131_072 {
            last_pct = pct;
            last_emit_bytes = downloaded;
            let _ = app.emit(
                "ays:update-progress",
                UpdateProgressPayload {
                    percent: pct.max(1) as u32,
                    downloaded_mb: ((downloaded as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0,
                    total_mb: ((total_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0,
                },
            );
        }
    }
    let _ = app.emit(
        "ays:update-progress",
        UpdateProgressPayload {
            percent: 100,
            downloaded_mb: ((downloaded as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0,
            total_mb: ((downloaded as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0,
        },
    );
    let _ = out.flush();
    drop(out);

    // Yeni .exe'de trailer yoksa mevcut .exe'nin trailer'ını koru
    let has_new_trailer = tail_ring.len() >= 16 && &tail_ring[tail_ring.len() - 16..] == EMBEDDED_CONFIG_MAGIC;
    if !has_new_trailer {
        if let Some(trailer) = read_embedded_trailer_bytes(&target_exe) {
            if let Ok(mut append_file) = OpenOptions::new().append(true).open(&new_exe) {
                let _ = append_file.write_all(&trailer);
            }
        }
    }

    // Penceresiz VBS güncelleyici (UTF-16 LE BOM -> sıfır konsol, Türkçe yol destekli)
    let escape_vbs = |s: &str| s.replace('"', "\"\"");
    let target_str = target_exe.to_string_lossy().to_string();
    let new_str = new_exe.to_string_lossy().to_string();
    let relaunch_arg = if silent_background { " --background" } else { "" };
    let vbs = format!(
        concat!(
            "Option Explicit\r\n",
            "Dim fso, shell, targetExe, newExe, i, replaced\r\n",
            "Set fso = CreateObject(\"Scripting.FileSystemObject\")\r\n",
            "Set shell = CreateObject(\"WScript.Shell\")\r\n",
            "targetExe = \"{}\"\r\n",
            "newExe = \"{}\"\r\n",
            "replaced = False\r\n",
            "For i = 1 To 30\r\n",
            "  WScript.Sleep 300\r\n",
            "  On Error Resume Next\r\n",
            "  Err.Clear\r\n",
            "  If fso.FileExists(targetExe) Then fso.DeleteFile targetExe, True\r\n",
            "  If Err.Number = 0 Then\r\n",
            "    fso.MoveFile newExe, targetExe\r\n",
            "    If Err.Number = 0 Then\r\n",
            "      replaced = True\r\n",
            "      Exit For\r\n",
            "    End If\r\n",
            "  End If\r\n",
            "  On Error GoTo 0\r\n",
            "Next\r\n",
            "On Error Resume Next\r\n",
            "If replaced Then\r\n",
            "  shell.Run \"\"\"\" & targetExe & \"\"\"\" & \"{}\", 1, False\r\n",
            "ElseIf fso.FileExists(targetExe) Then\r\n",
            "  If fso.FileExists(newExe) Then fso.DeleteFile newExe, True\r\n",
            "  shell.Run \"\"\"\" & targetExe & \"\"\"\" & \"{}\", 1, False\r\n",
            "End If\r\n",
            "fso.DeleteFile WScript.ScriptFullName, True\r\n"
        ),
        escape_vbs(&target_str),
        escape_vbs(&new_str),
        relaunch_arg,
        relaunch_arg
    );

    let vbs_path = std::env::temp_dir().join(format!(
        "aysdesk-update-{}.vbs",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ));
    let mut utf16_bytes = Vec::with_capacity(2 + vbs.len() * 2);
    utf16_bytes.extend_from_slice(&[0xff, 0xfe]);
    for u in vbs.encode_utf16() {
        utf16_bytes.extend_from_slice(&u.to_le_bytes());
    }
    if let Err(e) = fs::write(&vbs_path, utf16_bytes) {
        return UpdateInstallResult {
            ok: false,
            reason: Some(format!("Güncelleme betiği oluşturulamadı: {}", e)),
        };
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let _ = Command::new("wscript.exe")
            .args(["//B", "//Nologo", &vbs_path.to_string_lossy()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }

    app.exit(0);
    UpdateInstallResult { ok: true, reason: None }
}

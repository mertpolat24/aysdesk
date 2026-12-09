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

pub fn cleanup_old_update_binary() {
    std::thread::spawn(|| {
        let Ok(current) = std::env::current_exe() else {
            return;
        };
        let Some(fname) = current.file_name().and_then(|s| s.to_str()) else {
            return;
        };
        let mut old_exe = current.clone();
        old_exe.set_file_name(format!("{}.old", fname));
        let mut new_exe = current.clone();
        new_exe.set_file_name(format!("{}.new", fname));
        for _ in 0..10 {
            if !old_exe.exists() && !new_exe.exists() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(400));
            if old_exe.exists() {
                let _ = fs::remove_file(&old_exe);
            }
            if new_exe.exists() {
                let _ = fs::remove_file(&new_exe);
            }
        }
    });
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

    // Saf native Windows güncelleme (sıfır .vbs / wscript / cmd / PowerShell):
    // Çalışan .exe'nin adı .old yapılır, yeni dosya doğrudan yerine taşınır ve başlatılır.
    let fname = target_exe
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("AysDesk.exe");
    let mut old_exe = target_exe.clone();
    old_exe.set_file_name(format!("{}.old", fname));

    if old_exe.exists() {
        let _ = fs::remove_file(&old_exe);
    }

    if let Err(e) = fs::rename(&target_exe, &old_exe) {
        let _ = fs::remove_file(&new_exe);
        return UpdateInstallResult {
            ok: false,
            reason: Some(format!("Mevcut uygulama yeniden adlandırılamadı: {}", e)),
        };
    }

    if let Err(e) = fs::rename(&new_exe, &target_exe) {
        // Atomic rollback: eski dosyayı geri yerine al
        let _ = fs::rename(&old_exe, &target_exe);
        let _ = fs::remove_file(&new_exe);
        return UpdateInstallResult {
            ok: false,
            reason: Some(format!("Yeni sürüm yerleştirilemedi: {}", e)),
        };
    }

    // Tek-örnek kilidini serbest bırak ki yeni başlayan süreç anında devralsın
    crate::release_single_instance();

    let mut cmd = Command::new(&target_exe);
    if silent_background {
        cmd.arg("--background");
    }
    if let Err(e) = cmd.spawn() {
        return UpdateInstallResult {
            ok: false,
            reason: Some(format!("Güncellenen uygulama başlatılamadı: {}", e)),
        };
    }

    app.exit(0);
    UpdateInstallResult { ok: true, reason: None }
}

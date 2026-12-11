# AysDesk

> **Açık kaynak, markalanabilir (white-label), kendi sunucunuza kurulabilir (self-hostable) uzaktan masaüstü ve AysDesk Professional yönetim platformu.**  
> *Powered by AysDesk · Alaca Yazılım*

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/mertpolat24/aysdesk)](https://github.com/mertpolat24/aysdesk/releases)

---

## Öne Çıkan Özellikler

- **Kurulumsuz Masaüstü İstemcisi (Tauri v2 + Windows Native):** İndirip çalıştırdığınız anda sabit 9 haneli cihaz adresi ile bağlanmaya hazır.
- **AysDesk Professional (`/pro` & `AysDeskPro.exe`):** Müşteri ve alt klasör yönetimi, anlık çevrimiçi takibi, kullanıcı/yönetici yetkilendirmesi, otomatik kurulum linkleri (`aysdeskpro://`) ve ERP/CRM webhook API'si.
- **Tarayıcıdan Bağlanma (`/baglan`):** Masaüstü veya tarayıcıdan herhangi bir ek eklenti olmadan uzak ekran kontrolü.
- **Özel Marka (White-Label `.exe` — `/ozel-marka`):** Logonuzu, şirket adınızı, vurgu renginizi ve kendi sunucu adresinizi tek `.exe` içine gömme.
- **Bağımsız Sunucu (`aysdesk-server.exe` & Docker — `/sunucu`):** Port `8787` üzerinden istemci ve portal, ayrı port `8788` üzerinden şifre korumalı Sunucu Yönetim Paneli (aktif oturum kesme, IP Whitelist / CIDR, LAN-Only ve denetim kayıtları).
- **Oturum Özellikleri:** Çoklu monitör geçişi, Gizlilik Modu (ekran karartma), çift yönlü pano ve sürükle-bırak dosya aktarımı, sohbet, anlık güncelleme bildirimleri.

---

## Kendi Sunucunuza Kurulum (Self-Host)

Detaylı rehber için **[SELF_HOST.md](SELF_HOST.md)** dosyasını veya `https://aysdesk.com/sunucu` sayfasını (PDF kılavuz dahil) inceleyin.

### 1. Windows Sunucu (`aysdesk-server.exe` — Tek Dosya)
1. [GitHub Releases](https://github.com/mertpolat24/aysdesk/releases) sayfasından **`aysdesk-server.exe`** dosyasını indirin.
2. Sunucunuzda çalıştırın:
   ```powershell
   .\aysdesk-server.exe
   ```
3. İki port açılır:
   - **`http://SUNUCU_IP:8787`** — Ana Portal, WebSocket (`/ws`), İstemci İndirme ve Pro API
   - **`http://SUNUCU_IP:8788`** — Şifre korumalı **Sunucu Yönetim Paneli** (İlk şifre açılış konsolunda gösterilir)

### 2. Docker Compose (Linux / VPS)
```bash
git clone https://github.com/mertpolat24/aysdesk.git
cd aysdesk/deploy
docker compose up -d
docker logs aysdesk-server
```

---

## Geliştirme Komutları

```bash
npm install
npm run build:all
npm test
npm start

# Tek başına çalışan Windows aysdesk-server.exe üret
npm --workspace=server run build:exe

# Masaüstü Tauri şablonu üret
npm run build:template-tauri
```

---

## Mimari

```text
aysdesk/
├── shared/          # Ortak TypeScript protokol tipleri & AYSDESK_CFG_V1 gömülü yapılandırma
├── server/          # Signaling (8787), Admin Panel (8788), Pro SaaS API & Custom .exe Builder
├── web/             # Landing, Web Viewer (/baglan), Pro Konsol (/pro), Self-Host (/sunucu) & Custom Builder (/ozel-marka)
├── desktop/         # Tauri v2 + Rust GDI/user32.dll + WebView2 Masaüstü İstemcisi (Standart & Pro)
└── deploy/          # Docker Compose & Dockerfile.server
```

---

## Lisans

Bu proje **GNU AGPLv3** ile lisanslanmıştır. Açık kaynak kullanımında **`Powered by AysDesk · Alaca Yazılım`** ibaresi korunur.

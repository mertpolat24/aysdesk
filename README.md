# AysDesk

> **Açık kaynak, markalanabilir (white-label), kendi sunucunuza kurulabilir (self-hostable) uzaktan masaüstü platformu.**  
> *Powered by AysDesk · Alaca Yazılım*

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/mertpolat24/aysdesk)](https://github.com/mertpolat24/aysdesk/releases)

---

## Öne Çıkan Özellikler

- **9 Haneli Sabit Cihaz Adresi:** İndir, çift tıkla, kurulum gerektirmeden (Portable) anında bağlan.
- **Hem Masaüstü Hem Web Tarayıcıdan Bağlanma:** WebRTC tabanlı düşük gecikmeli ekran paylaşımı ve Windows `user32.dll` native mouse/klavye kontrolü.
- **White-Label Custom `.exe` Oluşturucu:** Kendi logonuzu, uygulama adınızı, vurgu renginizi, sunucu IP'nizi ve Public Key'inizi 1 saniyede tek `.exe` içine gömün.
- **Ayarlardan IP Değiştirme & Kurumsal Kilit Modu:** İsteğe bağlı olarak çalışanların sunucu IP'sini değiştirmesini kilitleyin.
- **Ayrı & Şifre Korumalı Sunucu Admin Paneli (Port `8788`):** Halka açık portaldan (`8787`) tamamen izole; bağlı cihazları izleme, aktif oturumları kesme, IP Whitelist (CIDR), LAN-Only (dış dünyaya kapatma), STUN/TURN yönetimi ve Audit Logları.
- **Oturum İçi Özellikler:** Çoklu monitör değiştirme, Gizlilik Modu (ekran karartma), Sohbet & Dosya Paylaşımı (sohbetten indir veya ekrana sürükle-bırak), pano senkronizasyonu, gözetimsiz erişim şifresi ve adres defteri.

---

## Hızlı Kurulum (Self-Host)

Detaylı rehber için **[SELF_HOST.md](SELF_HOST.md)** dosyasını inceleyin.

### 1. Windows Sunucu (Tek `.exe` — Kurulumsuz)
1. [GitHub Releases](https://github.com/mertpolat24/aysdesk/releases) sayfasından **`aysdesk-server.exe`** dosyasını indirin.
2. Sunucunuzda çalıştırın:
   ```powershell
   .\aysdesk-server.exe
   ```
3. Sunucu iki ayrı port açar:
   - **`http://SUNUCU_IP:8787`** — Signaling & WebSocket (İstemcilerin bağlandığı port)
   - **`http://SUNUCU_IP:8788`** — Şifre korumalı **Sunucu Yönetim Paneli** (İlk açılış şifresi konsolda gösterilir ve panelden değiştirilebilir)

### 2. Docker Compose (Linux / VPS)
```bash
git clone https://github.com/mertpolat24/aysdesk.git
cd aysdesk/deploy
docker compose up -d
```

---

## Geliştirme Ortamı

```bash
# Bağımlılıkları yükle
npm install

# Tüm paketleri derle (server, web, desktop)
npm run build:all

# Sunucuyu ve Web Portalını başlat (8787 + Admin 8788)
npm start

# Masaüstü istemcisini geliştirme modunda başlat
npm --workspace=desktop run start

# Portable Windows template .exe üret (Custom Builder için)
npm run build:template-exe

# Tek başına çalışan aysdesk-server.exe üret
npm --workspace=server run build:exe
```

---

## Mimari

```text
aysdesk/
├── shared/          # Ortak TypeScript protokol tipleri & AYSDESK_CFG_V1 gömülü config standardı
├── server/          # Signaling (8787), Şifreli Admin Paneli (8788), Ed25519 Key, IP Whitelist, Custom .exe Builder
├── web/             # Apple Dark/Light tasarımında Web Portal, WebRTC Viewer & Canlı Önizlemeli Custom Builder
├── desktop/         # Electron + WebRTC + Windows user32.dll Native Input Masaüstü İstemcisi
└── deploy/          # Docker Compose & Dockerfile.server
```

---

## Lisans

Bu proje **GNU AGPLv3** ile lisanslanmıştır. Açık kaynak kullanımında **`Powered by AysDesk · Alaca Yazılım`** ibaresi korunur.

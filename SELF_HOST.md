# AysDesk Self-Host Sunucu Kurulum Rehberi

Bu rehber, kendi Windows veya Linux sunucunuza **AysDesk Server** kurup tamamen izole, kendi markanızla çalışan bir uzak masaüstü altyapısı oluşturmanız için hazırlanmıştır.

---

## Portlar

| Port | Varsayılan | Amaç |
|---|---|---|
| `PORT` | `8787` | WebSocket Signaling (`/ws`), Public API & Web Portal |
| `ADMIN_PORT` | `8788` | Şifre korumalı **Sunucu Yönetim Paneli** |

> **Güvenlik Önerisi:** `8788` (Admin) portunu güvenlik duvarında yalnızca kendi IT/VPN IP adreslerinize açın veya `ADMIN_HOST=127.0.0.1` ile sadece sunucu içinden erişilebilir yapın.

---

## Seçenek 1: Windows Sunucu (`aysdesk-server.exe`)

1. [Releases](https://github.com/mertpolat24/aysdesk/releases) sayfasından **`aysdesk-server.exe`** dosyasını indirin.
2. Bir klasöre koyup çalıştırın:
   ```powershell
   .\aysdesk-server.exe
   ```
3. İlk açılışta konsolda iki kritik bilgi görünecektir:
   - **Sunucu Public Key:** `AYSDESK-PUB-...` (Custom `.exe` oluştururken kullanılır)
   - **İlk Admin Şifresi:** `Ays-XXXXXXXX` (`http://localhost:8788` giriş şifresi)
4. Tarayıcıdan `http://SUNUCU_IP:8788` adresine girip şifrenizi değiştirin, **IP Whitelist (CIDR)** veya **LAN-Only (Dış Dünyaya Kapat)** kurallarınızı tanımlayın.

### Ortam Değişkenleri (Opsiyonel)

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8787` | Ana signaling ve portal portu |
| `ADMIN_PORT` | `8788` | Admin paneli portu |
| `ADMIN_HOST` | `0.0.0.0` | Admin paneli bind adresi (`127.0.0.1` önerilir) |
| `AYSDESK_ADMIN_PASSWORD` | Rastgele | İlk açılış yönetici şifresi |
| `AYSDESK_IP_WHITELIST` | Boş | Virgülle ayrılmış izinli IP/CIDR listesi |
| `AYSDESK_LAN_ONLY` | `false` | `true` ise yalnızca yerel ağ IP'leri kabul edilir |

---

## Seçenek 2: Docker Compose (Linux / VPS)

```bash
git clone https://github.com/mertpolat24/aysdesk.git
cd aysdesk/deploy
docker compose up -d
docker logs aysdesk-server
```

Konsol çıktısından ilk admin şifresini ve Public Key'i alıp `http://SUNUCU_IP:8788` üzerinden yönetebilirsiniz.

---

## Özel Markalı İstemci (Custom `.exe`) Oluşturma

1. Ana portalın **Custom Exe** sekmesini açın.
2. Firma logosunu, uygulama adını, vurgu rengini ve kendi sunucu adresinizi (örn. `ws://192.168.1.10:8787`) + Sunucu Public Key'inizi girin.
3. Çalışanların sunucu adresini değiştirmesini engellemek için **"Sunucu ayarlarını kilitle"** seçeneğini işaretleyin.
4. `.exe` dosyasını indirip çalışanlarınıza dağıtın — kurulum gerektirmez, doğrudan sizin sunucunuza bağlanır!

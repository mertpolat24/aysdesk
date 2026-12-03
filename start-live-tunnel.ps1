# AysDesk Canli Sunucu + Cloudflare HTTPS Tunel Baslatici
# Bilgisayariniz acik oldugu surece (2+ gun) kesintisiz yayin yapar.

$ErrorActionPreference = "Continue"
Set-Location C:\AysDesk

$cf = Get-Command cloudflared -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $cf) {
  $cf = "C:\Users\HP\.gemini\antigravity\brain\e0dc2948-d9b9-42b1-af46-0790ab089261\scratch\cloudflared.exe"
}

Write-Host "`n  AysDesk Canli Yayin Baslatiliyor..." -ForegroundColor Cyan

# 1. AysDesk Sunucusu + Web Portali (8787) + Admin Paneli (8788)
Start-Process -FilePath "node" -ArgumentList "dist/index.js" -WorkingDirectory "C:\AysDesk\server" -WindowStyle Minimized

Start-Sleep -Seconds 2

# 2. Ana Web Sitesi + Signaling Tuneli (8787)
Start-Process -FilePath $cf -ArgumentList "tunnel --url http://localhost:8787" -WindowStyle Normal

# 3. Admin Paneli Tuneli (8788)
Start-Process -FilePath $cf -ArgumentList "tunnel --url http://localhost:8788" -WindowStyle Normal

Write-Host "  Acilan iki cloudflared penceresinde canli https://*.trycloudflare.com adresleriniz gorunecektir." -ForegroundColor Green
Write-Host "  Bilgisayari uyku moduna almadiginiz surece yayin kesintisiz devam eder.`n" -ForegroundColor Gray

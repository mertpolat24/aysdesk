import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ImagePlus,
  Lock,
  Monitor,
  Settings,
  Shield,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type { BrandingConfig } from '@aysdesk/shared';
import { DEFAULT_BRANDING } from '@aysdesk/shared';

interface Props {
  defaultServerUrl: string;
  defaultPublicKey: string;
  hasTemplateExe: boolean;
}

const PRESET_COLORS = ['#0A84FF', '#5E5CE6', '#30D158', '#FF453A', '#FF9F0A', '#BF5AF2', '#64D2FF'];

export const CustomBuilderTab: React.FC<Props> = ({
  defaultServerUrl,
  defaultPublicKey,
  hasTemplateExe,
}) => {
  const [config, setConfig] = useState<BrandingConfig>({
    ...DEFAULT_BRANDING,
    serverUrl: defaultServerUrl,
    serverPublicKey: defaultPublicKey,
  });
  const [ipText, setIpText] = useState('');
  const [building, setBuilding] = useState(false);
  const [buildResult, setBuildResult] = useState<string | null>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      // Hangi format yüklenirse yüklensin (PNG/JPG/SVG/WebP) 256x256 PNG'ye çevir ki Windows .exe ikonu %100 değişsin
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, 256, 256);
          const ratio = Math.min(256 / img.width, 256 / img.height);
          const w = img.width * ratio;
          const h = img.height * ratio;
          ctx.drawImage(img, (256 - w) / 2, (256 - h) / 2, w, h);
          setConfig((prev) => ({ ...prev, logoDataUrl: canvas.toDataURL('image/png') }));
        } else {
          setConfig((prev) => ({ ...prev, logoDataUrl: rawUrl }));
        }
      };
      img.onerror = () => setConfig((prev) => ({ ...prev, logoDataUrl: rawUrl }));
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const computeSafeExeBase = () => {
    const trMap: Record<string, string> = {
      ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U',
    };
    const effectiveName =
      config.appName.trim() && config.appName.trim() !== 'AysDesk'
        ? config.appName.trim()
        : config.companyName.trim() && config.companyName.trim() !== 'Alaca Yazılım'
          ? config.companyName.trim()
          : config.appName.trim() || 'AysDeskCustom';
    return (
      effectiveName
        .split('')
        .map((c) => trMap[c] || c)
        .join('')
        .replace(/[^a-zA-Z0-9_-]+/g, '')
        .slice(0, 40) || 'AysDeskCustom'
    );
  };

  const handleBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuilding(true);
    setBuildResult(null);

    try {
      const effectiveAppName =
        config.appName.trim() && config.appName.trim() !== 'AysDesk'
          ? config.appName.trim()
          : config.companyName.trim() && config.companyName.trim() !== 'Alaca Yazılım'
            ? config.companyName.trim()
            : config.appName.trim() || 'AysDesk';

      const payload: BrandingConfig = {
        ...config,
        appName: effectiveAppName,
        ipWhitelist: ipText
          .split(/[\n,]/)
          .map((s) => s.trim())
          .filter(Boolean),
      };

      const res = await fetch('/api/build-custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const mode = res.headers.get('X-AysDesk-Build-Mode') || 'config';
      const headerName = res.headers.get('X-AysDesk-Filename');
      const blob = await res.blob();
      const safeName = computeSafeExeBase();
      const filename = headerName || (mode === 'exe' ? `${safeName}.exe` : `${safeName}.aysdesk.json`);

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setBuildResult(
        mode === 'exe'
          ? `${filename} başarıyla üretildi ve indirildi!`
          : `${filename} indirildi! (Masaüstü .exe şablonu build edildiğinde doğrudan tek .exe olarak inecektir.)`,
      );
    } catch {
      setBuildResult('Oluşturma sırasında bir hata oluştu.');
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="text-center max-w-2xl mx-auto">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] px-3.5 py-1 text-xs font-medium text-[#64D2FF] border border-black/[0.07] dark:border-white/[0.08] mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          White-Label Custom Builder
        </span>
        <h1 className="text-4xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
          Kendi markanızla özel istemci oluşturun.
        </h1>
        <p className="mt-2.5 text-base text-[#6E6E73] dark:text-[#A1A1A6]">
          Logo, uygulama adı, sunucu IP&apos;si ve güvenlik kurallarını belirleyin; saniyeler içinde
          firmanıza özel kurulumsuz `.exe` paketini indirin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Sol Form */}
        <form onSubmit={handleBuild} className="lg:col-span-7 apple-card p-7 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-3.5">1. Marka & Görünüm</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Uygulama Adı
                </label>
                <input
                  value={config.appName}
                  onChange={(e) => setConfig({ ...config, appName: e.target.value })}
                  placeholder="Örn: FirmaDesk"
                  className="w-full apple-input px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Firma / Kurum Adı
                </label>
                <input
                  value={config.companyName}
                  onChange={(e) => setConfig({ ...config, companyName: e.target.value })}
                  placeholder="Örn: Alaca Holding"
                  className="w-full apple-input px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Logo Yükle (PNG / SVG)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-black/[0.04] dark:bg-white/[0.05] hover:bg-white/[0.09] px-4 py-2.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer transition">
                  <ImagePlus className="w-4 h-4 text-[#0A84FF]" />
                  {config.logoDataUrl ? 'Logoyu Değiştir' : 'Dosya Seç'}
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Vurgu Rengi
                </label>
                <div className="flex items-center gap-2">
                  {PRESET_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setConfig({ ...config, accentColor: c })}
                      style={{ backgroundColor: c }}
                      className={`h-7 w-7 rounded-full transition ${
                        config.accentColor === c ? 'ring-2 ring-offset-2 ring-offset-[#18181E] ring-white scale-110' : ''
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={config.accentColor}
                    onChange={(e) => setConfig({ ...config, accentColor: e.target.value })}
                    className="h-7 w-7 rounded-full overflow-hidden border-0 cursor-pointer bg-transparent"
                  />
                </div>
              </div>
            </div>
          </div>

          <hr className="border-black/[0.07] dark:border-white/[0.08]" />

          <div>
            <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-3.5">
              2. Sunucu Adresi & Güvenlik
            </h3>
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Sunucu Adresi (IP / Domain)
                </label>
                <input
                  value={config.serverUrl}
                  onChange={(e) => setConfig({ ...config, serverUrl: e.target.value })}
                  placeholder="ws://192.168.1.10:8787 veya wss://desk.firmaniz.com"
                  className="w-full apple-input px-3.5 py-2.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Sunucu Public Key <span className="text-[#8E8E93]">(Opsiyonel ama önerilir)</span>
                </label>
                <input
                  value={config.serverPublicKey}
                  onChange={(e) => setConfig({ ...config, serverPublicKey: e.target.value })}
                  placeholder="AYSDESK-PUB-..."
                  className="w-full apple-input px-3.5 py-2.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  İzinli IP Aralıkları / Whitelist (virgül veya satır ile)
                </label>
                <textarea
                  rows={2}
                  value={ipText}
                  onChange={(e) => setIpText(e.target.value)}
                  placeholder="Örn: 192.168.1.0/24, 10.0.0.5 (Boş bırakılırsa herkese açık)"
                  className="w-full apple-input px-3.5 py-2.5 text-xs font-mono"
                />
              </div>
            </div>

            <div className="mt-4 space-y-2.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.06] p-4">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <span className="text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Sunucu ayarlarını kilitle
                  </span>
                  <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                    Aktif edilirse kullanıcı Ayarlar&apos;dan sunucu IP&apos;sini değiştiremez.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.lockServerConfig}
                  onChange={(e) => setConfig({ ...config, lockServerConfig: e.target.checked })}
                  className="h-4 w-4 accent-[#0A84FF]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer pt-2.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                <div>
                  <span className="text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Sadece Yerel Ağ (LAN-Only)
                  </span>
                  <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                    Dış internetten gelen tüm bağlantıları otomatik engeller.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.lanOnlyMode}
                  onChange={(e) => setConfig({ ...config, lanOnlyMode: e.target.checked })}
                  className="h-4 w-4 accent-[#0A84FF]"
                />
              </label>
            </div>
          </div>

          {buildResult && (
            <div className="flex items-center gap-2 rounded-2xl bg-[#30D158]/15 border border-[#30D158]/25 text-[#30D158] px-4 py-3 text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {buildResult}
            </div>
          )}

          <button
            type="submit"
            disabled={building}
            style={{ backgroundColor: config.accentColor }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full text-white py-3.5 text-sm font-medium shadow-sm hover:opacity-95 transition active:scale-[0.99]"
          >
            <Download className="w-4 h-4" />
            {building
              ? 'Oluşturuluyor...'
              : hasTemplateExe
                ? `${computeSafeExeBase()}.exe Oluştur ve İndir`
                : `${computeSafeExeBase()} Özel Paketini İndir`}
          </button>
        </form>

        {/* Sağ Canlı Önizleme (Apple Dark Pencere Mockup) */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Canlı Masaüstü Önizlemesi
            </span>
            <span className="text-[11px] text-[#8E8E93]">Birebir görünüm</span>
          </div>

          <div className="rounded-[24px] bg-[#16161B] border border-white/10 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-black/[0.03] dark:bg-white/[0.04] border-b border-black/[0.06] dark:border-white/[0.07]">
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-[#FF5F56]" />
                <span className="h-3 w-3 rounded-full bg-[#FFBD2E]" />
                <span className="h-3 w-3 rounded-full bg-[#27C93F]" />
              </div>
              <div className="flex items-center gap-2">
                {config.logoDataUrl ? (
                  <img
                    src={config.logoDataUrl}
                    alt="logo"
                    className="h-4 w-4 rounded object-contain"
                  />
                ) : (
                  <img
                    src="/alaca-logo.svg"
                    alt="Alaca"
                    className="alaca-logo-adaptive h-4 w-4 object-contain"
                  />
                )}
                <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {config.appName || 'AysDesk'}
                </span>
              </div>
              <Settings className="w-3.5 h-3.5 text-[#8E8E93]" />
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                    Bu Cihazın Kodu
                  </p>
                  <p className="text-3xl font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">
                    482 910 334
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 text-[#30D158] px-2.5 py-0.5 text-[11px] font-medium">
                    <Wifi className="w-3 h-3" /> Bağlı
                  </span>
                  {config.lockServerConfig && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#8E8E93]">
                      <Lock className="w-2.5 h-2.5" /> Sunucu Kilitli
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] p-4 space-y-2.5">
                <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                  Uzak Masaüstüne Bağlan
                </span>
                <div className="flex gap-2">
                  <div className="flex-1 rounded-xl bg-black/35 px-3 py-2 text-xs text-[#8E8E93] flex items-center gap-2 border border-black/[0.06] dark:border-white/[0.07]">
                    <Monitor className="w-3.5 h-3.5" />
                    9 haneli adres girin...
                  </div>
                  <span
                    style={{ backgroundColor: config.accentColor }}
                    className="rounded-xl px-4 py-2 text-xs font-medium text-white"
                  >
                    Bağlan
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5 flex items-center justify-between text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Shield className="w-3.5 h-3.5 text-[#30D158] shrink-0" />
                  <span className="font-mono truncate">{config.serverUrl || 'ws://localhost:8787'}</span>
                </span>
                {config.lanOnlyMode && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium shrink-0 ml-2">
                    LAN-Only
                  </span>
                )}
              </div>

              <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between text-[11px] text-[#8E8E93]">
                <span>{config.companyName || 'Kurumsal Sürüm'}</span>
                <span className="font-medium text-[#6E6E73] dark:text-[#A1A1A6]">{config.poweredByText}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

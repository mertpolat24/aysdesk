import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Github,
  Server,
  Shield,
  Sliders,
  Terminal,
} from 'lucide-react';

interface Props {
  serverStatus: {
    publicKey: string;
    githubRepoUrl: string;
    hasTemplateExe: boolean;
  } | null;
  onGoCustomBuilder: () => void;
}

export const DownloadSelfHostTab: React.FC<Props> = ({ serverStatus, onGoCustomBuilder }) => {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(key);
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const githubUrl = serverStatus?.githubRepoUrl || 'https://github.com/mertpolat24/aysdesk';
  const dockerCmd = `git clone ${githubUrl}.git && cd aysdesk/deploy && docker compose up -d`;
  const winServerCmd = `aysdesk-server.exe  # Signaling: 8787 | Şifreli Admin Paneli: 8788`;

  return (
    <div className="space-y-8">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="text-4xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
          İster hemen kullanın, ister kendi sunucunuza kurun.
        </h1>
        <p className="mt-3 text-base text-[#6E6E73] dark:text-[#A1A1A6]">
          AysDesk tamamen açık kaynaktır. Alaca Yazılım sunucularıyla saniyeler içinde başlayabilir
          veya kendi kapalı kurumsal ağınıza kurabilirsiniz.
        </p>
      </div>

      {/* 3 Ana Kart */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Standart AysDesk */}
        <div className="apple-card p-7 flex flex-col justify-between">
          <div>
            <div className="h-11 w-11 rounded-2xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center mb-5">
              <Download className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Standart AysDesk</h2>
            <p className="mt-2 text-sm text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              AysDesk sunucularına hazır bağlı gelir. İndirin, çift tıklayın ve 9 haneli kodunuzla
              hemen uzak destek alın veya verin.
            </p>
          </div>
          <div className="mt-7 space-y-2.5">
            <a
              href="/api/download/standard"
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white py-3 text-sm font-medium transition"
            >
              <Download className="w-4 h-4" />
              {serverStatus?.hasTemplateExe ? 'AysDesk.exe İndir' : 'AysDesk Paketi İndir'}
            </a>
            <p className="text-[11px] text-center text-[#8E8E93]">
              Windows 10/11 · Kurulumsuz (Portable) + Servis Modu
            </p>
          </div>
        </div>

        {/* Custom Exe */}
        <div className="apple-card p-7 flex flex-col justify-between ring-1 ring-[#0A84FF]/35">
          <div>
            <div className="h-11 w-11 rounded-2xl bg-[#5E5CE6]/20 text-[#8F8DFF] flex items-center justify-center mb-5">
              <Sliders className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Özel Marka (.exe)</h2>
            <p className="mt-2 text-sm text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Kendi logonuzu, firma adınızı, kendi sunucu IP adresinizi ve güvenlik kurallarınızı
              içine gömüp saniyeler içinde özel istemcinizi oluşturun.
            </p>
          </div>
          <div className="mt-7 space-y-2.5">
            <button
              onClick={onGoCustomBuilder}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1D1D1F] text-white hover:bg-[#333336] dark:bg-white dark:text-[#1D1D1F] dark:hover:bg-white/90 py-3 text-sm font-medium transition"
            >
              <Sliders className="w-4 h-4" />
              Custom Exe Oluşturucu
            </button>
            <p className="text-[11px] text-center text-[#8E8E93]">
              Ayarlardan IP değiştirilebilir veya kurumsal kilitlenebilir
            </p>
          </div>
        </div>

        {/* GitHub Self-Host */}
        <div className="apple-card p-7 flex flex-col justify-between">
          <div>
            <div className="h-11 w-11 rounded-2xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center mb-5">
              <Github className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Kendi Sunucunu Kur</h2>
            <p className="mt-2 text-sm text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Açık kaynak AysDesk Server&apos;ı GitHub&apos;dan indirin; kendi Windows/Linux sunucunuza
              kurun, sadece belirlediğiniz IP&apos;lere açıp dış dünyaya kapatın.
            </p>
          </div>
          <div className="mt-7 space-y-2.5">
            <a
              href={`${githubUrl}/releases`}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-[#F5F5F7] py-3 text-sm font-medium transition"
            >
              <Github className="w-4 h-4" />
              GitHub&apos;dan Sunucu İndir
              <ExternalLink className="w-3.5 h-3.5 text-[#8E8E93]" />
            </a>
            <p className="text-[11px] text-center text-[#8E8E93]">
              Windows .exe · Linux Binary · Docker Compose
            </p>
          </div>
        </div>
      </div>

      {/* Self-Host Adım Adım Rehber */}
      <div className="apple-card p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div>
            <h3 className="text-xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
              <Server className="w-5 h-5 text-[#0A84FF]" />
              Kendi Sunucunuza Kurulum (Self-Host Akışı)
            </h3>
            <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
              3 adımda tamamen firmanıza ait, izole uzak masaüstü altyapısı kurun.
            </p>
          </div>
          {serverStatus?.publicKey && (
            <button
              onClick={() => copyText('pub', serverStatus.publicKey)}
              className="inline-flex items-center gap-2 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.07] dark:hover:bg-white/[0.13] border border-white/10 px-4 py-2 text-xs font-mono text-[#1D1D1F] dark:text-[#F5F5F7] transition"
              title="Aktif sunucunun Public Key değeri"
            >
              <Shield className="w-3.5 h-3.5 text-[#30D158]" />
              <span className="truncate max-w-[200px]">{serverStatus.publicKey}</span>
              {copiedCmd === 'pub' ? <Check className="w-3.5 h-3.5 text-[#30D158]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
          <div className="space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF] text-white text-xs font-semibold">
              1
            </span>
            <h4 className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Sunucuyu İndir & Başlat</h4>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              GitHub Releases&apos;tan Windows sunucu `.exe` veya Docker paketini indirip sunucunuzda
              çalıştırın. Sunucu ilk açılışta benzersiz bir <b className="text-white">Public Key</b> üretir.
            </p>
          </div>
          <div className="space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF] text-white text-xs font-semibold">
              2
            </span>
            <h4 className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Custom Exe&apos;ye IP&apos;ni Göm</h4>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Custom Exe Oluşturucu sekmesine sunucu IP adresinizi (örn. <code className="text-[#64D2FF]">ws://192.168.1.10:8787</code>),
              Public Key&apos;inizi ve logonuzu girip özel `.exe` dosyanızı indirin.
            </p>
          </div>
          <div className="space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF] text-white text-xs font-semibold">
              3
            </span>
            <h4 className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Dağıt & İstersen IP&apos;yi Değiştir</h4>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Çalışanlar `.exe`&apos;yi açtığında doğrudan sizin sunucunuza bağlanır. Kilitli mod
              seçilmediyse uygulama içi <b className="text-white">Ayarlar</b> menüsünden sunucu IP&apos;si sonradan da güncellenebilir.
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-black/55 border border-black/[0.07] dark:border-white/[0.08] text-white p-4">
            <div className="flex items-center justify-between text-xs text-white/60 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" /> Docker Compose (Linux / Sunucu)
              </span>
              <button
                onClick={() => copyText('docker', dockerCmd)}
                className="hover:text-white transition"
              >
                {copiedCmd === 'docker' ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <code className="text-xs font-mono text-[#64D2FF] break-all">{dockerCmd}</code>
          </div>

          <div className="rounded-2xl bg-black/55 border border-black/[0.07] dark:border-white/[0.08] text-white p-4">
            <div className="flex items-center justify-between text-xs text-white/60 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" /> Windows Sunucu (.exe)
              </span>
              <button
                onClick={() => copyText('win', winServerCmd)}
                className="hover:text-white transition"
              >
                {copiedCmd === 'win' ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <code className="text-xs font-mono text-[#30D158] break-all">{winServerCmd}</code>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Github,
  Server,
  ShieldCheck,
  Sliders,
  Terminal,
} from 'lucide-react';

interface Props {
  serverStatus: {
    publicKey: string;
    githubRepoUrl: string;
    hasTemplateExe: boolean;
    latestVersion?: string;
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
  const winServerCmd = `aysdesk-server.exe  # İstemci Portu: 8787 | Yönetim Paneli: 8788`;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#30D158]/15 text-[#30D158] px-3 py-1 text-xs font-semibold mb-3">
            <Server className="w-3.5 h-3.5" />
            <span>Self-Host Sunucu</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            Kendi Sunucunuza Kurun
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#6E6E73] dark:text-[#A1A1A6]">
            AysDesk Server&apos;ı şirket içi ağınıza veya kendi sunucunuza kurarak tüm bağlantıları
            kendi altyapınızda yönetebilirsiniz.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/docs/aysdesk-sunucu-kurulum.pdf"
            download="AysDesk-Sunucu-Kurulum-Kilavuzu.pdf"
            className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-sm transition"
          >
            <FileText className="w-4 h-4" />
            <span>Detaylı Kılavuz (PDF İndir)</span>
          </a>
          <a
            href={`${githubUrl}/releases`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-[#F5F5F7] px-5 py-2.5 text-xs sm:text-sm font-semibold transition"
          >
            <Github className="w-4 h-4" />
            <span>Sunucu Sürümleri</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-60" />
          </a>
        </div>
      </div>

      {/* Basit Hızlı Kurulum (Ekranda Özet) */}
      <div className="apple-card p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div>
            <h2 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Hızlı Kurulum Özeti
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">
              3 temel adımda kendi sunucunuzu devreye alın. Detaylı yapılandırma için PDF kılavuzunu indirebilirsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoCustomBuilder}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] text-white hover:bg-[#333336] dark:bg-white dark:text-[#1D1D1F] dark:hover:bg-white/90 px-4 py-2 text-xs font-semibold transition"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Özel Marka Oluşturucu</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF] text-white text-xs font-semibold">
              1
            </span>
            <h3 className="font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">
              Sunucu Paketini Başlatın
            </h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              GitHub Releases&apos;tan <code>aysdesk-server.exe</code> dosyasını indirin veya Docker
              Compose ile Linux sunucuda başlatın.
            </p>
          </div>

          <div className="space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF] text-white text-xs font-semibold">
              2
            </span>
            <h3 className="font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">
              Yönetim Panelinden Güvenliği Ayarlayın
            </h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Tarayıcıdan <code>:8788</code> portuna girip IP kısıtlaması veya yalnızca yerel ağ modunu
              yapılandırın; ilk açılış şifresi konsolda yazar.
            </p>
          </div>

          <div className="space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF] text-white text-xs font-semibold">
              3
            </span>
            <h3 className="font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">
              Özel Marka ile Dağıtın
            </h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Özel Marka sayfasına sunucu adresinizi ve logonuzu girip tek dosya istemcinizi indirin.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#111217] border border-white/10 text-white p-4">
            <div className="flex items-center justify-between text-xs text-white/60 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" /> Docker Compose (Linux)
              </span>
              <button
                type="button"
                onClick={() => copyText('docker', dockerCmd)}
                className="inline-flex items-center gap-1 hover:text-white transition"
              >
                {copiedCmd === 'docker' ? <Check className="w-3 h-3 text-[#30D158]" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCmd === 'docker' ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>
            </div>
            <code className="text-xs font-mono text-[#64D2FF] break-all">{dockerCmd}</code>
          </div>

          <div className="rounded-2xl bg-[#111217] border border-white/10 text-white p-4">
            <div className="flex items-center justify-between text-xs text-white/60 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" /> Windows Sunucu (.exe)
              </span>
              <button
                type="button"
                onClick={() => copyText('win', winServerCmd)}
                className="inline-flex items-center gap-1 hover:text-white transition"
              >
                {copiedCmd === 'win' ? <Check className="w-3 h-3 text-[#30D158]" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCmd === 'win' ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>
            </div>
            <code className="text-xs font-mono text-[#30D158] break-all">{winServerCmd}</code>
          </div>
        </div>
      </div>

      {/* Port ve Teknik Özet */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="apple-card p-5 space-y-1.5">
          <div className="text-xs font-semibold text-[#0A84FF]">Port 8787</div>
          <div className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">İstemci & Web Portal</div>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
            Masaüstü ve tarayıcı bağlantılarının bağlandığı ana servis portu.
          </p>
        </div>

        <div className="apple-card p-5 space-y-1.5">
          <div className="text-xs font-semibold text-[#5856D6] dark:text-[#A5A4FF]">Port 8788</div>
          <div className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">Sunucu Yönetim Paneli</div>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
            Şifre korumalı izleme, oturum kesme ve IP izin yönetimi ekranı.
          </p>
        </div>

        <div className="apple-card p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#30D158]">
              <ShieldCheck className="w-4 h-4" />
              <span>Detaylı Dokümantasyon</span>
            </div>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
              HTTPS/Nginx ters proxy, TURN yapılandırması, ortam değişkenleri ve güvenlik rehberi PDF&apos;te yer alır.
            </p>
          </div>
          <a
            href="/docs/aysdesk-sunucu-kurulum.pdf"
            download="AysDesk-Sunucu-Kurulum-Kilavuzu.pdf"
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white py-2 px-4 text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF İndir</span>
          </a>
        </div>
      </div>
    </div>
  );
};

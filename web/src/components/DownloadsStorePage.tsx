import React, { useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  Monitor,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react';

interface DownloadsStorePageProps {
  latestVersion?: string;
  githubRepoUrl?: string;
  onNavigate: (path: string) => void;
}

type CategoryFilter = 'all' | 'desktop' | 'enterprise' | 'docs';

export const DownloadsStorePage: React.FC<DownloadsStorePageProps> = ({
  latestVersion,
  githubRepoUrl,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const versionLabel = latestVersion ? `v${latestVersion}` : 'Güncel Sürüm';
  const repoUrl = githubRepoUrl || 'https://github.com/mertpolat24/aysdesk';
  const serverExeUrl = `${repoUrl}/releases/latest/download/aysdesk-server.exe`;

  const items = [
    {
      id: 'aysdesk',
      category: 'desktop' as const,
      badge: 'Ücretsiz · Masaüstü',
      title: 'AysDesk',
      subtitle: 'Standart Uzak Masaüstü İstemcisi',
      description:
        'Kurulum gerektirmeyen tek dosya ile saniyeler içinde uzak bilgisayarlara bağlanın veya destek alın.',
      platform: 'Windows 10 / 11 (64-bit)',
      fileLabel: 'AysDesk.exe',
      version: versionLabel,
      accent: '#0A84FF',
      icon: Monitor,
      downloadHref: '/api/download/standard',
      downloadFilename: 'AysDesk.exe',
      detailPath: '/aysdesk',
      ctaLabel: 'İndir (.exe)',
    },
    {
      id: 'aysdesk-pro',
      category: 'enterprise' as const,
      badge: 'Kurumsal Destek',
      title: 'AysDesk Professional',
      subtitle: 'BT & Teknik Destek Sürümü',
      description:
        'Müşteri klasörleri, ekip rolleri, şifreli/onaylı bağlantı akışı ve ERP entegrasyonu için profesyonel istemci.',
      platform: 'Windows 10 / 11 (64-bit)',
      fileLabel: 'AysDeskPro.exe',
      version: versionLabel,
      accent: '#5856D6',
      icon: ShieldCheck,
      downloadHref: '/api/download/pro',
      downloadFilename: 'AysDeskPro.exe',
      detailPath: '/pro',
      ctaLabel: 'Pro İndir (.exe)',
    },
    {
      id: 'custom-builder',
      category: 'enterprise' as const,
      badge: 'Marka Stüdyosu',
      title: 'Özel Marka (Custom EXE)',
      subtitle: 'Firmanıza Özel Üretilen İstemci',
      description:
        'Kendi şirket logonuz, renkleriniz ve kilitli sunucu ayarlarınızla müşterilerinize hazır özel EXE oluşturun.',
      platform: 'Web Üzerinden Anında Derleme',
      fileLabel: 'KurumsalMarka.exe',
      version: 'Özel Yapı',
      accent: '#5E5CE6',
      icon: Sliders,
      detailPath: '/custom',
      ctaLabel: 'EXE Oluştur',
    },
    {
      id: 'server',
      category: 'enterprise' as const,
      badge: 'Self-Host Altyapı',
      title: 'AysDesk Server',
      subtitle: 'Kendi Sunucunuzda Barındırın',
      description:
        'Signaling, WebRTC relay ve kurumsal yönetim API katmanını kendi Windows veya Linux/Docker sunucunuza kurun.',
      platform: 'Windows Server & Linux Docker',
      fileLabel: 'aysdesk-server.exe',
      version: versionLabel,
      accent: '#30D158',
      icon: Server,
      downloadHref: serverExeUrl,
      externalDownload: true,
      detailPath: '/server',
      ctaLabel: 'Sunucuyu İndir',
    },
    {
      id: 'server-docs',
      category: 'docs' as const,
      badge: 'Teknik Doküman',
      title: 'Sunucu Kurulum Kılavuzu',
      subtitle: 'Adım Adım Altyapı & Reverse Proxy Rehberi',
      description:
        'Docker Compose, Caddy/Nginx SSL, TURN/STUN yapılandırması ve güvenlik ayarlarını içeren resmi PDF kılavuz.',
      platform: 'PDF Dokümantasyonu',
      fileLabel: 'AysDesk-Sunucu-Kurulum-Kilavuzu.pdf',
      version: 'PDF Rehber',
      accent: '#FF9500',
      icon: FileText,
      downloadHref: '/docs/aysdesk-sunucu-kurulum.pdf',
      downloadFilename: 'AysDesk-Sunucu-Kurulum-Kilavuzu.pdf',
      detailPath: '/server',
      ctaLabel: 'PDF İndir',
    },
  ];

  const visibleItems =
    filter === 'all' ? items : items.filter((item) => item.category === filter);

  return (
    <div className="space-y-10 pb-12">
      {/* Üst Mağaza Başlığı */}
      <section className="pt-2 flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-black/[0.07] dark:border-white/[0.08] pb-8">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF]/12 border border-[#0A84FF]/25 text-[#0A84FF] px-3.5 py-1 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AysDesk İndirme Mağazası</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F] dark:text-white">
            Tüm Uygulamalar &amp; Paketler
          </h1>
          <p className="text-sm sm:text-base text-[#6E6E73] dark:text-[#A1A1A6]">
            Masaüstü istemcileri, kurumsal destek sürümleri, kendi sunucu paketleriniz ve kurulum
            dokümanlarını tek mağazadan güvenle indirin.
          </p>
        </div>

        {/* Kategori Filtreleri */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', 'Tümü'],
              ['desktop', 'Masaüstü'],
              ['enterprise', 'Kurumsal & Sunucu'],
              ['docs', 'Doküman'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                filter === key
                  ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-[#1D1D1F] shadow-sm'
                  : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Store Kart Izgarası */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className="apple-card p-6 flex flex-col justify-between gap-6 hover:border-black/15 dark:hover:border-white/20 transition"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 border border-black/[0.06] dark:border-white/10"
                    style={{ backgroundColor: `${item.accent}18`, color: item.accent }}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: `${item.accent}18`, color: item.accent }}
                    >
                      {item.badge}
                    </span>
                    <span className="text-[11px] font-mono text-[#86868B] dark:text-[#8E8E93]">
                      {item.version}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-[#1D1D1F] dark:text-white leading-snug">
                    {item.title}
                  </h2>
                  <div className="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                    {item.subtitle}
                  </div>
                  <p className="text-xs text-[#6E6E73] dark:text-[#8E8E93] leading-relaxed pt-1">
                    {item.description}
                  </p>
                </div>

                <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#86868B]">Platform</span>
                    <span className="font-medium text-[#1D1D1F] dark:text-[#E5E5EA] truncate">
                      {item.platform}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#86868B]">Paket</span>
                    <code className="font-mono font-semibold text-[#1D1D1F] dark:text-white truncate">
                      {item.fileLabel}
                    </code>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                {item.downloadHref ? (
                  <a
                    href={item.downloadHref}
                    download={item.downloadFilename}
                    target={item.externalDownload ? '_blank' : undefined}
                    rel={item.externalDownload ? 'noopener noreferrer' : undefined}
                    style={{ backgroundColor: item.accent }}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl text-white px-4 py-2.5 text-xs font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>{item.ctaLabel}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.detailPath)}
                    style={{ backgroundColor: item.accent }}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl text-white px-4 py-2.5 text-xs font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition"
                  >
                    <Sliders className="w-4 h-4" />
                    <span>{item.ctaLabel}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate(item.detailPath)}
                  className="inline-flex items-center gap-1 rounded-xl border border-black/10 dark:border-white/15 px-3.5 py-2.5 text-xs font-semibold text-[#1D1D1F] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition shrink-0"
                >
                  <span>İncele</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Kurumsal Güvence & Doğrudan Web Alternatifi */}
      <section className="apple-card p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#1D1D1F] dark:text-white">
              Kurulumsuz hemen bağlanmak mı istiyorsunuz?
            </div>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
              Herhangi bir EXE indirmeden tarayıcı üzerinden 9 haneli kodla uzak bilgisayara
              bağlanabilirsiniz.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/connect')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] px-4 py-2.5 text-xs font-semibold text-[#1D1D1F] dark:text-white transition shrink-0"
        >
          <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
          <span>Web Bağlantısını Aç</span>
        </button>
      </section>
    </div>
  );
};

import React from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Folder,
  FolderKanban,
  KeyRound,
  Lock,
  Monitor,
  MousePointer2,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wifi,
  Zap,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-20 sm:space-y-28 pb-10">
      {/* 1. BÖLÜM: ANYDESK TARZI FERAH HERO + GERÇEK UYGULAMA EKRANI GÖRSELİ */}
      <section className="pt-4 sm:pt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Sol Metin & CTA */}
        <div className="lg:col-span-6 space-y-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF]/10 border border-[#0A84FF]/20 text-[#0A84FF] px-4 py-1.5 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Kurulumsuz · Hızlı · Güvenli Uzak Masaüstü</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] leading-[1.08]">
            Uzak masaüstüne{' '}
            <span className="text-[#0A84FF]">saniyeler içinde</span> bağlanın.
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-xl">
            Kurulum beklemeden tek uygulamayla bilgisayarlara bağlanın, dosya aktarın,
            müşterilerinizi klasörleyin veya tüm sistemi kendi sunucunuzda barındırın.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <a
              href="/api/download/standard"
              className="inline-flex items-center gap-2.5 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-8 py-4 text-sm sm:text-base font-semibold shadow-xl shadow-[#0A84FF]/25 transition active:scale-95"
            >
              <Download className="w-5 h-5" />
              <span>Ücretsiz İndir</span>
            </a>

            <button
              type="button"
              onClick={() => onNavigate('/baglan')}
              className="inline-flex items-center gap-2 rounded-full bg-white dark:bg-white/[0.08] hover:bg-black/[0.04] dark:hover:bg-white/[0.14] border border-black/10 dark:border-white/15 text-[#1D1D1F] dark:text-white px-6 py-4 text-sm font-semibold shadow-sm transition"
            >
              <Monitor className="w-4 h-4 text-[#0A84FF]" />
              <span>Tarayıcıdan Bağlan</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-2 text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
              Windows 10 / 11 uyumlu
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
              Kurulum gerekmez
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
              Şifreli bağlantı
            </span>
          </div>
        </div>

        {/* Sağ Taraf: AysDesk Uygulaması & Uzak Ekran İnteraktif Vitrin Görseli */}
        <div className="lg:col-span-6 relative">
          <div className="relative mx-auto max-w-xl">
            {/* Arka Plan Parlama */}
            <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-tr from-[#0A84FF]/20 via-[#5856D6]/15 to-[#30D158]/15 blur-2xl pointer-events-none" />

            {/* Ana Uygulama Penceresi Mockup */}
            <div className="relative rounded-3xl bg-white/95 dark:bg-[#15161E]/95 border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden backdrop-blur-xl">
              {/* Pencere Başlık Çubuğu */}
              <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between bg-black/[0.02] dark:bg-white/[0.03]">
                <div className="flex items-center gap-2.5">
                  <div className="h-7 w-7 rounded-lg bg-[#0A84FF]/12 p-1 flex items-center justify-center">
                    <img src="/alaca-logo.svg" alt="" className="alaca-logo-adaptive h-full w-full object-contain" />
                  </div>
                  <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">AysDesk</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#30D158]/15 text-[#1f9d45] dark:text-[#30D158] px-2.5 py-0.5 text-[11px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] animate-pulse" />
                    Çevrimiçi
                  </span>
                  <div className="flex gap-1.5 ml-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-black/15 dark:bg-white/20" />
                    <span className="w-2.5 h-2.5 rounded-full bg-black/15 dark:bg-white/20" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FF453A]/75" />
                  </div>
                </div>
              </div>

              {/* Pencere İçi 2 Kart + Önizleme */}
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.05] p-4 space-y-2.5 border border-black/[0.04] dark:border-white/[0.06]">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                      <span>Bu Cihazın Adresi</span>
                      <Wifi className="w-3.5 h-3.5 text-[#30D158]" />
                    </div>
                    <div className="text-2xl font-bold tracking-tight tabular-nums text-[#1D1D1F] dark:text-white">
                      482 910 334
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-white/10 px-2.5 py-1 text-[10px] font-medium text-[#6E6E73] dark:text-white/80">
                      <Copy className="w-3 h-3" /> Kopyala
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.05] p-4 space-y-2.5 border border-black/[0.04] dark:border-white/[0.06]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                      Uzak Masaüstüne Bağlan
                    </div>
                    <div className="rounded-xl bg-white dark:bg-[#0D0E14] border border-black/10 dark:border-white/15 px-3 py-2 text-sm font-mono font-semibold text-[#1D1D1F] dark:text-white tabular-nums">
                      719 304 825
                    </div>
                    <div className="w-full rounded-full bg-[#0A84FF] text-white text-center py-1.5 text-xs font-semibold">
                      Bağlan
                    </div>
                  </div>
                </div>

                {/* Simüle Edilmiş Canlı Uzak Ekran Görüntüsü */}
                <div className="relative rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#17203A] to-[#1E1B4B] p-4 border border-white/10 overflow-hidden">
                  <div className="flex items-center justify-between text-[10px] text-white/75 mb-3">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span className="w-2 h-2 rounded-full bg-[#30D158]" />
                      Muhasebe Ana Bilgisayar
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 tabular-nums">18 ms</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="col-span-2 rounded-xl bg-white/[0.08] border border-white/10 p-3 space-y-2">
                      <div className="h-2.5 w-24 rounded-full bg-white/30" />
                      <div className="h-2 w-full rounded-full bg-white/15" />
                      <div className="h-2 w-4/5 rounded-full bg-white/15" />
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="h-8 rounded-lg bg-[#0A84FF]/30 border border-[#0A84FF]/40" />
                        <div className="h-8 rounded-lg bg-[#30D158]/25 border border-[#30D158]/35" />
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.06] border border-white/10 p-2.5 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="h-2 w-12 rounded-full bg-white/30" />
                        <div className="h-2 w-10 rounded-full bg-white/15" />
                      </div>
                      <div className="inline-flex items-center gap-1 text-[10px] text-[#64D2FF]">
                        <FileUp className="w-3 h-3" /> Dosya
                      </div>
                    </div>
                  </div>

                  {/* Yüzen İmleç & Etiket */}
                  <div className="absolute right-16 bottom-6 flex items-center gap-1.5 pointer-events-none">
                    <MousePointer2 className="w-5 h-5 text-[#0A84FF] fill-[#0A84FF] drop-shadow-lg" />
                    <span className="rounded-full bg-[#0A84FF] text-white px-2.5 py-0.5 text-[10px] font-semibold shadow-lg">
                      Mert Polat
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Yüzen Mini Güvenlik Kartı */}
            <div className="hidden sm:flex items-center gap-2.5 rounded-2xl bg-white dark:bg-[#1E202B] border border-black/10 dark:border-white/15 px-4 py-2.5 shadow-xl absolute -bottom-5 -left-6">
              <div className="h-8 w-8 rounded-xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#1D1D1F] dark:text-white">Şifreli Erişim</div>
                <div className="text-[10px] text-[#6E6E73] dark:text-[#8E8E93]">Onay & parola korumalı</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. BÖLÜM: FERAH ÖZELLİK VİTRİNİ (GÖRSELLİ BÖLÜMLER) */}
      <section className="space-y-16 sm:space-y-24">
        {/* Vitrin 1: AysDesk Professional */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          <div className="lg:col-span-6 order-2 lg:order-1">
            <div className="apple-card p-5 sm:p-6 space-y-3 border border-black/10 dark:border-white/10">
              <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-[#5856D6] text-white flex items-center justify-center">
                    <FolderKanban className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-[#1D1D1F] dark:text-white">AysDesk Professional</span>
                </div>
                <span className="text-[11px] font-medium text-[#30D158]">14 Çevrimiçi</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center gap-2 rounded-lg bg-[#5856D6] text-white px-2.5 py-1.5 font-semibold">
                    <Folder className="w-3.5 h-3.5" />
                    <span className="truncate">Alaca Holding</span>
                  </div>
                  <div className="flex items-center gap-2 px-2.5 py-1 text-[#6E6E73] dark:text-[#A1A1A6]">
                    <Folder className="w-3.5 h-3.5" />
                    <span className="truncate">Merkez Ofis</span>
                  </div>
                  <div className="flex items-center gap-2 px-2.5 py-1 text-[#6E6E73] dark:text-[#A1A1A6]">
                    <Folder className="w-3.5 h-3.5" />
                    <span className="truncate">Depo & Kasa</span>
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-2">
                  {[
                    { name: 'Muhasebe Sunucu', code: '318 492 110', online: true, pass: true },
                    { name: 'Satış Kasa 01', code: '642 108 945', online: true, pass: false },
                    { name: 'Yedek Terminal', code: '905 331 472', online: false, pass: true },
                  ].map((item) => (
                    <div
                      key={item.code}
                      className="rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            item.online ? 'bg-[#30D158]' : 'bg-[#8E8E93]'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1D1D1F] dark:text-white truncate flex items-center gap-1.5">
                            <span>{item.name}</span>
                            {item.pass && <KeyRound className="w-3 h-3 text-[#30D158] shrink-0" />}
                          </div>
                          <div className="text-[10px] font-mono text-[#8E8E93] tabular-nums">{item.code}</div>
                        </div>
                      </div>
                      <span className="rounded-lg bg-[#0A84FF] text-white px-2.5 py-1 text-[10px] font-semibold shrink-0">
                        Bağlan
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 order-1 lg:order-2 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#5856D6]/12 text-[#5856D6] dark:text-[#A5A4FF] px-3.5 py-1 text-xs font-semibold">
              <FolderKanban className="w-3.5 h-3.5" />
              <span>AysDesk Professional</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              Tüm müşterileriniz tek konsolda, anlık çevrimiçi takibiyle.
            </h2>
            <p className="text-sm sm:text-base text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Müşteri klasörleri ve alt klasörler oluşturun, kimin çevrimiçi olduğunu anında görün.
              Yetkilendirme ile ekip üyelerinizi ve şifreli erişimlerinizi kontrollü yönetin.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="/api/download/pro"
                className="inline-flex items-center gap-2 rounded-full bg-[#5856D6] hover:bg-[#4947C6] text-white px-5 py-2.5 text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Profesyonel İndir</span>
              </a>
              <a
                href="/pro"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5856D6] dark:text-[#A5A4FF] hover:underline"
              >
                <span>Web Konsolunu Aç</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Vitrin 2: Özel Marka + Kendi Sunucun */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          <div className="lg:col-span-6 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#30D158]/15 text-[#22a846] dark:text-[#30D158] px-3.5 py-1 text-xs font-semibold">
              <Server className="w-3.5 h-3.5" />
              <span>Özel Marka & Kendi Sunucunuz</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              Kendi logonuzla dağıtın, şirket ağınızda tam kontrol sağlayın.
            </h2>
            <p className="text-sm sm:text-base text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Saniyeler içinde şirket logonuzu ve renklerinizi taşıyan özel uygulamanızı üretin.
              İsterseniz sunucuyu tamamen kendi yerel ağınıza kurarak dış dünyaya kapatın.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/ozel-marka')}
                className="inline-flex items-center gap-2 rounded-full bg-[#1D1D1F] dark:bg-white text-white dark:text-[#1D1D1F] px-5 py-2.5 text-xs font-semibold transition"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Özel Marka Oluştur</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/sunucu')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A84FF] hover:underline"
              >
                <span>Sunucu Kurulum Rehberi</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="apple-card p-5 space-y-3 border border-black/10 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#FF9F0A] to-[#FF375F] text-white flex items-center justify-center font-bold text-sm">
                    F
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#1D1D1F] dark:text-white">FirmaDesk.exe</div>
                    <div className="text-[10px] text-[#8E8E93]">Özel Markalı İstemci</div>
                  </div>
                </div>
                <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-3 space-y-1.5 text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
                  <div className="flex items-center justify-between">
                    <span>Logo & Renk</span>
                    <span className="text-[#30D158] font-semibold">Özel</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Sunucu Kilidi</span>
                    <span className="text-[#0A84FF] font-semibold">Aktif</span>
                  </div>
                </div>
              </div>

              <div className="apple-card p-5 space-y-3 border border-black/10 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
                    <Server className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#1D1D1F] dark:text-white">AysDesk Server</div>
                    <div className="text-[10px] text-[#8E8E93]">Windows & Linux</div>
                  </div>
                </div>
                <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-3 space-y-1.5 text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
                  <div className="flex items-center justify-between">
                    <span>İstemci Portu</span>
                    <code className="font-mono font-semibold text-[#1D1D1F] dark:text-white">8787</code>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Yönetim Paneli</span>
                    <code className="font-mono font-semibold text-[#1D1D1F] dark:text-white">8788</code>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. BÖLÜM: ALT 4 ÇÖZÜM KARTI */}
      <section className="space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            İhtiyacınıza uygun sürümü seçin
          </h2>
          <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6]">
            Bireysel bağlantılardan kurumsal müşteri yönetimine kadar tüm seçenekler tek yerde.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* 1. Ücretsiz İndir */}
          <div className="apple-card p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Ücretsiz İndir
              </h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Hızlı bağlantılar için sade ve kurulumsuz standart masaüstü istemcisi.
              </p>
            </div>
            <a
              href="/api/download/standard"
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white py-3 px-4 text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ücretsiz İndir</span>
            </a>
          </div>

          {/* 2. Özel Marka */}
          <div className="apple-card p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#5E5CE6]/18 text-[#5E5CE6] dark:text-[#8F8DFF] flex items-center justify-center">
                <Sliders className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Özel Marka
              </h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Logonuz, firma adınız ve özel ayarlarınızla kendi masaüstü uygulamanızı hazırlayın.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/ozel-marka')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white py-3 px-4 text-xs font-semibold transition"
            >
              <span>Özel Marka Oluştur</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 3. Kendi Sunucunu Kur */}
          <div className="apple-card p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Kendi Sunucunu Kur
              </h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Tüm bağlantıları kendi sunucunuza kurup kapalı ağınızda yönetin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/sunucu')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white py-3 px-4 text-xs font-semibold transition"
            >
              <span>Kurulum & Kılavuz</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 4. Profesyonel İndir */}
          <div className="apple-card p-6 flex flex-col justify-between gap-6 ring-1 ring-[#5856D6]/35">
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#5856D6]/18 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Profesyonel İndir
              </h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Klasör yapısı, ekip yetkileri ve tek tıkla bağlantı içeren kurumsal sürüm.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <a
                href="/api/download/pro"
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5856D6] hover:bg-[#4947C6] text-white py-3 px-4 text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Profesyonel İndir</span>
              </a>
              <a
                href="/pro"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.07] dark:hover:bg-white/[0.13] text-[#1D1D1F] dark:text-white py-2 px-4 text-[11px] font-medium transition"
              >
                <span>Web Panelini Aç</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

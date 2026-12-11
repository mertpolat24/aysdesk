import React from 'react';
import {
  ArrowRight,
  Building2,
  Download,
  MousePointer2,
  ShieldCheck,
  Sliders,
  Wifi,
  Zap,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-16 sm:space-y-24 pb-10">
      {/* 1. BÖLÜM: ANYDESK TARZI SADE, İNDİRME ODAKLI HERO */}
      <section className="pt-4 sm:pt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Sol: AysDesk Uygulama Vitrin Görseli */}
        <div className="lg:col-span-6 relative order-2 lg:order-1">
          <div className="relative mx-auto max-w-lg">
            <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-tr from-[#0A84FF]/25 via-[#5856D6]/15 to-transparent blur-2xl pointer-events-none" />

            <div className="relative rounded-3xl bg-white/95 dark:bg-[#14151D]/95 border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden backdrop-blur-xl">
              <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between bg-black/[0.02] dark:bg-white/[0.03]">
                <div className="flex items-center gap-2.5">
                  <div className="h-7 w-7 rounded-lg bg-[#0A84FF]/12 p-1 flex items-center justify-center">
                    <img src="/alaca-logo.svg" alt="" className="alaca-logo-adaptive h-full w-full object-contain" />
                  </div>
                  <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">AysDesk</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#30D158]/15 text-[#1f9d45] dark:text-[#30D158] px-2.5 py-0.5 text-[11px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] animate-pulse" />
                  Çevrimiçi
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.05] p-3.5 space-y-1.5 border border-black/[0.04] dark:border-white/[0.06]">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                      <span>Bu Cihaz</span>
                      <Wifi className="w-3.5 h-3.5 text-[#30D158]" />
                    </div>
                    <div className="text-xl font-bold tracking-tight tabular-nums text-[#1D1D1F] dark:text-white">
                      482 910 334
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.05] p-3.5 space-y-2 border border-black/[0.04] dark:border-white/[0.06]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                      Uzak Adres
                    </div>
                    <div className="rounded-lg bg-white dark:bg-[#0D0E14] border border-black/10 dark:border-white/15 px-2.5 py-1 text-xs font-mono font-semibold text-[#1D1D1F] dark:text-white tabular-nums">
                      719 304 825
                    </div>
                  </div>
                </div>

                <div className="relative rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#17203A] to-[#1E1B4B] p-4 border border-white/10 overflow-hidden h-36 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[10px] text-white/75">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span className="w-2 h-2 rounded-full bg-[#30D158]" />
                      Merkez Bilgisayar
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 tabular-nums">16 ms</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2 h-14 rounded-xl bg-white/[0.08] border border-white/10" />
                    <div className="h-14 rounded-xl bg-white/[0.06] border border-white/10" />
                  </div>
                  <div className="absolute right-12 bottom-5 flex items-center gap-1.5 pointer-events-none">
                    <MousePointer2 className="w-4 h-4 text-[#0A84FF] fill-[#0A84FF] drop-shadow-lg" />
                    <span className="rounded-full bg-[#0A84FF] text-white px-2.5 py-0.5 text-[10px] font-semibold shadow-lg">
                      Alaca Destek
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sağ: Net Başlık + Tek Ana İndirme Butonu */}
        <div className="lg:col-span-6 space-y-6 order-1 lg:order-2">
          <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-[1.08]">
            <span className="text-[#0A84FF]">Saniyeler İçinde</span>
            <br />
            Uzaktan Erişim
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-lg">
            Sizi bulunduğunuz yerden olmanız gereken yere kurulumsuz ve güvenle bağlıyoruz.
          </p>

          <div className="pt-1">
            <a
              href="/api/download/standard"
              className="inline-flex items-center gap-2.5 rounded-xl bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-7 py-3.5 text-sm sm:text-base font-semibold shadow-xl shadow-[#0A84FF]/25 transition active:scale-95"
            >
              <Download className="w-5 h-5" />
              <span>Hemen İndir</span>
            </a>
          </div>

          <p className="text-xs text-[#86868B] dark:text-[#8E8E93]">
            Windows 10 / 11 uyumlu · Kurulum gerektirmez · Tek tıkla çalışır
          </p>
        </div>
      </section>

      {/* 2. BÖLÜM: ALT 4 ÇÖZÜM KARTI (SADE VE İNDİRME ODAKLI) */}
      <section className="space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-1.5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            İhtiyacınıza uygun sürümü seçin
          </h2>
          <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6]">
            Tek tıkla ücretsiz kullanın veya kendi markanız ve sunucunuzla kurumsal olarak yönetin.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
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
            <a
              href="/api/download/pro"
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5856D6] hover:bg-[#4947C6] text-white py-3 px-4 text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Profesyonel İndir</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};

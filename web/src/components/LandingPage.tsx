import React from 'react';
import {
  ArrowRight,
  Building2,
  Laptop,
  Monitor,
  ShieldCheck,
  Sliders,
  Zap,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-16 sm:space-y-24 pb-10">
      {/* 1. BÖLÜM: SADE, GÖRSELLİ, REKLAM ODAKLI HERO */}
      <section className="pt-4 sm:pt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        {/* Sol: Temiz ve Sade İllüstrasyon */}
        <div className="lg:col-span-6 relative order-2 lg:order-1">
          <div className="relative mx-auto max-w-lg">
            <div className="absolute -inset-8 rounded-full bg-gradient-to-tr from-[#0A84FF]/25 via-[#5856D6]/20 to-transparent blur-3xl pointer-events-none" />

            <div className="relative rounded-[32px] bg-gradient-to-br from-[#0F172A] via-[#131C31] to-[#1B1D36] border border-white/15 p-8 sm:p-10 shadow-2xl overflow-hidden">
              {/* Arka plan hafif grid */}
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
                  backgroundSize: '22px 22px',
                }}
              />

              <div className="relative z-10 flex flex-col items-center text-center gap-7 py-4">
                <div className="flex items-center justify-center gap-5 sm:gap-8 w-full">
                  <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-center shadow-lg">
                    <Laptop className="w-8 h-8 sm:w-9 sm:h-9 text-[#64D2FF]" />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#30D158] animate-pulse" />
                    <span className="h-[2px] w-10 sm:w-16 bg-gradient-to-r from-[#30D158] via-[#0A84FF] to-[#5856D6]" />
                    <span className="h-2 w-2 rounded-full bg-[#0A84FF]" />
                  </div>

                  <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-center shadow-lg">
                    <Monitor className="w-8 h-8 sm:w-9 sm:h-9 text-[#A5A4FF]" />
                  </div>
                </div>

                <div className="inline-flex items-center gap-3 rounded-2xl bg-white/[0.08] border border-white/15 px-5 py-3 backdrop-blur-md">
                  <img
                    src="/alaca-logo.svg"
                    alt="AysDesk"
                    className="h-6 w-6 object-contain brightness-0 invert"
                  />
                  <div className="text-left">
                    <div className="text-xs font-bold text-white leading-tight">AysDesk Platformu</div>
                    <div className="text-[11px] text-white/65">Hızlı · Hafif · Güvenli</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sağ: Net Başlık + Detay Sayfasına Yönlendiren Aksiyon */}
        <div className="lg:col-span-6 space-y-6 order-1 lg:order-2">
          <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-[1.08]">
            Anında Bağlan.
            <br />
            <span className="text-[#0A84FF]">Her Yerden Yönet.</span>
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-lg">
            Bireysel uzak erişimden kurumsal destek ekiplerine ve kendi sunucunuza kadar tüm uzak
            masaüstü çözümleri tek çatı altında.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/aysdesk')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-7 py-3.5 text-sm sm:text-base font-semibold shadow-xl shadow-[#0A84FF]/25 transition active:scale-95"
            >
              <span>AysDesk&apos;i İncele &amp; İndir</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/pro')}
              className="inline-flex items-center gap-2 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] text-[#1D1D1F] dark:text-white px-6 py-3.5 text-sm font-semibold transition"
            >
              <span>Professional&apos;ı Keşfet</span>
            </button>
          </div>

          <p className="text-xs text-[#86868B] dark:text-[#8E8E93]">
            Alaca Yazılım güvencesiyle · Windows 10 / 11 uyumlu · Kurulumsuz tek dosya
          </p>
        </div>
      </section>

      {/* 2. BÖLÜM: 4 NET ÜRÜN KARTI (HER BİRİ KENDİ DETAY SAYFASINA GİDER) */}
      <section className="space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-1.5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            İhtiyacınıza uygun çözümü seçin
          </h2>
          <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6]">
            Detayları inceleyip size uygun sürümü kendi sayfasından indirin veya oluşturun.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <button
            type="button"
            onClick={() => onNavigate('/aysdesk')}
            className="apple-card p-6 flex flex-col justify-between gap-6 text-left hover:border-[#0A84FF]/40 transition group"
          >
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">AysDesk</h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Hızlı ve kurulumsuz bireysel uzak masaüstü bağlantıları.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A84FF] group-hover:translate-x-0.5 transition">
              <span>İncele &amp; İndir</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/pro')}
            className="apple-card p-6 flex flex-col justify-between gap-6 text-left ring-1 ring-[#5856D6]/30 hover:ring-[#5856D6]/60 transition group"
          >
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#5856D6]/18 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                AysDesk Professional
              </h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Destek ekipleri için klasörlü cihaz yönetimi ve ekip yetkileri.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5856D6] dark:text-[#A5A4FF] group-hover:translate-x-0.5 transition">
              <span>İncele &amp; İndir</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/custom')}
            className="apple-card p-6 flex flex-col justify-between gap-6 text-left hover:border-[#5E5CE6]/40 transition group"
          >
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#5E5CE6]/18 text-[#5E5CE6] dark:text-[#8F8DFF] flex items-center justify-center">
                <Sliders className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">Özel Marka</h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Logonuz ve sunucu ayarlarınızla firmanıza özel istemci oluşturun.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5E5CE6] dark:text-[#8F8DFF] group-hover:translate-x-0.5 transition">
              <span>Markanı Oluştur</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/server')}
            className="apple-card p-6 flex flex-col justify-between gap-6 text-left hover:border-[#30D158]/40 transition group"
          >
            <div className="space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">AysDesk Server</h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
                Altyapıyı kendi sunucunuza kurup kapalı ağınızda barındırın.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#30D158] group-hover:translate-x-0.5 transition">
              <span>İncele &amp; Kurulum</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </section>
    </div>
  );
};

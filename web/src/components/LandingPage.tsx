import React from 'react';
import {
  ArrowRight,
  Building2,
  Download,
  ExternalLink,
  Globe,
  ShieldCheck,
  Sliders,
  Zap,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-16 sm:space-y-24 pb-12">
      {/* 1. KURUMSAL HERO */}
      <section className="pt-4 sm:pt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF]/10 border border-[#0A84FF]/25 text-[#0A84FF] px-3.5 py-1 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Alaca Yazılım · Kurumsal Uzak Masaüstü Platformu</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-[1.08]">
            Hızlı. Güvenli.
            <br />
            <span className="text-[#0A84FF]">Kurumsal Uzak Erişim.</span>
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-xl">
            Bireysel bağlantılardan kurumsal destek ekiplerine ve kendi altyapınıza kadar tüm uzak
            yönetim ihtiyaçlarınızı tek ve şık bir platformda birleştirin.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/downloads')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-7 py-3.5 text-sm sm:text-base font-semibold shadow-xl shadow-[#0A84FF]/25 transition active:scale-95"
            >
              <Download className="w-4 h-4" />
              <span>İndirme Mağazası</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/connect')}
              className="inline-flex items-center gap-2 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] text-[#1D1D1F] dark:text-white px-6 py-3.5 text-sm font-semibold transition"
            >
              <Globe className="w-4 h-4 text-[#0A84FF]" />
              <span>Web Bağlantısı</span>
            </button>
          </div>

          <p className="text-xs text-[#86868B] dark:text-[#8E8E93]">
            Windows 10 / 11 uyumlu · Çoklu sekme &amp; yan yana pencere · Kendi sunucunuzda barındırma
          </p>
        </div>

        {/* Sağ: Stüdyo Ürün Görseli */}
        <div className="lg:col-span-6 relative">
          <div className="absolute -inset-6 rounded-full bg-gradient-to-tr from-[#0A84FF]/25 via-[#5856D6]/20 to-transparent blur-3xl pointer-events-none" />
          <div className="relative rounded-[30px] overflow-hidden border border-black/10 dark:border-white/15 bg-[#0B0E17] shadow-2xl">
            <img
              src="/images/hero-remote-workstation.jpg"
              alt="AysDesk Uzak Masaüstü Çalışma Alanı"
              className="w-full h-auto object-cover block"
            />
          </div>
        </div>
      </section>

      {/* 2. ÜRÜN EKRAN VİTRİNİ (GERÇEKÇİ STÜDYO GÖRSELLERİ) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="apple-card overflow-hidden flex flex-col justify-between">
          <div className="bg-[#0F1420] border-b border-black/10 dark:border-white/10">
            <img
              src="/images/aysdesk-client-showcase.jpg"
              alt="AysDesk Masaüstü Çoklu Sekme ve Güvenlik"
              className="w-full aspect-[16/10] object-cover block"
            />
          </div>
          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#1D1D1F] dark:text-white">
                Çoklu Sekme &amp; Kilit Ekranı Kontrolü
              </h2>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                Aynı anda birden fazla oturumu yönetin, sekmeyi dışarı sürükleyip yan yana çalışın.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/aysdesk')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF]/12 text-[#0A84FF] hover:bg-[#0A84FF]/20 px-4 py-2 text-xs font-semibold shrink-0 transition"
            >
              <span>AysDesk İncele</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="apple-card overflow-hidden flex flex-col justify-between">
          <div className="bg-[#0D101B] border-b border-black/10 dark:border-white/10">
            <img
              src="/images/pro-console-ecosystem.jpg"
              alt="AysDesk Professional ve Sunucu Altyapısı"
              className="w-full aspect-[16/10] object-cover block"
            />
          </div>
          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#1D1D1F] dark:text-white">
                Destek Ekipleri &amp; Kendi Sunucu Altyapınız
              </h2>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                Klasörlü cihaz ağacı, rol bazlı yetki ve self-host sunucu kontrolü tek ekosistemde.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/pro')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] hover:bg-[#5856D6]/25 px-4 py-2 text-xs font-semibold shrink-0 transition"
            >
              <span>Professional&apos;a Git</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 3. ÇÖZÜM AİLESİ (HER KART KENDİ ÜRÜN SAYFASINA GİDER) */}
      <section className="space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-1.5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            İhtiyacınıza uygun çözümü seçin
          </h2>
          <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6]">
            Her ürün kendi özel sayfasından detaylı incelenebilir veya İndirme Mağazası üzerinden edinilebilir.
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
                Hızlı, hafif ve kurulumsuz bireysel uzak masaüstü bağlantıları.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A84FF] group-hover:translate-x-0.5 transition">
              <span>Ürünü İncele</span>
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
                Destek ekipleri için klasörlü cihaz yönetimi, rol yetkileri ve ERP entegrasyonu.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5856D6] dark:text-[#A5A4FF] group-hover:translate-x-0.5 transition">
              <span>Profesyonel Çözüm</span>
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
                Logonuz ve sunucu yapılandırmanızla firmanıza özel EXE istemci oluşturun.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5E5CE6] dark:text-[#8F8DFF] group-hover:translate-x-0.5 transition">
              <span>Stüdyoyu Aç</span>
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
                Sunucu bileşenlerini kendi altyapınıza veya kapalı ağınıza kurun.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#30D158] group-hover:translate-x-0.5 transition">
              <span>Kurulum &amp; Doküman</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* 4. KURUMSAL EKOSİSTEM */}
      <section className="apple-card p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#0A84FF]">
            Kurumsal Güvence
          </div>
          <h2 className="text-xl font-bold text-[#1D1D1F] dark:text-white">
            Alaca Yazılım &amp; AYS Yazılım Mühendisliği
          </h2>
          <p className="text-xs sm:text-sm text-[#6E6E73] dark:text-[#A1A1A6] max-w-2xl">
            AysDesk; kurumsal ERP, saha operasyonları ve teknik destek süreçleri için Alaca Yazılım
            ve AYS Yazılım ekosistemi bünyesinde geliştirilmektedir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href="https://alacayazilim.com.tr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-[#1D1D1F] dark:text-white transition"
          >
            <span>alacayazilim.com.tr</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
          <a
            href="https://www.aysyazilim.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-[#1D1D1F] dark:text-white transition"
          >
            <span>aysyazilim.com</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
        </div>
      </section>
    </div>
  );
};

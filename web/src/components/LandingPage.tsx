import React from 'react';
import {
  ArrowRight,
  Building2,
  Download,
  ExternalLink,
  FolderKanban,
  Monitor,
  Server,
  ShieldCheck,
  Sliders,
  Zap,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-12">
      {/* Reklam & Ürün Odaklı Hero (AnyDesk / Alpemix tarzı, teknik terimsiz) */}
      <section className="apple-card p-7 sm:p-12 relative overflow-hidden">
        <div className="max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF]/12 text-[#0A84FF] px-3.5 py-1 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Hızlı · Güvenli · Kurulumsuz</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] leading-[1.12]">
            Bilgisayarlara saniyeler içinde, zahmetsizce bağlanın.
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-2xl">
            Tek dosyayı indirip çalıştırın; uzaktan ekran kontrolü, sesli olmayan hızlı sohbet ve
            sürükle-bırak dosya aktarımıyla müşterilerinize ya da kendi cihazlarınıza anında erişin.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="/api/download/standard"
              className="inline-flex items-center gap-2.5 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-7 py-3.5 text-sm sm:text-base font-semibold shadow-lg shadow-[#0A84FF]/25 transition active:scale-95"
            >
              <Download className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>Ücretsiz İndir</span>
            </a>

            <button
              type="button"
              onClick={() => onNavigate('/baglan')}
              className="inline-flex items-center gap-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white px-6 py-3.5 text-sm font-semibold transition"
            >
              <Monitor className="w-4 h-4 text-[#0A84FF]" />
              <span>Tarayıcıdan Bağlan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-black/[0.07] dark:border-white/[0.08]">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#0A84FF]/12 text-[#0A84FF] flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Kurulum Gerektirmez
                </div>
                <p className="text-xs text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
                  İndirin ve çift tıklayın; yönetici izni beklemeden hemen başlar.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#30D158]/12 text-[#30D158] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Onaylı & Şifreli Erişim
                </div>
                <p className="text-xs text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
                  İstekleri tek tıkla onaylayın ya da özel erişim şifresi tanımlayın.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Yerli & Esnek Altyapı
                </div>
                <p className="text-xs text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
                  Dilerseniz ücretsiz sunucularımızda, dilerseniz kendi firmanızda barındırın.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Alt Bölüm: 4 Ürün / Kategori Kartı */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* 1. Ücretsiz İndir */}
        <div className="apple-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="h-11 w-11 rounded-2xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Ücretsiz İndir
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Hızlı uzak destek ve günlük bağlantılar için standart masaüstü uygulaması.
            </p>
          </div>
          <a
            href="/api/download/standard"
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white py-2.5 px-4 text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ücretsiz İndir</span>
          </a>
        </div>

        {/* 2. Özel Marka */}
        <div className="apple-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="h-11 w-11 rounded-2xl bg-[#5E5CE6]/18 text-[#5E5CE6] dark:text-[#8F8DFF] flex items-center justify-center">
              <Sliders className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Özel Marka
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Kendi logonuz, şirket adınız ve renklerinizle müşterilerinize özel istemci oluşturun.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/ozel-marka')}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white py-2.5 px-4 text-xs font-semibold transition"
          >
            <span>Özel Marka Oluştur</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3. Kendi Sunucunu Kur */}
        <div className="apple-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="h-11 w-11 rounded-2xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
              <Server className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Kendi Sunucunu Kur
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Tüm bağlantıları kendi yerel ağınızda veya kurumsal sunucunuzda yönetin.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/sunucu')}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white py-2.5 px-4 text-xs font-semibold transition"
          >
            <span>Kurulum & Kılavuz</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 4. Profesyonel İndir */}
        <div className="apple-card p-6 flex flex-col justify-between gap-5 ring-1 ring-[#5856D6]/35">
          <div className="space-y-3">
            <div className="h-11 w-11 rounded-2xl bg-[#5856D6]/18 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center">
              <FolderKanban className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Profesyonel İndir
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Müşteri klasörleri, tek tıkla bağlantı ve kullanıcı yetkilendirme içeren profesyonel sürüm.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <a
              href="/api/download/pro"
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5856D6] hover:bg-[#4947C6] text-white py-2.5 px-4 text-xs font-semibold transition"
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
      </section>
    </div>
  );
};

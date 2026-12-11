import React from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  Monitor,
  ShieldCheck,
  Zap,
} from 'lucide-react';

export const AysDeskProductPage: React.FC = () => {
  return (
    <div className="space-y-14 sm:space-y-20 pb-10">
      {/* Üst Tanıtım & İndirme */}
      <section className="pt-4 sm:pt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF]/12 border border-[#0A84FF]/25 text-[#0A84FF] px-3.5 py-1 text-xs font-semibold">
            <Zap className="w-3.5 h-3.5" />
            <span>AysDesk Standart Sürüm · Ücretsiz</span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-[1.08]">
            Kurulumsuz, hızlı{' '}
            <span className="text-[#0A84FF]">uzak masaüstü.</span>
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-xl">
            Tek bir çalıştırılabilir dosya ile saniyeler içinde karşı bilgisayara bağlanın ya da
            ekranınızı güvenle paylaşın. Kurulum sihirbazı veya karmaşık ayar gerekmez.
          </p>

          <div className="pt-1 flex flex-wrap items-center gap-4">
            <a
              href="/api/download/standard"
              className="inline-flex items-center gap-2.5 rounded-xl bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-8 py-4 text-sm sm:text-base font-semibold shadow-xl shadow-[#0A84FF]/25 transition active:scale-95"
            >
              <Download className="w-5 h-5" />
              <span>AysDesk İndir (.exe)</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
              Windows 10 / 11 (64-bit)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
              Kurulum gerektirmez
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
              Otomatik güncelleme
            </span>
          </div>
        </div>

        {/* Sağ Sade Görsel */}
        <div className="lg:col-span-6">
          <div className="relative mx-auto max-w-md">
            <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-tr from-[#0A84FF]/25 via-[#5856D6]/15 to-transparent blur-2xl pointer-events-none" />
            <div className="relative apple-card p-8 sm:p-10 flex flex-col items-center text-center gap-6 border border-black/10 dark:border-white/15 shadow-2xl">
              <div className="h-20 w-20 rounded-3xl bg-[#0A84FF]/12 border border-[#0A84FF]/25 flex items-center justify-center p-4 shadow-inner">
                <img
                  src="/alaca-logo.svg"
                  alt="AysDesk"
                  className="alaca-logo-adaptive h-full w-full object-contain"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xl font-bold text-[#1D1D1F] dark:text-white">AysDesk Masaüstü</div>
                <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                  Çalıştırın, 9 haneli adresinizi paylaşın veya uzak adrese tek tıkla bağlanın.
                </p>
              </div>
              <div className="w-full rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] px-5 py-3.5 flex items-center justify-between text-xs">
                <span className="text-[#6E6E73] dark:text-[#A1A1A6]">Dosya Adı</span>
                <code className="font-mono font-semibold text-[#1D1D1F] dark:text-white">AysDesk.exe</code>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Öne Çıkan Özellikler */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="apple-card p-6 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
            <Monitor className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">Çoklu Sekme & Yan Yana Pencere</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Birden fazla uzak oturumu sekmelerde yönetin veya sekmeyi dışarı sürükleyip ayrı pencerede izleyin.
          </p>
        </div>

        <div className="apple-card p-6 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">Onay & Gözetimsiz Erişim</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Her bağlantıda açık kullanıcı onayı isteyin veya kendi belirlediğiniz parola ile dilediğiniz zaman erişin.
          </p>
        </div>

        <div className="apple-card p-6 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">Kilit Ekranı & Pano Aktarımı</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Sistem servisi ile Windows kilit ekranını açın, kopyala-yapıştır ve dosya transferini hızla yapın.
          </p>
        </div>
      </section>
    </div>
  );
};

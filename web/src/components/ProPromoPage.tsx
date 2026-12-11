import React from 'react';
import {
  ArrowRight,
  Download,
  Lock,
  Monitor,
  ShieldCheck,
  Users,
  Webhook,
} from 'lucide-react';

interface ProPromoPageProps {
  onNavigate: (path: string) => void;
}

export const ProPromoPage: React.FC<ProPromoPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-16 sm:space-y-20 pb-10">
      {/* Üst Tanıtım + İndirme Odaklı Hero */}
      <section className="pt-4 sm:pt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#5856D6]/12 border border-[#5856D6]/25 text-[#5856D6] dark:text-[#A5A4FF] px-3.5 py-1 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>AysDesk Professional · Kurumsal Destek Sürümü</span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-[1.08]">
            Destek ekipleri için{' '}
            <span className="text-[#5856D6] dark:text-[#9D9BFF]">merkezi cihaz</span> yönetimi.
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-xl">
            IT ve teknik destek birimlerinizin tüm müşterileri klasörlerde takip etmesi, ekip
            yetkilerini yönetmesi ve masaüstünden tek tıkla bağlanması için tasarlandı.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="/api/download/pro"
              download="AysDeskPro.exe"
              className="inline-flex items-center gap-2.5 rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-7 py-3.5 text-sm sm:text-base font-semibold shadow-xl shadow-[#5856D6]/25 transition active:scale-95"
            >
              <Download className="w-5 h-5" />
              <span>AysDesk Professional İndir (.exe)</span>
            </a>

            <button
              type="button"
              onClick={() => onNavigate('/pro/connect')}
              className="inline-flex items-center gap-2 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] text-[#1D1D1F] dark:text-white px-5 py-3.5 text-sm font-semibold transition"
            >
              <span>Destek Web Konsolu</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#86868B] dark:text-[#8E8E93]">
            Windows 10 / 11 · Çoklu sekme ve yan yana pencere desteği · Otomatik güncelleme
          </p>
        </div>

        {/* Sağ Vitrin: Gerçek Kurumsal Ürün Görseli */}
        <div className="lg:col-span-6">
          <div className="relative">
            <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-tr from-[#5856D6]/25 via-[#0A84FF]/15 to-transparent blur-2xl pointer-events-none" />
            <div className="relative rounded-[28px] overflow-hidden border border-black/10 dark:border-white/15 bg-[#0D101B] shadow-2xl">
              <img
                src="/images/pro-console-ecosystem.jpg"
                alt="AysDesk Professional Kurumsal Yönetim Ekosistemi"
                className="w-full h-auto object-cover block"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Temel Kurumsal Özellikler */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="apple-card p-5 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">Rol Bazlı Yetki</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Kayıtlı cihaz şifrelerini yalnızca yöneticiler görür ve kullanır; ekip üyeleri onay isteğiyle bağlanır.
          </p>
        </div>

        <div className="apple-card p-5 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
            <Monitor className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">Çoklu Sekme & Pencere</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Aynı anda birden fazla müşteriye sekmede bağlanın, sekmeyi dışarı sürükleyip yan yana izleyin.
          </p>
        </div>

        <div className="apple-card p-5 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">Kilit Ekranı Desteği</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Sistem servisiyle Windows kilit ekranında parola girişi ve Ctrl+Alt+Del doğrudan desteklenir.
          </p>
        </div>

        <div className="apple-card p-5 space-y-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#FF9500]/15 text-[#FF9500] flex items-center justify-center">
            <Webhook className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">ERP & Webhook</h3>
          <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            Tek kullanımlık kurulum linkleriyle müşteri cihazlarını SolvocodeERP ve CRM sistemlerinize otomatik eşleştirin.
          </p>
        </div>
      </section>
    </div>
  );
};

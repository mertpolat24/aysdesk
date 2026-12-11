import React from 'react';
import {
  ArrowRight,
  Download,
  FolderKanban,
  KeyRound,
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
            Ekipler ve destek birimleri için{' '}
            <span className="text-[#5856D6] dark:text-[#9D9BFF]">tek merkezden</span> yönetim.
          </h1>

          <p className="text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed max-w-xl">
            Müşterilerinizi alt klasörlerde düzenleyin, ekip rolleriyle erişim şifrelerini güvenle
            koruyun ve masaüstü uygulamasından tek tıkla destek oturumu başlatın.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="/api/download/pro"
              className="inline-flex items-center gap-2.5 rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-7 py-3.5 text-sm sm:text-base font-semibold shadow-xl shadow-[#5856D6]/25 transition active:scale-95"
            >
              <Download className="w-5 h-5" />
              <span>AysDesk Professional İndir</span>
            </a>

            <button
              type="button"
              onClick={() => onNavigate('/pro/connect')}
              className="inline-flex items-center gap-2 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] text-[#1D1D1F] dark:text-white px-5 py-3.5 text-sm font-semibold transition"
            >
              <span>Müşteri Portalına Git</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#86868B] dark:text-[#8E8E93]">
            Windows 10 / 11 · Çoklu sekme ve yan yana pencere desteği · Otomatik güncelleme
          </p>
        </div>

        {/* Sağ Vitrin */}
        <div className="lg:col-span-6">
          <div className="apple-card p-6 space-y-4 border border-black/10 dark:border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-[#5856D6] text-white flex items-center justify-center">
                  <FolderKanban className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#1D1D1F] dark:text-white">AysDesk Professional</div>
                  <div className="text-[10px] text-[#8E8E93]">Müşteri & Cihaz Ağacı</div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#30D158]/15 text-[#1f9d45] dark:text-[#30D158] px-2.5 py-0.5 text-[11px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#30D158]" />
                Canlı Durum
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-3 space-y-1.5 text-xs">
                <div className="rounded-lg bg-[#5856D6] text-white px-2.5 py-1.5 font-semibold truncate">
                  Alaca Holding
                </div>
                <div className="px-2.5 py-1 text-[#6E6E73] dark:text-[#A1A1A6] truncate">
                  ↳ Merkez Şube
                </div>
                <div className="px-2.5 py-1 text-[#6E6E73] dark:text-[#A1A1A6] truncate">
                  ↳ Muhasebe
                </div>
                <div className="px-2.5 py-1 text-[#6E6E73] dark:text-[#A1A1A6] truncate">
                  Mağaza Kasa
                </div>
              </div>

              <div className="sm:col-span-2 space-y-2">
                {[
                  { name: 'Ana Sunucu', code: '318 492 110', online: true, pass: true },
                  { name: 'Satış Terminali 01', code: '642 108 945', online: true, pass: false },
                  { name: 'Yedek Kasa', code: '905 331 472', online: false, pass: true },
                ].map((d) => (
                  <div
                    key={d.code}
                    className="rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          d.online ? 'bg-[#30D158]' : 'bg-[#8E8E93]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1D1D1F] dark:text-white truncate flex items-center gap-1.5">
                          <span>{d.name}</span>
                          {d.pass && <KeyRound className="w-3 h-3 text-[#30D158] shrink-0" />}
                        </div>
                        <div className="text-[10px] font-mono text-[#8E8E93]">{d.code}</div>
                      </div>
                    </div>
                    <span className="rounded-full bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] px-2.5 py-1 text-[10px] font-semibold shrink-0">
                      Bağlan
                    </span>
                  </div>
                ))}
              </div>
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

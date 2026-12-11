import React from 'react';
import {
  ArrowRight,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Monitor,
  ShieldCheck,
} from 'lucide-react';

interface GuidePageProps {
  onNavigate: (path: string) => void;
}

export const GuidePage: React.FC<GuidePageProps> = ({ onNavigate }) => {
  const steps = [
    {
      num: '01',
      icon: Monitor,
      color: '#0A84FF',
      title: 'Masaüstü İstemcisini Başlatın',
      desc: 'AysDesk.exe çalıştırıldığında kurulum gerektirmez ve her cihaz için kalıcı 9 haneli benzersiz bir bağlantı kodu oluşturur.',
    },
    {
      num: '02',
      icon: Globe,
      color: '#30D158',
      title: 'Masaüstünden veya Tarayıcıdan Bağlanın',
      desc: 'Karşı bilgisayarın 9 haneli kodunu masaüstü uygulamasına ya da doğrudan Web Bağlantısı sayfasına girerek oturum başlatın.',
    },
    {
      num: '03',
      icon: KeyRound,
      color: '#5856D6',
      title: 'Onay veya Gözetimsiz Şifre ile Giriş',
      desc: 'Bağlantılar varsayılan olarak açık kullanıcı onayı ister. Ayarlardan gözetimsiz erişim parolası belirleyerek dilediğiniz zaman şifreyle bağlanabilirsiniz.',
    },
    {
      num: '04',
      icon: Layers,
      color: '#FF9500',
      title: 'Çoklu Sekme ve Ayrı Pencere Yönetimi',
      desc: 'Aynı anda birden fazla uzak bilgisayarı sekmelerde açın; sekmeyi dışarı sürükleyerek ayrı pencerede yan yana çalışmaya devam edin.',
    },
  ];

  return (
    <div className="space-y-14 pb-12">
      <section className="pt-2 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0A84FF]/12 border border-[#0A84FF]/25 text-[#0A84FF] px-3.5 py-1 text-xs font-semibold">
            <Globe className="w-3.5 h-3.5" />
            <span>Web Bağlantısı &amp; Kullanım Kılavuzu</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-tight">
            Dakikalar içinde uzaktan yönetim akışını keşfedin.
          </h1>
          <p className="text-sm sm:text-base text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
            AysDesk hem masaüstü uygulaması hem de kurulumsuz tarayıcı bağlantısı üzerinden düşük
            gecikmeli, uçtan uca şifreli uzak masaüstü deneyimi sunar.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/connect')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-5 py-3 text-xs sm:text-sm font-semibold shadow-lg shadow-[#0A84FF]/20 transition"
            >
              <span>Web Bağlantısını Başlat</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/downloads')}
              className="inline-flex items-center gap-2 rounded-xl border border-black/15 dark:border-white/20 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-white px-5 py-3 text-xs sm:text-sm font-semibold transition"
            >
              <span>İndirme Mağazası</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-[28px] overflow-hidden border border-black/10 dark:border-white/15 bg-[#0F1420] shadow-2xl">
            <img
              src="/images/aysdesk-client-showcase.jpg"
              alt="AysDesk Çoklu Sekme ve Güvenli Oturum Görünümü"
              className="w-full h-auto object-cover block"
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {steps.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.num} className="apple-card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <div
                  className="h-10 w-10 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: `${s.color}1A`, color: s.color }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs font-mono font-bold text-[#86868B] dark:text-[#8E8E93]">
                  ADIM {s.num}
                </span>
              </div>
              <h2 className="text-base font-bold text-[#1D1D1F] dark:text-white">{s.title}</h2>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">{s.desc}</p>
            </div>
          );
        })}
      </section>

      <section className="apple-card p-6 sm:p-7 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-[#30D158]/15 text-[#30D158] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">
              Windows Kilit Ekranı &amp; UAC Erişimi
            </h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Ayarlar içerisinden Windows Sistem Servisi kurulduğunda uzak bilgisayar kilitliyken
              bile Ctrl+Alt+Del gönderebilir ve oturum şifresi yazabilirsiniz.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-white">
              Çift Yönlü Pano &amp; Dosya Aktarımı
            </h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Oturum esnasında kopyalanan metin ve dosyalar iki bilgisayar arasında doğrudan Ctrl+V
              ile yapıştırılabilir veya sürükle-bırak ile aktarılabilir.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

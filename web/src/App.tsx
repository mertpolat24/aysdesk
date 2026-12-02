import React, { useEffect, useState } from 'react';
import { Download, Monitor, Moon, Sliders, Sun } from 'lucide-react';
import { WebViewerTab } from './components/WebViewerTab';
import { DownloadSelfHostTab } from './components/DownloadSelfHostTab';
import { CustomBuilderTab } from './components/CustomBuilderTab';

type TabKey = 'connect' | 'download' | 'builder';

interface ServerStatus {
  publicKey: string;
  githubRepoUrl: string;
  hasTemplateExe: boolean;
  adminPort?: number;
}

export default function App() {
  const [tab, setTab] = useState<TabKey>('connect');
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('aysdesk_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const defaultServerUrl = `${wsProto}//${window.location.host}`;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('aysdesk_theme', theme);
  }, [theme]);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((data) => setServerStatus(data))
      .catch(() => {});
  }, []);

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'connect', label: 'Bağlan', icon: <Monitor className="w-4 h-4" /> },
    { key: 'download', label: 'İndir & Sunucu', icon: <Download className="w-4 h-4" /> },
    { key: 'builder', label: 'Custom Exe', icon: <Sliders className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip">
      {/* Arka Plan + Ekranın Sağına Doğru Geçişli Büyük Yarı Şeffaf Alaca Logosu */}
      <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden bg-[#F5F5F7] dark:bg-[#09090C] transition-colors duration-200">
        {/* Sağ üst ambient ışık */}
        <div
          className="absolute -top-32 right-[-10%] w-[780px] h-[780px] rounded-full opacity-20 dark:opacity-35 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(88,86,214,0.45) 0%, rgba(10,132,255,0.22) 45%, transparent 75%)',
          }}
        />
        {/* Sol alt derinlik parıltısı */}
        <div
          className="absolute bottom-[-20%] left-[-10%] w-[560px] h-[560px] rounded-full opacity-10 dark:opacity-20 blur-[120px]"
          style={{
            background: 'radial-gradient(circle, rgba(10,132,255,0.35) 0%, transparent 70%)',
          }}
        />
        {/* Sağa doğru geçişli büyük yarı şeffaf Alaca Yazılım logosu (Dark'ta beyaz, Light'ta orijinal) */}
        <img
          src="/alaca-logo.png"
          alt=""
          aria-hidden="true"
          className="alaca-logo-adaptive alaca-watermark-mask select-none absolute top-1/2 -translate-y-1/2 right-[-6%] w-[540px] sm:w-[680px] lg:w-[780px] max-w-none object-contain opacity-[0.09] dark:opacity-[0.11]"
        />
      </div>

      {/* Apple Cam Efektli Sabit Üst Çubuk */}
      <header className="sticky top-0 z-40 apple-glass border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => setTab('connect')}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="h-9 w-9 rounded-xl bg-white dark:bg-white/[0.08] border border-black/10 dark:border-white/15 flex items-center justify-center p-1.5 shadow-sm group-hover:scale-105 transition">
              <img
                src="/alaca-logo.png"
                alt="Alaca Yazılım"
                className="alaca-logo-adaptive h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="text-[15px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] leading-none">
                AysDesk
              </div>
              <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
                by Alaca Yazılım
              </div>
            </div>
          </button>

          {/* Segmented Pill Navigasyon */}
          <nav className="flex items-center gap-1 rounded-full bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.07] p-1">
            {navItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-[13px] font-medium transition ${
                    active
                      ? 'bg-white dark:bg-white/[0.14] text-[#1D1D1F] dark:text-white shadow-sm'
                      : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Sağ Üst: Tema Değiştirici (Karanlık / Aydınlık) */}
          <button
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? 'Aydınlık temaya geç' : 'Karanlık temaya geç'}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-black/[0.05] dark:border-white/10 px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] transition active:scale-95"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#FFD60A]" />
                <span className="hidden sm:inline">Aydınlık</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#5856D6]" />
                <span className="hidden sm:inline">Karanlık</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Ana İçerik */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-10">
        {tab === 'connect' && <WebViewerTab serverUrl={defaultServerUrl} />}
        {tab === 'download' && (
          <DownloadSelfHostTab
            serverStatus={serverStatus}
            onGoCustomBuilder={() => setTab('builder')}
          />
        )}
        {tab === 'builder' && (
          <CustomBuilderTab
            defaultServerUrl={defaultServerUrl}
            defaultPublicKey={serverStatus?.publicKey || ''}
            hasTemplateExe={Boolean(serverStatus?.hasTemplateExe)}
          />
        )}
      </main>

      {/* Minimal Apple Footer */}
      <footer className="border-t border-black/[0.06] dark:border-white/[0.07] bg-white/60 dark:bg-black/30 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6E6E73] dark:text-[#8E8E93]">
          <span className="inline-flex items-center gap-2">
            <img
              src="/alaca-logo.png"
              alt="Alaca"
              className="alaca-logo-adaptive h-4 w-4 object-contain"
            />
            <span>Powered by AysDesk · Alaca Yazılım</span>
          </span>
          <span>Açık Kaynak · Uçtan Uca Şifreli · Self-Hostable Uzak Masaüstü</span>
        </div>
      </footer>
    </div>
  );
}

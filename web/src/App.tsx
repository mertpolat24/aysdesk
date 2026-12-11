import React, { useEffect, useState } from 'react';
import { Download, Moon, ShieldCheck, Sun } from 'lucide-react';
import { WebViewerTab } from './components/WebViewerTab';
import { DownloadSelfHostTab } from './components/DownloadSelfHostTab';
import { CustomBuilderTab } from './components/CustomBuilderTab';
import { EnrollDownloadPage } from './components/EnrollDownloadPage';
import { ProWorkspacePage } from './components/ProWorkspacePage';
import { LandingPage } from './components/LandingPage';

type RouteKey = 'landing' | 'connect' | 'pro' | 'download' | 'builder';

interface ServerStatus {
  publicKey: string;
  githubRepoUrl: string;
  hasTemplateExe: boolean;
  latestVersion?: string;
  adminPort?: number;
}

function resolveRouteFromLocation(): RouteKey {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (/^\/pro(\/|$)/.test(path)) return 'pro';
  if (/^\/(baglan|connect)(\/|$)/.test(path) || params.has('connect')) return 'connect';
  if (/^\/(sunucu|self-host|download)(\/|$)/.test(path)) return 'download';
  if (/^\/(ozel-marka|builder)(\/|$)/.test(path)) return 'builder';
  return 'landing';
}

export default function App() {
  const enrollMatch = window.location.pathname.match(/^\/d\/([A-Za-z0-9]{4,24})\/?$/);
  const [route, setRoute] = useState<RouteKey>(resolveRouteFromLocation);
  const [proConnectReq, setProConnectReq] = useState<{ id: string; pass?: string } | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('aysdesk_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const defaultServerUrl = `${wsProto}//${window.location.host}`;

  const navigateTo = (path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(resolveRouteFromLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPopState = () => setRoute(resolveRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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

  if (enrollMatch) {
    return <EnrollDownloadPage code={enrollMatch[1]} />;
  }

  const isProView = route === 'pro';

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip">
      {/* Arka Plan */}
      <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden bg-[#F5F5F7] dark:bg-[#09090C] transition-colors duration-200">
        <div
          className="absolute -top-32 right-[-10%] w-[780px] h-[780px] rounded-full opacity-20 dark:opacity-35 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(88,86,214,0.45) 0%, rgba(10,132,255,0.22) 45%, transparent 75%)',
          }}
        />
        <div
          className="absolute bottom-[-20%] left-[-10%] w-[560px] h-[560px] rounded-full opacity-10 dark:opacity-20 blur-[120px]"
          style={{
            background: 'radial-gradient(circle, rgba(10,132,255,0.35) 0%, transparent 70%)',
          }}
        />
        <img
          src="/alaca-logo.svg"
          alt=""
          aria-hidden="true"
          className="alaca-logo-adaptive alaca-watermark-mask select-none absolute top-1/2 -translate-y-1/2 right-[-5%] w-[540px] sm:w-[680px] lg:w-[780px] max-w-none object-contain opacity-[0.16] dark:opacity-[0.12]"
        />
      </div>

      {/* Profesyonel ekranında üstteki genel site kategorileri ve barı gizlenir */}
      {!isProView && (
        <header className="sticky top-0 z-40 apple-glass border-b border-black/[0.06] dark:border-white/[0.08]">
          <div className="max-w-6xl mx-auto px-3.5 sm:px-5 py-2.5 sm:py-0 sm:h-16 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="flex items-center gap-2.5 text-left group"
            >
              <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-white dark:bg-white/[0.08] border border-black/10 dark:border-white/15 flex items-center justify-center p-1.5 shadow-sm group-hover:scale-105 transition">
                <img
                  src="/alaca-logo.svg"
                  alt="Alaca Yazılım"
                  className="alaca-logo-adaptive h-full w-full object-contain"
                />
              </div>
              <div>
                <div className="text-[14px] sm:text-[15px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] leading-none">
                  AysDesk
                </div>
                <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
                  by Alaca Yazılım
                </div>
              </div>
            </button>

            <div className="flex items-center gap-2">
              <a
                href="/pro"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] transition"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#5856D6] dark:text-[#A5A4FF]" />
                <span>Profesyonel</span>
              </a>
              <a
                href="/api/download/standard"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-4 py-1.5 text-xs font-semibold shadow-sm transition active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Ücretsiz İndir</span>
              </a>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                title={theme === 'dark' ? 'Aydınlık temaya geç' : 'Karanlık temaya geç'}
                className="inline-flex items-center justify-center rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-black/[0.05] dark:border-white/10 p-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] transition"
              >
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 text-[#FFD60A]" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-[#5856D6]" />
                )}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Ana İçerik */}
      <main
        className={`flex-1 w-full mx-auto px-3.5 sm:px-5 ${
          isProView ? 'max-w-[1600px] py-4 sm:py-5' : 'max-w-6xl py-6 sm:py-10'
        }`}
      >
        {route === 'landing' && <LandingPage onNavigate={navigateTo} />}
        {route === 'connect' && (
          <WebViewerTab
            serverUrl={defaultServerUrl}
            initialTargetId={proConnectReq?.id}
            initialPassword={proConnectReq?.pass}
            autoConnect={Boolean(proConnectReq)}
            onAutoConnectConsumed={() => setProConnectReq(null)}
          />
        )}
        {route === 'pro' && (
          <ProWorkspacePage
            latestVersion={serverStatus?.latestVersion}
            onConnect={(id, pass) => {
              const clean = id.replace(/\D/g, '');
              if (pass && clean.length === 9) {
                try {
                  localStorage.setItem(
                    `aysdesk_handoff_${clean}`,
                    JSON.stringify({ pass, exp: Date.now() + 20_000 }),
                  );
                } catch {
                  // ignore
                }
              }
              const targetUrl = `/baglan?connect=${encodeURIComponent(clean)}&auto=1`;
              const opened = window.open(targetUrl, '_blank');
              if (!opened) {
                setProConnectReq({ id: clean, pass });
                navigateTo('/baglan');
              }
            }}
          />
        )}
        {route === 'download' && (
          <DownloadSelfHostTab
            serverStatus={serverStatus}
            onGoCustomBuilder={() => navigateTo('/ozel-marka')}
          />
        )}
        {route === 'builder' && (
          <CustomBuilderTab
            defaultServerUrl={defaultServerUrl}
            defaultPublicKey={serverStatus?.publicKey || ''}
            hasTemplateExe={Boolean(serverStatus?.hasTemplateExe)}
          />
        )}
      </main>

      {!isProView && (
        <footer className="border-t border-black/[0.06] dark:border-white/[0.07] bg-white/60 dark:bg-black/30 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-5 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6E6E73] dark:text-[#8E8E93]">
            <span className="inline-flex items-center gap-2">
              <img
                src="/alaca-logo.svg"
                alt="Alaca"
                className="alaca-logo-adaptive h-4 w-4 object-contain"
              />
              <span>Powered by AysDesk · Alaca Yazılım</span>
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => navigateTo('/baglan')} className="hover:underline">
                Tarayıcıdan Bağlan
              </button>
              <button type="button" onClick={() => navigateTo('/ozel-marka')} className="hover:underline">
                Özel Marka
              </button>
              <button type="button" onClick={() => navigateTo('/sunucu')} className="hover:underline">
                Sunucu Kurulumu
              </button>
              <a href="/pro" target="_blank" rel="noopener noreferrer" className="hover:underline">
                Profesyonel
              </a>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

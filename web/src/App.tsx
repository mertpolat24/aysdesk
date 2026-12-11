import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Menu,
  Monitor,
  Moon,
  Phone,
  Server,
  ShieldCheck,
  Sliders,
  Sun,
  X,
} from 'lucide-react';
import { WebViewerTab } from './components/WebViewerTab';
import { DownloadSelfHostTab } from './components/DownloadSelfHostTab';
import { CustomBuilderTab } from './components/CustomBuilderTab';
import { EnrollDownloadPage } from './components/EnrollDownloadPage';
import { ProWorkspacePage } from './components/ProWorkspacePage';
import { ProPromoPage } from './components/ProPromoPage';
import { AysDeskProductPage } from './components/AysDeskProductPage';
import { LandingPage } from './components/LandingPage';

type RouteKey =
  | 'landing'
  | 'aysdesk'
  | 'connect'
  | 'pro-promo'
  | 'pro-connect'
  | 'download'
  | 'builder';
type DropdownKey = 'products' | 'download' | null;

const SUPPORT_PHONE_DISPLAY = '+90 216 354 6400';
const SUPPORT_PHONE_HREF = 'tel:+902163546400';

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
  if (/^\/pro\/(connect|portal|console)(\/|$)/.test(path)) return 'pro-connect';
  if (/^\/pro(\/|$)/.test(path)) return 'pro-promo';
  if (/^\/aysdesk(\/|$)/.test(path)) return 'aysdesk';
  if (/^\/(connect|baglan)(\/|$)/.test(path) || params.has('id') || params.has('connect')) return 'connect';
  if (/^\/(server|sunucu|self-host|download)(\/|$)/.test(path)) return 'download';
  if (/^\/(custom|ozel-marka|builder)(\/|$)/.test(path)) return 'builder';
  return 'landing';
}

export default function App() {
  const enrollMatch = window.location.pathname.match(/^\/d\/([A-Za-z0-9]{4,24})\/?$/);
  const [route, setRoute] = useState<RouteKey>(resolveRouteFromLocation);
  const [proConnectReq, setProConnectReq] = useState<{ id: string; pass?: string } | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [openMenu, setOpenMenu] = useState<DropdownKey>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navRef = useRef<HTMLDivElement | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('aysdesk_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const defaultServerUrl = `${wsProto}//${window.location.host}`;

  const navigateTo = (path: string) => {
    setOpenMenu(null);
    setMobileMenuOpen(false);
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(resolveRouteFromLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPopState = () => {
      setOpenMenu(null);
      setRoute(resolveRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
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

  const isProView = route === 'pro-connect';

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip">
      {/* Arka Plan */}
      <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden bg-[#F5F5F7] dark:bg-[#08090C] transition-colors duration-200">
        <div
          className="absolute -top-36 left-[-8%] w-[720px] h-[720px] rounded-full opacity-20 dark:opacity-35 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(10,132,255,0.42) 0%, rgba(88,86,214,0.2) 50%, transparent 75%)',
          }}
        />
        <div
          className="absolute bottom-[-25%] right-[-10%] w-[580px] h-[580px] rounded-full opacity-10 dark:opacity-25 blur-[130px]"
          style={{
            background: 'radial-gradient(circle, rgba(88,86,214,0.35) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* Pro çalışma konsolunda üst genel site menüsü gizlenir */}
      {!isProView && (
        <header
          ref={navRef}
          onMouseLeave={() => setOpenMenu(null)}
          className="sticky top-0 z-40 apple-glass border-b border-black/[0.06] dark:border-white/[0.08]"
        >
          {/* Üst Bilgi Şeridi */}
          <div className="border-b border-black/[0.05] dark:border-white/[0.06] bg-black/[0.02] dark:bg-black/25">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-9 flex items-center justify-between text-[11px] sm:text-xs">
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                className="inline-flex items-center gap-2 text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white transition"
              >
                <span className="inline-flex h-4 w-7 items-center rounded-full bg-black/15 dark:bg-white/20 p-0.5 transition">
                  <span
                    className={`h-3 w-3 rounded-full bg-white dark:bg-[#0A84FF] shadow transition-transform ${
                      theme === 'dark' ? 'translate-x-3' : 'translate-x-0'
                    }`}
                  />
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  {theme === 'dark' ? (
                    <>
                      <Moon className="w-3 h-3" /> Koyu
                    </>
                  ) : (
                    <>
                      <Sun className="w-3 h-3 text-[#FF9500]" /> Aydınlık
                    </>
                  )}
                </span>
              </button>

              <a
                href={SUPPORT_PHONE_HREF}
                className="inline-flex items-center gap-1.5 font-medium text-[#6E6E73] dark:text-[#B8B8C2] hover:text-[#1D1D1F] dark:hover:text-white transition"
              >
                <Phone className="w-3 h-3 text-[#0A84FF]" />
                <span>Müşteri Hattı:</span>
                <span className="tabular-nums font-semibold">{SUPPORT_PHONE_DISPLAY}</span>
              </a>
            </div>
          </div>

          {/* Ana Navigasyon */}
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-7">
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className="flex items-center gap-2.5 text-left group shrink-0"
              >
                <div className="h-9 w-9 rounded-xl bg-white dark:bg-white/[0.08] border border-black/10 dark:border-white/15 flex items-center justify-center p-1.5 shadow-sm group-hover:scale-105 transition">
                  <img
                    src="/alaca-logo.svg"
                    alt="Alaca Yazılım"
                    className="alaca-logo-adaptive h-full w-full object-contain"
                  />
                </div>
                <div>
                  <div className="text-[15px] font-bold tracking-tight text-[#1D1D1F] dark:text-white leading-none">
                    AysDesk
                  </div>
                  <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
                    by Alaca Yazılım
                  </div>
                </div>
              </button>

              {/* Açılır Kategoriler */}
              <nav className="hidden md:flex items-center gap-1.5">
                {/* 1. Ürünler */}
                <div
                  className="relative"
                  onMouseEnter={() => setOpenMenu('products')}
                >
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'products' ? null : 'products'))}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                      openMenu === 'products'
                        ? 'text-[#0A84FF] bg-black/[0.04] dark:bg-white/[0.08]'
                        : 'text-[#1D1D1F] dark:text-[#E5E5EA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>Ürünler</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'products' ? 'rotate-180' : ''}`} />
                  </button>
                  {openMenu === 'products' && (
                    <div className="absolute left-0 top-full pt-1.5 w-64 z-50">
                      <div className="rounded-2xl bg-white dark:bg-[#171821] border border-black/10 dark:border-white/15 shadow-2xl p-2 space-y-1">
                        <button
                          type="button"
                          onClick={() => navigateTo('/aysdesk')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <Monitor className="w-4 h-4 text-[#0A84FF]" />
                          <div>
                            <div className="font-semibold">AysDesk</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Hızlı ve kurulumsuz erişim</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo('/pro')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#5856D6]" />
                          <div>
                            <div className="font-semibold">AysDesk Professional</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Destek ekipleri ve cihaz yönetimi</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo('/custom')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <Sliders className="w-4 h-4 text-[#5E5CE6]" />
                          <div>
                            <div className="font-semibold">Özel Marka</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Firmanıza özel EXE üretin</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo('/server')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <Server className="w-4 h-4 text-[#30D158]" />
                          <div>
                            <div className="font-semibold">AysDesk Server</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Kendi sunucunuzda barındırın</div>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. İndir (her biri ilgili ürünün detay sayfasına gider) */}
                <div
                  className="relative"
                  onMouseEnter={() => setOpenMenu('download')}
                >
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'download' ? null : 'download'))}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                      openMenu === 'download'
                        ? 'text-[#0A84FF] bg-black/[0.04] dark:bg-white/[0.08]'
                        : 'text-[#1D1D1F] dark:text-[#E5E5EA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>İndirmeler</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'download' ? 'rotate-180' : ''}`} />
                  </button>
                  {openMenu === 'download' && (
                    <div className="absolute left-0 top-full pt-1.5 w-60 z-50">
                      <div className="rounded-2xl bg-white dark:bg-[#171821] border border-black/10 dark:border-white/15 shadow-2xl p-2 space-y-1">
                        <button
                          type="button"
                          onClick={() => navigateTo('/aysdesk')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <Download className="w-4 h-4 text-[#0A84FF]" />
                          <div>
                            <div className="font-semibold">AysDesk</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Standart masaüstü sayfası</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo('/pro')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <Download className="w-4 h-4 text-[#5856D6]" />
                          <div>
                            <div className="font-semibold">AysDesk Professional</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Kurumsal destek sayfası</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo('/server')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1D1D1F] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition"
                        >
                          <Download className="w-4 h-4 text-[#30D158]" />
                          <div>
                            <div className="font-semibold">AysDesk Server</div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93]">Sunucu indirme &amp; kılavuz</div>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Destek Ekibi Web Konsolu (Pro sayfası değil doğrudan /pro/connect) */}
                <button
                  type="button"
                  onClick={() => navigateTo('/pro')}
                  className={`rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                    route === 'pro-promo'
                      ? 'text-[#5856D6] dark:text-[#A5A4FF] bg-black/[0.04] dark:bg-white/[0.08]'
                      : 'text-[#1D1D1F] dark:text-[#E5E5EA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  AysDesk Pro
                </button>
              </nav>
            </div>

            {/* Sağ Aksiyonlar */}
            <div className="flex items-center gap-2.5">
              <a
                href={SUPPORT_PHONE_HREF}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-4 py-2 text-xs font-semibold shadow-sm transition"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Bize Ulaşın</span>
              </a>
              <button
                type="button"
                onClick={() => navigateTo('/aysdesk')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 dark:border-white/25 hover:bg-black/[0.04] dark:hover:bg-white/[0.08] text-[#1D1D1F] dark:text-white px-4 py-2 text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>İndir</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="md:hidden inline-flex items-center justify-center rounded-lg p-2 border border-black/10 dark:border-white/15 text-[#1D1D1F] dark:text-white"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Mobil Menü */}
          {mobileMenuOpen && (
            <div className="md:hidden border-t border-black/10 dark:border-white/10 bg-white dark:bg-[#13141B] px-4 py-3 space-y-2 text-xs font-medium">
              <button type="button" onClick={() => navigateTo('/')} className="block w-full text-left py-1.5">
                Ana Sayfa
              </button>
              <button type="button" onClick={() => navigateTo('/aysdesk')} className="block w-full text-left py-1.5 font-semibold text-[#0A84FF]">
                AysDesk (İndir)
              </button>
              <button type="button" onClick={() => navigateTo('/pro')} className="block w-full text-left py-1.5">
                AysDesk Professional
              </button>
              <button type="button" onClick={() => navigateTo('/custom')} className="block w-full text-left py-1.5">
                Özel Marka
              </button>
              <button type="button" onClick={() => navigateTo('/server')} className="block w-full text-left py-1.5">
                AysDesk Server
              </button>
              <a href={SUPPORT_PHONE_HREF} className="inline-flex items-center gap-1.5 py-1.5 text-[#0A84FF] font-semibold">
                <Phone className="w-3.5 h-3.5" /> Müşteri Hattı: {SUPPORT_PHONE_DISPLAY}
              </a>
            </div>
          )}
        </header>
      )}

      {/* Ana İçerik */}
      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 ${
          isProView ? 'max-w-[1600px] py-4 sm:py-5' : 'max-w-6xl py-6 sm:py-10'
        }`}
      >
        {route === 'landing' && <LandingPage onNavigate={navigateTo} />}
        {route === 'aysdesk' && <AysDeskProductPage />}
        {route === 'connect' && (
          <WebViewerTab
            serverUrl={defaultServerUrl}
            initialTargetId={proConnectReq?.id}
            initialPassword={proConnectReq?.pass}
            autoConnect={Boolean(proConnectReq)}
            onAutoConnectConsumed={() => setProConnectReq(null)}
          />
        )}
        {route === 'pro-promo' && <ProPromoPage onNavigate={navigateTo} />}
        {route === 'pro-connect' && (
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
              const targetUrl = `/connect?id=${encodeURIComponent(clean)}&auto=1`;
              const opened = window.open(targetUrl, '_blank');
              if (!opened) {
                setProConnectReq({ id: clean, pass });
                navigateTo('/connect');
              }
            }}
          />
        )}
        {route === 'download' && (
          <DownloadSelfHostTab
            serverStatus={serverStatus}
            onGoCustomBuilder={() => navigateTo('/custom')}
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
          <div className="max-w-6xl mx-auto px-5 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6E6E73] dark:text-[#8E8E93]">
            <span className="inline-flex items-center gap-2">
              <img
                src="/alaca-logo.svg"
                alt="Alaca"
                className="alaca-logo-adaptive h-4 w-4 object-contain"
              />
              <span>Powered by AysDesk · Alaca Yazılım</span>
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href={SUPPORT_PHONE_HREF}
                className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F] dark:text-[#E5E5EA] hover:underline"
              >
                <Phone className="w-3.5 h-3.5 text-[#0A84FF]" />
                <span className="tabular-nums">{SUPPORT_PHONE_DISPLAY}</span>
              </a>
              <button type="button" onClick={() => navigateTo('/aysdesk')} className="hover:underline">
                AysDesk
              </button>
              <button type="button" onClick={() => navigateTo('/pro')} className="hover:underline">
                Professional
              </button>
              <button type="button" onClick={() => navigateTo('/custom')} className="hover:underline">
                Özel Marka
              </button>
              <button type="button" onClick={() => navigateTo('/server')} className="hover:underline">
                Sunucu
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

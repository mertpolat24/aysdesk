import React, { useEffect, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, Download, Monitor, ShieldCheck } from 'lucide-react';

interface EnrollInfo {
  valid: boolean;
  code?: string;
  customerName?: string;
  machineAlias?: string | null;
  expiresAt?: string;
  latestVersion?: string;
  directDownloadUrl?: string;
  message?: string;
}

interface Props {
  code: string;
}

export const EnrollDownloadPage: React.FC<Props> = ({ code }) => {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<EnrollInfo | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    fetch(`/api/enroll-info/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const data = (await r.json()) as EnrollInfo;
        setInfo(data);
      })
      .catch(() => {
        setInfo({ valid: false, message: 'Bağlantı bilgisi yüklenemedi.' });
      })
      .finally(() => setLoading(false));
  }, [code]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#F5F5F7] dark:bg-[#09090C] text-[#1D1D1F] dark:text-[#F5F5F7]">
      <div className="w-full max-w-lg rounded-[28px] bg-white dark:bg-[#16161C] border border-black/[0.06] dark:border-white/10 shadow-2xl p-7 sm:p-9 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/15 flex items-center justify-center p-2">
            <img
              src="/alaca-logo.svg"
              alt="Alaca Yazılım"
              className="alaca-logo-adaptive h-full w-full object-contain"
            />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight leading-none">AysDesk Uzak Destek</div>
            <div className="text-xs text-[#6E6E73] dark:text-[#8E8E93] mt-1">Alaca Yazılım Kurumsal Destek</div>
          </div>
        </div>

        {loading ? (
          <div className="py-10 flex flex-col items-center gap-3 text-sm text-[#6E6E73] dark:text-[#A1A1A6]">
            <div className="h-7 w-7 rounded-full border-2 border-[#0A84FF]/30 border-t-[#0A84FF] animate-spin" />
            <span>Kurulum bilgileri doğrulanıyor...</span>
          </div>
        ) : !info?.valid ? (
          <div className="rounded-2xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 p-5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#FF3B30] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[#D70015] dark:text-[#FF6961]">
                Bağlantı Geçersiz veya Süresi Dolmuş
              </div>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
                {info?.message || 'Lütfen destek ekibimizden yeni bir indirme bağlantısı talep edin.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.05] dark:border-white/[0.08] p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                Özel Kurulum Paketi
              </div>
              <div className="flex items-center gap-2.5 text-base font-semibold">
                <Building2 className="w-4 h-4 text-[#0A84FF] shrink-0" />
                <span>{info.customerName}</span>
              </div>
              {info.machineAlias && (
                <div className="flex items-center gap-2.5 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                  <Monitor className="w-3.5 h-3.5 text-[#0A84FF] shrink-0" />
                  <span>
                    Tanımlı Cihaz Adı: <b className="text-[#1D1D1F] dark:text-white">{info.machineAlias}</b>
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <a
                href={info.directDownloadUrl || `/api/download/enrolled/${code}`}
                onClick={() => setDownloaded(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white py-3.5 px-6 text-sm font-semibold shadow-lg shadow-[#0A84FF]/25 transition active:scale-[0.99]"
              >
                <Download className="w-4 h-4" />
                <span>
                  AysDesk İndir{info.latestVersion ? ` (v${info.latestVersion})` : ''}
                </span>
              </a>

              {downloaded && (
                <div className="rounded-xl bg-[#30D158]/12 border border-[#30D158]/25 px-4 py-2.5 text-xs text-[#1D7A36] dark:text-[#30D158] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>İndirme başladı. İnen dosyaya çift tıklamanız yeterlidir; cihaz otomatik eşleşecektir.</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-3">
                <div className="font-semibold text-[#1D1D1F] dark:text-white mb-0.5">1. İndirin</div>
                Yukarıdaki butona basıp kurulumsuz uygulamayı indirin.
              </div>
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-3">
                <div className="font-semibold text-[#1D1D1F] dark:text-white mb-0.5">2. Çift Tıklayın</div>
                Ekstra ayar gerekmez; cihazınız destek ekibine otomatik tanımlanır.
              </div>
            </div>

            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-[11px] text-[#8E8E93]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0A84FF]" />
                Uçtan uca şifreli · Kurulumsuz
              </span>
              <span>Powered by AysDesk · Alaca Yazılım</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  GlobeLock,
  Monitor,
  RefreshCw,
  Save,
} from 'lucide-react';
import type { AuditLogEntry, PeerInfo } from '@aysdesk/shared';
import { formatAysId } from '@aysdesk/shared';

interface Props {
  onConnectPeer: (id: string) => void;
}

export const AdminTab: React.FC<Props> = ({ onConnectPeer }) => {
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [publicKey, setPublicKey] = useState('');
  const [lanOnly, setLanOnly] = useState(false);
  const [whitelistText, setWhitelistText] = useState('');
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadAll = async () => {
    try {
      const [statusRes, peersRes, logsRes, secRes] = await Promise.all([
        fetch('/api/status').then((r) => r.json()),
        fetch('/api/peers').then((r) => r.json()),
        fetch('/api/logs').then((r) => r.json()),
        fetch('/api/security').then((r) => r.json()),
      ]);
      setPublicKey(statusRes.publicKey || '');
      setPeers(peersRes.peers || []);
      setLogs(logsRes.logs || []);
      setLanOnly(Boolean(secRes.lanOnlyMode));
      setWhitelistText((secRes.ipWhitelist || []).join('\n'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 5000);
    return () => clearInterval(timer);
  }, []);

  const saveSecurity = async () => {
    const ipWhitelist = whitelistText
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    await fetch('/api/security', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lanOnlyMode: lanOnly, ipWhitelist }),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            Sunucu & Güvenlik Yönetimi
          </h1>
          <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
            Bağlı cihazları izleyin, IP kısıtlamalarını yönetin ve oturum kayıtlarını denetleyin.
          </p>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] border border-white/10 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-white/[0.13] transition self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Yenile
        </button>
      </div>

      {/* Üst Metrik Kartları */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="apple-card p-5">
          <span className="text-xs font-medium text-[#8E8E93]">Çevrimiçi Cihazlar</span>
          <p className="text-3xl font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">{peers.length}</p>
        </div>
        <div className="apple-card p-5">
          <span className="text-xs font-medium text-[#8E8E93]">Ağ Politikası</span>
          <p className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mt-2">
            {lanOnly ? 'Sadece Yerel Ağ (LAN-Only)' : 'Genel / Whitelist Kontrollü'}
          </p>
        </div>
        <div className="apple-card p-5">
          <span className="text-xs font-medium text-[#8E8E93]">Sunucu Public Key</span>
          <div className="mt-2 flex items-center justify-between gap-2">
            <code className="text-xs font-mono text-[#64D2FF] truncate">{publicKey || '—'}</code>
            <button
              onClick={() => {
                navigator.clipboard.writeText(publicKey);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="rounded-lg bg-white/[0.08] p-1.5 hover:bg-white/[0.15] transition shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#30D158]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Bağlı Cihazlar */}
        <div className="lg:col-span-7 apple-card p-6">
          <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2 mb-4">
            <Monitor className="w-4 h-4 text-[#0A84FF]" />
            Çevrimiçi Cihazlar (Adres Defteri)
          </h2>
          {peers.length === 0 ? (
            <p className="text-sm text-[#8E8E93] py-8 text-center">
              Henüz bağlı cihaz yok.
            </p>
          ) : (
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
              {peers.map((p) => (
                <div key={p.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#30D158]" />
                      <span className="font-semibold text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {formatAysId(p.id)}
                      </span>
                      <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium uppercase text-[#6E6E73] dark:text-[#A1A1A6]">
                        {p.platform}
                      </span>
                    </div>
                    <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">
                      {p.displayName} · IP: {p.ip}
                    </p>
                  </div>
                  <button
                    onClick={() => onConnectPeer(p.id)}
                    className="rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-4 py-1.5 text-xs font-medium transition"
                  >
                    Bağlan
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Güvenlik ve IP Whitelist */}
        <div className="lg:col-span-5 apple-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
            <GlobeLock className="w-4 h-4 text-[#0A84FF]" />
            IP Kısıtlama & Dış Dünya Kontrolü
          </h2>

          <label className="flex items-center justify-between rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.07] p-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">Dış Dünyaya Kapat (LAN-Only)</span>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">Yalnızca yerel ağ IP&apos;leri bağlanabilir.</p>
            </div>
            <input
              type="checkbox"
              checked={lanOnly}
              onChange={(e) => setLanOnly(e.target.checked)}
              className="h-4 w-4 accent-[#0A84FF]"
            />
          </label>

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
              İzinli IP / CIDR Listesi (Her satıra bir kural)
            </label>
            <textarea
              rows={4}
              value={whitelistText}
              onChange={(e) => setWhitelistText(e.target.value)}
              placeholder={'192.168.1.0/24\n10.0.0.15'}
              className="w-full apple-input p-3 text-xs font-mono"
            />
            <p className="text-[11px] text-[#8E8E93] mt-1">
              Boş bırakılırsa (ve LAN-Only kapalıysa) tüm IP&apos;lere açıktır. Localhost her zaman izinlidir.
            </p>
          </div>

          <button
            onClick={saveSecurity}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1D1D1F] text-white hover:bg-[#333336] dark:bg-white dark:text-[#1D1D1F] dark:hover:bg-white/90 py-2.5 text-xs font-medium transition"
          >
            {saved ? <Check className="w-3.5 h-3.5 text-[#248A3D]" /> : <Save className="w-3.5 h-3.5" />}
            {saved ? 'Güvenlik Kuralları Kaydedildi' : 'Kuralları Uygula'}
          </button>
        </div>
      </div>

      {/* Canlı Audit Logları */}
      <div className="apple-card p-6">
        <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2 mb-4">
          <Activity className="w-4 h-4 text-[#0A84FF]" />
          Denetim Kayıtları (Audit Logs)
        </h2>
        <div className="max-h-64 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
          {logs.length === 0 && (
            <p className="text-[#8E8E93] py-6 text-center">Henüz kayıt oluşmadı.</p>
          )}
          {logs.map((log) => (
            <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#64D2FF] shrink-0">
                  {log.event}
                </span>
                <span className="text-[#1D1D1F] dark:text-[#F5F5F7] truncate">{log.detail}</span>
              </div>
              <span className="text-[#8E8E93] tabular-nums shrink-0">
                {new Date(log.timestamp).toLocaleTimeString('tr-TR')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

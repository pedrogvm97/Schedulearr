'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Heart,
  ExternalLink,
  Terminal,
  Stethoscope,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  IconTabs,
  Switch,
  Select,
  Modal,
  ConfirmDialog,
} from '@/ui/primitives';
import { copyToClipboard, semverCompare } from '@/ui/utils/format';

export function SystemTab({
  allSettings,
  onUpdateSetting,
}: {
  allSettings: Record<string, string>;
  onUpdateSetting: (key: string, value: string | boolean) => Promise<boolean>;
}) {
  const esRef = useRef<EventSource | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [subTab, setSubTab] = useState<'status' | 'doctor'>('status');
  const [versionInfo, setVersionInfo] = useState<any>(null);
  const [releases, setReleases] = useState<any[]>([]);
  const [selfInfo, setSelfInfo] = useState<any>(null);
  const [selectedTag, setSelectedTag] = useState('');
  const [checking, setChecking] = useState(false);

  const [confirmTag, setConfirmTag] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateLogs, setUpdateLogs] = useState<string[]>([]);
  const [troubleshoot, setTroubleshoot] = useState<'socket' | 'perms' | null>(null);

  const loadSystem = useCallback(async () => {
    setChecking(true);
    try {
      const [vRes, rRes, sRes] = await Promise.all([
        fetch('/api/system/version').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/system/releases').then((r) => (r.ok ? r.json() : ({} as any))),
        fetch('/api/system/self').then((r) => (r.ok ? r.json() : null)),
      ]);
      if (vRes) setVersionInfo(vRes);
      const relList = Array.isArray(rRes) ? rRes : rRes?.versions || rRes?.releases || [];
      setReleases(relList);
      if (relList[0]?.tag || relList[0]?.tag_name) {
        setSelectedTag((cur) => cur || relList[0].tag || relList[0].tag_name);
      }
      if (sRes) setSelfInfo(sRes);
    } catch {} finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadSystem();
    return () => {
      esRef.current?.close();
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [loadSystem]);

  const startUpdate = (tag: string) => {
    setConfirmTag(null);
    setUpdating(true);
    setUpdateLogs([`Starting update to ${tag}...`]);
    esRef.current?.close();

    const es = new EventSource(`/api/system/update/stream?tag=${encodeURIComponent(tag)}`);
    esRef.current = es;

    es.addEventListener('log', (ev: any) => {
      try {
        const parsed = JSON.parse(ev.data);
        setUpdateLogs((prev) => [...prev, parsed.message || String(ev.data)]);
      } catch {
        setUpdateLogs((prev) => [...prev, String(ev.data)]);
      }
    });

    es.addEventListener('complete', (ev: any) => {
      es.close();
      try {
        const parsed = JSON.parse(ev.data);
        if (parsed?.success === false) {
          setUpdating(false);
          toast.error(parsed.error || 'Update failed');
          return;
        }
      } catch {}
      setUpdateLogs((prev) => [...prev, 'Restarting container...']);
      const pollReconnect = () => {
        pollTimerRef.current = setTimeout(async () => {
          try {
            const r = await fetch('/api/system/version', { cache: 'no-store' });
            if (r.ok) {
              window.location.reload();
              return;
            }
          } catch {}
          pollReconnect();
        }, 2500);
      };
      pollTimerRef.current = setTimeout(pollReconnect, 4000);
    });

    es.onerror = () => {
      es.close();
      setUpdating(false);
      toast.error('Update stream disconnected');
    };
  };

  const currentVer = versionInfo?.currentVersion || '0.7.2';
  const latestVer = versionInfo?.latestVersion || currentVer;
  const hasUpdate = semverCompare(latestVer, currentVer) > 0;
  const isDowngrade = selectedTag ? semverCompare(selectedTag, currentVer) < 0 : false;
  const isSameTag = selectedTag ? semverCompare(selectedTag, currentVer) === 0 : false;
  const selectedReleaseObj = releases.find((r: any) => (r.tag || r.tag_name || r.name) === selectedTag);
  const displayChangelog = selectedReleaseObj?.changelog || versionInfo?.changelog || '';

  const dockerOk = Boolean(selfInfo?.available ?? versionInfo?.dockerSocketAvailable);
  const permsOk = selfInfo ? selfInfo.isDataWritable !== false && selfInfo.writable !== false : true;
  const dataMountHost =
    (Array.isArray(selfInfo?.mounts) ? selfInfo.mounts.find((m: any) => m.container === '/app/data')?.host : null) ||
    selfInfo?.dataHostPath ||
    '/mnt/user/appdata/schedulearr';

  const permsCmd = `chown -R nobody:users "${dataMountHost}" && chmod -R 775 "${dataMountHost}"`;
  const socketCmd = `docker run -d --name Schedulearr -v /var/run/docker.sock:/var/run/docker.sock -v "${dataMountHost}:/app/data" -p 3010:3010 ghcr.io/pedrogvm97/schedulearr:latest`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IconTabs
          activeId={subTab}
          onChange={(id) => setSubTab(id as 'status' | 'doctor')}
          items={[
            { id: 'status', icon: <Terminal />, title: 'Updates & changelog' },
            { id: 'doctor', icon: <Stethoscope />, title: 'Setup diagnostics' },
          ]}
        />
        <IconButton icon={<RefreshCw />} title="Check system status" loading={checking} onClick={() => void loadSystem()} />
      </div>

      {subTab === 'status' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card className="space-y-1">
              <div className="text-sm text-[#aeb8c9]">Current</div>
              <div className="text-2xl font-mono font-semibold text-white">v{currentVer}</div>
            </Card>
            <Card className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm text-[#aeb8c9]">Latest</div>
                <div className="text-2xl font-mono font-semibold text-[#14b8a6]">v{latestVer}</div>
              </div>
              {hasUpdate && (
                <IconButton
                  icon={<Download />}
                  title={`Update to v${latestVer}`}
                  variant="primary"
                  loading={updating}
                  onClick={() => setConfirmTag(`v${latestVer}`)}
                />
              )}
            </Card>
          </div>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Switch
                  checked={allSettings.auto_update_enabled === 'true'}
                  onChange={(v) => void onUpdateSetting('auto_update_enabled', v)}
                  title="Enable automatic updates"
                />
                <span className="text-base font-medium text-white">Auto-Update</span>
              </div>

              <div className="flex items-end gap-2">
                <Select
                  label="Version"
                  value={selectedTag}
                  onChange={setSelectedTag}
                  disabled={releases.length === 0}
                  title="Select any release or previous version to install or downgrade"
                  options={
                    releases.length > 0
                      ? releases.map((r: any) => {
                          const t = r.tag || r.tag_name || r.name;
                          const isCur = semverCompare(t, currentVer) === 0;
                          return { value: t, label: isCur ? `${t} (Current)` : t };
                        })
                      : [{ value: `v${currentVer}`, label: `v${currentVer} (Current)` }]
                  }
                  className="w-52"
                />
                <IconButton
                  icon={<Download />}
                  title={
                    isDowngrade
                      ? `Downgrade to ${selectedTag}`
                      : isSameTag
                        ? `Reinstall ${selectedTag}`
                        : `Install ${selectedTag}`
                  }
                  variant={isDowngrade ? 'warning' : 'primary'}
                  loading={updating}
                  disabled={!selectedTag}
                  onClick={() => setConfirmTag(selectedTag)}
                />
              </div>
            </div>

            {updateLogs.length > 0 && (
              <pre className="p-4 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#5eead4] max-h-60 overflow-y-auto whitespace-pre-wrap">
                {updateLogs.join('\n')}
              </pre>
            )}
          </Card>

          {displayChangelog && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-semibold text-white">Changelog</span>
                  {selectedTag && <Badge tone="neutral">{selectedTag}</Badge>}
                </div>
                <a
                  href="https://github.com/pedrogvm97/Schedulearr/commits/main"
                  target="_blank"
                  rel="noreferrer"
                  title="Open GitHub commits"
                  className="text-[#14b8a6] hover:text-[#2dd4bf]"
                >
                  <ExternalLink className="w-5 h-5" />
                </a>
              </div>
              <pre className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] text-sm font-mono text-[#cbd4e1] max-h-96 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {displayChangelog}
              </pre>
            </Card>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {dockerOk ? (
                <CheckCircle2 className="w-6 h-6 text-[#22c55e]" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-[#f59e0b]" />
              )}
              <div>
                <div className="text-lg font-semibold text-white">Docker</div>
                <Badge tone={dockerOk ? 'ok' : 'warn'}>
                  {dockerOk ? 'OK' : 'Missing'}
                </Badge>
              </div>
            </div>
            {!dockerOk && (
              <IconButton icon={<Terminal />} title="View Docker socket fix" size="sm" onClick={() => setTroubleshoot('socket')} />
            )}
          </Card>

          <Card className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {permsOk ? (
                <CheckCircle2 className="w-6 h-6 text-[#22c55e]" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-[#ef4444]" />
              )}
              <div>
                <div className="text-lg font-semibold text-white">Permissions</div>
                <Badge tone={permsOk ? 'ok' : 'danger'}>
                  {permsOk ? 'OK' : 'Read-Only'}
                </Badge>
              </div>
            </div>
            <IconButton icon={<Terminal />} title="View folder permissions command" size="sm" onClick={() => setTroubleshoot('perms')} />
          </Card>
        </div>
      )}

      {/* Support Link */}
      <Card padding="sm" className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/author.png" alt="Author" className="w-10 h-10 rounded-full object-cover border border-white/[0.1]" />
          <span className="text-base font-semibold text-white">Schedulearr</span>
        </div>
        <a
          href="https://ko-fi.com/flash4k"
          target="_blank"
          rel="noreferrer"
          title="Support on Ko-fi"
          className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-[#1b212b] border border-white/[0.1] text-[#fca5a5] hover:bg-[#232b38]"
        >
          <Heart className="w-5 h-5" />
        </a>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmTag)}
        onClose={() => setConfirmTag(null)}
        onConfirm={() => {
          if (confirmTag) startUpdate(confirmTag);
        }}
        title="Update"
        message={`Install ${confirmTag}?`}
        variant={isDowngrade ? 'warning' : 'primary'}
      />

      <Modal open={troubleshoot !== null} onClose={() => setTroubleshoot(null)} title="Command" size="lg" zIndexClass="z-[350]">
        <div className="space-y-3">
          <pre className="p-4 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#5eead4] whitespace-pre-wrap break-all">
            {troubleshoot === 'socket' ? socketCmd : permsCmd}
          </pre>
          <div className="flex justify-end">
            <IconButton
              icon={<Copy />}
              title="Copy command"
              variant="primary"
              onClick={async () => {
                const ok = await copyToClipboard(troubleshoot === 'socket' ? socketCmd : permsCmd);
                if (ok) toast.success('Copied');
              }}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  Copy,
  Eraser,
  GitMerge,
  Image as ImageIcon,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Sparkles,
  Square,
  Star,
  Trash2,
  Tv,
  Unlink,
  Upload,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  IconTabs,
  MediaThumb,
  Modal,
  ProgressBar,
  SearchBar,
  Select,
  Switch,
  TextButton,
  TextField,
} from '@/ui/primitives';
import { cn, copyToClipboard, formatBytes, formatRelative, safeDate } from '@/ui/utils/format';
import { logClientEvent } from '@/lib/clientLogger';

export interface IptvStreamSource {
  url: string;
  quality: string;
  label: string;
}

export interface IptvLibrary {
  id: string;
  name: string;
  type?: string;
  folders: string[];
}

export interface EpgSyncStatus {
  libraryId: string;
  libraryName?: string;
  status: 'idle' | 'downloading' | 'parsing' | 'saving' | 'scanning_rules' | 'completed' | 'error';
  progressPercent: number;
  message: string;
  programCount: number;
  ruleMatchesCount: number;
  error?: string;
}

const STREAM_QUALITY_OPTIONS = [
  { value: '8K', label: '8K' },
  { value: '4K', label: '4K' },
  { value: '1080p', label: '1080p' },
  { value: '720p', label: '720p' },
  { value: 'SD', label: 'SD' },
  { value: 'HEVC', label: 'HEVC' },
  { value: 'Custom', label: 'Custom' },
];

const SYNC_INTERVAL_OPTIONS = [
  { value: '0', label: 'Manual' },
  { value: '6', label: '6h' },
  { value: '12', label: '12h' },
  { value: '24', label: '24h' },
  { value: '48', label: '48h' },
  { value: '168', label: '168h' },
];

const EPG_SCOPE_OPTIONS = [
  { value: 'shortlists_only', label: 'Shortlists' },
  { value: 'custom_shortlists', label: 'Selected Shortlists' },
  { value: 'custom_groups', label: 'Selected Categories' },
  { value: 'all', label: 'All' },
];

function qualityRank(q?: string): number {
  const l = (q || '').toLowerCase();
  if (l.includes('8k')) return 5;
  if (l.includes('4k') || l.includes('uhd') || l.includes('2160')) return 4;
  if (l.includes('1080') || l.includes('fhd') || l.includes('hevc') || l.includes('raw')) return 3;
  if (l.includes('720') || l.includes('hd')) return 2;
  if (l.includes('backup') || l.includes('alt')) return 0;
  return 1;
}

export function cleanIptvChannelName(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const known = /^(cnn|bbc|tvi|sic|rtp|hbo|fox|mtv|axn|sky|espn|cbs|nbc|abc)/i;
  let cleaned = s;
  if (!known.test(cleaned)) {
    cleaned = cleaned
      .replace(/^(\s*\|?\s*(?:vo|vodafone|meo|nos|nowo|pt|uk|us|es|fr|de|br|it)\s*\|?\s*[:\-|/])+/i, '')
      .replace(/^(\s*\|[a-z0-9]+\|\s*)/i, '')
      .replace(/^(\[[a-z0-9]+\]|\([a-z0-9]+\))\s*/i, '');
  }
  cleaned = cleaned
    .replace(/\b(8k|4k|uhd|fhd|hd|sd|hevc|h\.?265|1080p|720p|576p|480p|2160p|raw|backup|alt|50fps|60fps|vip|feed)\b/gi, '')
    .replace(/\[.*?\]|\(.*?\)/g, '')
    .replace(/[*#=\-_~+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || s;
}

function detectXtreamFromUrl(rawUrl: string): { epgUrl: string; providerName: string } | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return null;
    const u = new URL(trimmed);
    const username = u.searchParams.get('username');
    const password = u.searchParams.get('password');
    if (!username || !password) return null;
    const epgUrl = `${u.protocol}//${u.host}/xmltv.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    const hostBase = u.hostname.replace(/^www\./i, '');
    return { epgUrl, providerName: hostBase || 'IPTV' };
  } catch {
    return null;
  }
}

function normalizeHost(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `http://${trimmed}`;
}

/* ============================================================================
 * 1. AddIptvProviderModal
 * ========================================================================== */

export function AddIptvProviderModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (newLibId?: string) => void;
}) {
  const [mode, setMode] = useState<'url' | 'file' | 'xtream'>('url');
  const [name, setName] = useState('');
  const [m3uUrl, setM3uUrl] = useState('');
  const [epgUrl, setEpgUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [xtreamHost, setXtreamHost] = useState('');
  const [xtreamUser, setXtreamUser] = useState('');
  const [xtreamPass, setXtreamPass] = useState('');
  const [xtreamOutput, setXtreamOutput] = useState<'ts' | 'm3u8'>('ts');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (open) {
      setMode('url');
      setName('');
      setM3uUrl('');
      setEpgUrl('');
      setFile(null);
      setXtreamHost('');
      setXtreamUser('');
      setXtreamPass('');
      setXtreamOutput('ts');
      setShowPass(false);
      setSubmitting(false);
      setErrorMsg('');
      submittingRef.current = false;
    }
  }, [open]);

  const xtreamSuggestion = useMemo(() => {
    if (mode === 'url') {
      return detectXtreamFromUrl(m3uUrl);
    }
    if (mode === 'xtream' && xtreamHost.trim() && xtreamUser.trim() && xtreamPass.trim()) {
      const host = normalizeHost(xtreamHost);
      try {
        const u = new URL(host);
        return {
          epgUrl: `${host}/xmltv.php?username=${encodeURIComponent(xtreamUser.trim())}&password=${encodeURIComponent(xtreamPass.trim())}`,
          providerName: u.hostname.replace(/^www\./i, '') || 'Xtream',
        };
      } catch {
        return null;
      }
    }
    return null;
  }, [mode, m3uUrl, xtreamHost, xtreamUser, xtreamPass]);

  const applyXtreamSuggestion = () => {
    if (!xtreamSuggestion) return;
    setEpgUrl(xtreamSuggestion.epgUrl);
    if (!name.trim()) setName(xtreamSuggestion.providerName);
    toast.success('Applied Xtream EPG');
  };

  const canSubmit = useMemo(() => {
    if (submitting || !name.trim()) return false;
    if (mode === 'url') return m3uUrl.trim().startsWith('http://') || m3uUrl.trim().startsWith('https://');
    if (mode === 'file') return Boolean(file);
    return Boolean(xtreamHost.trim() && xtreamUser.trim() && xtreamPass.trim());
  }, [submitting, name, mode, m3uUrl, file, xtreamHost, xtreamUser, xtreamPass]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSubmit || submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg('');

    let createdLibId: string | undefined;

    try {
      let resolvedM3u = '';
      let resolvedEpg = epgUrl.trim();

      if (mode === 'url') {
        resolvedM3u = m3uUrl.trim();
        if (!resolvedEpg && xtreamSuggestion) {
          resolvedEpg = xtreamSuggestion.epgUrl;
        }
      } else if (mode === 'xtream') {
        const host = normalizeHost(xtreamHost);
        resolvedM3u = `${host}/get.php?username=${encodeURIComponent(xtreamUser.trim())}&password=${encodeURIComponent(xtreamPass.trim())}&type=m3u_plus&output=${xtreamOutput}`;
        if (!resolvedEpg) {
          resolvedEpg = `${host}/xmltv.php?username=${encodeURIComponent(xtreamUser.trim())}&password=${encodeURIComponent(xtreamPass.trim())}`;
        }
      } else {
        resolvedM3u = 'local_file_upload';
      }

      // Step 1: Create live library entry
      const libRes = await fetch('/api/theater/libraries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          type: 'live',
          folders: [resolvedM3u, resolvedEpg, '24', ''],
        }),
      });
      const libData = await libRes.json().catch(() => ({} as any));
      if (!libRes.ok || !libData?.id) {
        throw new Error(libData?.error || 'Failed to create provider');
      }

      createdLibId = String(libData.id);

      // Step 2: Import channels
      const formData = new FormData();
      formData.append('libraryId', createdLibId);
      if (mode === 'file' && file) {
        formData.append('file', file);
      } else {
        formData.append('url', resolvedM3u);
      }
      if (resolvedEpg) {
        formData.append('epgUrl', resolvedEpg);
      }

      const importRes = await fetch('/api/theater/iptv', {
        method: 'POST',
        body: formData,
      });
      const importData = await importRes.json().catch(() => ({} as any));
      if (!importRes.ok) {
        throw new Error(importData?.error || 'Failed to import playlist');
      }

      logClientEvent('IPTV', 'Added IPTV provider', {
        libraryId: createdLibId,
        mode,
        totalChannels: importData?.totalChannels,
      });
      toast.success(`Added ${name.trim()} (${Number(importData?.totalChannels || 0).toLocaleString()})`);
      window.dispatchEvent(new CustomEvent('theater-libraries-updated'));
      onAdded(createdLibId);
      onClose();
    } catch (err: any) {
      // Automatic cleanup of orphaned library if Step 2 fails
      if (createdLibId) {
        await fetch(`/api/theater/libraries?id=${encodeURIComponent(createdLibId)}`, {
          method: 'DELETE',
        }).catch(() => null);
      }
      const message = err?.message || 'Import failed';
      setErrorMsg(message);
      toast.error(message);
      logClientEvent('IPTV', 'Failed to add IPTV provider', { mode, error: message }, 'error');
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Provider"
      size="md"
      preventClose={submitting}
      headerLeft={<Tv className="w-6 h-6 text-[#14b8a6]" />}
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={submitting} />
          <IconButton
            icon={<Check />}
            title="Import IPTV provider"
            variant="primary"
            loading={submitting}
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
          />
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <IconTabs
            activeId={mode}
            onChange={(id) => {
              setMode(id as 'url' | 'file' | 'xtream');
              setErrorMsg('');
            }}
            items={[
              { id: 'url', icon: <Link2 />, title: 'M3U URL' },
              { id: 'file', icon: <Upload />, title: 'Upload M3U File' },
              { id: 'xtream', icon: <Server />, title: 'Xtream Codes' },
            ]}
          />
          <Badge tone="accent">
            {mode === 'url' ? 'M3U' : mode === 'file' ? 'File' : 'Xtream'}
          </Badge>
        </div>

        <TextField
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Provider"
          disabled={submitting}
        />

        {mode === 'url' && (
          <TextField
            label="M3U URL"
            value={m3uUrl}
            onChange={(e) => setM3uUrl(e.target.value)}
            placeholder="http://.../get.php?username=...&password=..."
            disabled={submitting}
          />
        )}

        {mode === 'file' && (
          <div className="space-y-2">
            <span className="text-sm font-medium text-[#aeb8c9]">File</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".m3u,.m3u8,.txt"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0] || null;
                setFile(picked);
                if (picked && !name.trim()) {
                  setName(picked.name.replace(/\.(m3u8?|txt)$/i, ''));
                }
              }}
            />
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1]">
              <div className="min-w-0 flex-1">
                <div className="text-base font-medium text-[#f4f6f9] truncate">
                  {file ? file.name : '.m3u / .m3u8 / .txt'}
                </div>
                {file && (
                  <div className="text-sm text-[#aeb8c9]">{formatBytes(file.size)}</div>
                )}
              </div>
              <IconButton
                icon={<Upload />}
                title="Choose M3U playlist file"
                variant="default"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
              />
            </div>
          </div>
        )}

        {mode === 'xtream' && (
          <div className="space-y-3">
            <TextField
              label="Host"
              value={xtreamHost}
              onChange={(e) => setXtreamHost(e.target.value)}
              placeholder="http://provider.example:8080"
              disabled={submitting}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField
                label="Username"
                value={xtreamUser}
                onChange={(e) => setXtreamUser(e.target.value)}
                placeholder="Username"
                disabled={submitting}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-[#aeb8c9]">Password</span>
                <div className="flex items-center gap-2">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={xtreamPass}
                    onChange={(e) => setXtreamPass(e.target.value)}
                    placeholder="Password"
                    disabled={submitting}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none disabled:opacity-40"
                  />
                  <IconButton
                    icon={showPass ? <EyeOff /> : <Eye />}
                    title={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((v) => !v)}
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>
            <Select
              label="Output"
              value={xtreamOutput}
              onChange={(v) => setXtreamOutput(v === 'm3u8' ? 'm3u8' : 'ts')}
              options={[
                { value: 'ts', label: 'TS' },
                { value: 'm3u8', label: 'M3U8' },
              ]}
              disabled={submitting}
            />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[#aeb8c9]">EPG URL</span>
            {xtreamSuggestion && (
              <IconButton
                icon={<Sparkles />}
                title="Auto-fill Xtream XMLTV EPG URL and provider name"
                size="sm"
                variant="active"
                onClick={applyXtreamSuggestion}
                disabled={submitting}
              />
            )}
          </div>
          <input
            type="text"
            value={epgUrl}
            onChange={(e) => setEpgUrl(e.target.value)}
            placeholder="http://.../xmltv.php?..."
            disabled={submitting}
            className="w-full h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none disabled:opacity-40"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-sm text-[#fca5a5]">
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

/* ============================================================================
 * 2. IptvSettingsModal
 * ========================================================================== */

export function IptvSettingsModal({
  open,
  onClose,
  library,
  onUpdated,
}: {
  open: boolean;
  onClose: () => void;
  library: { id: string; name: string; folders: string[] } | null;
  onUpdated: () => void;
}) {
  const [name, setName] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [epgUrl, setEpgUrl] = useState('');
  const [intervalHours, setIntervalHours] = useState('24');
  const [lastSync, setLastSync] = useState('');
  const [scopeMode, setScopeMode] = useState<'all' | 'shortlists_only' | 'custom_shortlists' | 'custom_groups'>('all');
  const [selectedShortlistIds, setSelectedShortlistIds] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [groupLimit, setGroupLimit] = useState(80);

  const [shortlists, setShortlists] = useState<Array<{ id: string; name: string; channelIds: string[] }>>([]);
  const [groups, setGroups] = useState<Array<{ name: string; count: number }>>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [saving, setSaving] = useState(false);
  const [reloadingChannels, setReloadingChannels] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Live EPG Sync Progress Modal state
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncProgress, setSyncProgress] = useState<EpgSyncStatus | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPollTimer();
    };
  }, [clearPollTimer]);

  // Re-sync form whenever library or open changes
  useEffect(() => {
    if (!open || !library) return;
    const folders = Array.isArray(library.folders) ? library.folders : [];
    setName(library.name || '');
    setStreamUrl(folders[0] || '');
    setEpgUrl(folders[1] || '');
    setIntervalHours(folders[2] || '24');
    setLastSync(folders[3] || '');
    setGroupSearch('');
    setGroupLimit(80);

    const rawScope = (folders[4] || 'all').trim();
    if (rawScope === 'shortlists_only') {
      setScopeMode('shortlists_only');
      setSelectedShortlistIds([]);
      setSelectedGroups([]);
    } else if (rawScope.startsWith('shortlists:')) {
      setScopeMode('custom_shortlists');
      setSelectedShortlistIds(
        rawScope
          .slice('shortlists:'.length)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
      setSelectedGroups([]);
    } else if (rawScope.startsWith('groups:')) {
      setScopeMode('custom_groups');
      setSelectedGroups(
        rawScope
          .slice('groups:'.length)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
      setSelectedShortlistIds([]);
    } else {
      setScopeMode('all');
      setSelectedShortlistIds([]);
      setSelectedGroups([]);
    }
  }, [open, library]);

  // Load shortlists and full group list for this library
  useEffect(() => {
    if (!open || !library?.id) return;
    let active = true;
    setLoadingMeta(true);
    Promise.all([
      fetch(`/api/theater/iptv/shortlists?libraryId=${encodeURIComponent(library.id)}`)
        .then((r) => (r.ok ? r.json() : ({} as any)))
        .catch(() => ({} as any)),
      fetch(`/api/theater/iptv?libraryId=${encodeURIComponent(library.id)}`)
        .then((r) => (r.ok ? r.json() : ({} as any)))
        .catch(() => ({} as any)),
    ])
      .then(([slData, iptvData]) => {
        if (!active) return;
        setShortlists(Array.isArray(slData?.shortlists) ? slData.shortlists : []);
        setGroups(Array.isArray(iptvData?.groups) ? iptvData.groups : []);
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, [open, library?.id]);

  const xtreamEpgSuggestion = useMemo(() => detectXtreamFromUrl(streamUrl), [streamUrl]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, groupSearch]);

  const visibleGroups = useMemo(
    () => filteredGroups.slice(0, groupLimit),
    [filteredGroups, groupLimit]
  );

  const buildScopeConfig = useCallback((): string => {
    if (scopeMode === 'shortlists_only') return 'shortlists_only';
    if (scopeMode === 'custom_shortlists') {
      return selectedShortlistIds.length > 0
        ? `shortlists:${selectedShortlistIds.join(',')}`
        : 'shortlists_only';
    }
    if (scopeMode === 'custom_groups') {
      return selectedGroups.length > 0 ? `groups:${selectedGroups.join(',')}` : 'all';
    }
    return 'all';
  }, [scopeMode, selectedShortlistIds, selectedGroups]);

  const persistLibraryEdits = async (): Promise<string> => {
    if (!library) throw new Error('No provider selected');
    const scopeConfig = buildScopeConfig();
    const cleanName = name.trim() || library.name;
    const cleanStream = streamUrl.trim();
    const cleanEpg = epgUrl.trim();

    const patchRes = await fetch('/api/theater/libraries', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: library.id,
        name: cleanName,
        folders: [cleanStream, cleanEpg, intervalHours, lastSync, scopeConfig],
      }),
    });
    const patchData = await patchRes.json().catch(() => ({} as any));
    if (!patchRes.ok) {
      throw new Error(patchData?.error || 'Failed to save provider settings');
    }
    return scopeConfig;
  };

  const handleSave = async () => {
    if (!library) return;
    setSaving(true);
    try {
      await persistLibraryEdits();
      const origStream = (library.folders?.[0] || '').trim();
      const nextStream = streamUrl.trim();
      if (nextStream && nextStream !== origStream && nextStream.startsWith('http')) {
        const resyncRes = await fetch('/api/theater/iptv', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            libraryId: library.id,
            resyncChannels: true,
            streamUrl: nextStream,
            epgUrl: epgUrl.trim(),
          }),
        });
        const resyncData = await resyncRes.json().catch(() => ({} as any));
        if (!resyncRes.ok) {
          throw new Error(resyncData?.error || 'Channel resync failed');
        }
      }
      toast.success('Settings saved');
      logClientEvent('IPTV', 'Updated provider settings', { libraryId: library.id });
      window.dispatchEvent(new CustomEvent('theater-libraries-updated'));
      onUpdated();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleReloadChannels = async () => {
    if (!library) return;
    setReloadingChannels(true);
    try {
      await persistLibraryEdits();
      const res = await fetch('/api/theater/iptv', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libraryId: library.id,
          resyncChannels: true,
          streamUrl: streamUrl.trim(),
          epgUrl: epgUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Reload failed');
      toast.success(
        data?.channelCount
          ? `Reloaded ${Number(data.channelCount).toLocaleString()} channels`
          : 'Channels reloaded'
      );
      onUpdated();
    } catch (err: any) {
      toast.error(err?.message || 'Reload failed');
    } finally {
      setReloadingChannels(false);
    }
  };

  const startSyncPolling = useCallback(
    (libId: string) => {
      clearPollTimer();
      pollTimerRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/theater/iptv/epg/sync?libraryId=${encodeURIComponent(libId)}`);
          const data = await res.json().catch(() => ({} as any));
          if (!res.ok) return;
          setSyncProgress(data as EpgSyncStatus);
          if (data?.status === 'completed' || data?.status === 'error') {
            clearPollTimer();
            if (data.status === 'completed') {
              toast.success(data.message || 'EPG synced');
              onUpdated();
            } else {
              toast.error(data.error || data.message || 'EPG sync failed');
            }
          }
        } catch {
          // Keep polling quietly on transient network blips
        }
      }, 1000);
    },
    [clearPollTimer, onUpdated]
  );

  const handleSyncEpgNow = async () => {
    if (!library) return;
    setSaving(true);
    try {
      const scopeConfig = await persistLibraryEdits();
      const res = await fetch('/api/theater/iptv/epg/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libraryId: library.id,
          epgUrl: epgUrl.trim(),
          intervalHours,
          scopeConfig,
          background: true,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Failed to start EPG sync');

      setSyncProgress(
        data?.status || {
          libraryId: library.id,
          libraryName: name || library.name,
          status: 'downloading',
          progressPercent: 10,
          message: 'Downloading XMLTV',
          programCount: 0,
          ruleMatchesCount: 0,
        }
      );
      setSyncModalOpen(true);
      startSyncPolling(library.id);
    } catch (err: any) {
      toast.error(err?.message || 'EPG sync failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProvider = async () => {
    if (!library) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/theater/libraries?id=${encodeURIComponent(library.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      toast.success('Provider deleted');
      logClientEvent('IPTV', 'Deleted IPTV provider', { libraryId: library.id });
      window.dispatchEvent(new CustomEvent('theater-libraries-updated'));
      setConfirmDeleteOpen(false);
      onUpdated();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const toggleGroupSelection = (gName: string) => {
    setSelectedGroups((prev) =>
      prev.includes(gName) ? prev.filter((x) => x !== gName) : [...prev, gName]
    );
  };

  const toggleShortlistSelection = (slId: string) => {
    setSelectedShortlistIds((prev) =>
      prev.includes(slId) ? prev.filter((x) => x !== slId) : [...prev, slId]
    );
  };

  if (!open || !library) return null;

  const isSyncActive =
    syncProgress &&
    ['downloading', 'parsing', 'saving', 'scanning_rules'].includes(syncProgress.status);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={library.name || 'Provider'}
        size="lg"
        headerLeft={<Server className="w-6 h-6 text-[#14b8a6]" />}
        headerRight={
          <IconButton
            icon={<Trash2 />}
            title="Delete provider"
            variant="danger"
            size="sm"
            onClick={() => setConfirmDeleteOpen(true)}
            disabled={saving || reloadingChannels}
          />
        }
        footer={
          <div className="flex items-center justify-between gap-2 w-full flex-wrap">
            <div className="flex items-center gap-2">
              <IconButton
                icon={<RefreshCw />}
                title="Reload channel list from provider"
                variant="default"
                loading={reloadingChannels}
                disabled={saving}
                onClick={() => void handleReloadChannels()}
              />
              <IconButton
                icon={<Tv />}
                title="Save and sync EPG guide now"
                variant="active"
                loading={saving && syncModalOpen}
                disabled={saving || reloadingChannels}
                onClick={() => void handleSyncEpgNow()}
              />
            </div>
            <div className="flex items-center gap-2">
              <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={saving} />
              <IconButton
                icon={<Save />}
                title="Save settings"
                variant="primary"
                loading={saving}
                disabled={reloadingChannels}
                onClick={() => void handleSave()}
              />
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Provider"
            />
            <Select
              label="Interval"
              value={intervalHours}
              onChange={setIntervalHours}
              options={SYNC_INTERVAL_OPTIONS}
            />
          </div>

          <TextField
            label="Stream URL"
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            placeholder="http://.../get.php?..."
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#aeb8c9]">EPG URL</span>
              {xtreamEpgSuggestion && (
                <IconButton
                  icon={<Sparkles />}
                  title="Auto-suggest Xtream XMLTV URL"
                  size="sm"
                  variant="active"
                  onClick={() => {
                    setEpgUrl(xtreamEpgSuggestion.epgUrl);
                    toast.success('Suggested Xtream EPG');
                  }}
                />
              )}
            </div>
            <input
              type="text"
              value={epgUrl}
              onChange={(e) => setEpgUrl(e.target.value)}
              placeholder="http://.../xmltv.php?..."
              className="w-full h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
            />
          </div>

          {lastSync && safeDate(lastSync) && (
            <div className="flex items-center gap-2">
              <Badge tone="neutral">{formatRelative(lastSync)}</Badge>
            </div>
          )}

          <Select
            label="EPG Scope"
            value={scopeMode}
            onChange={(v) => setScopeMode(v as typeof scopeMode)}
            options={EPG_SCOPE_OPTIONS}
          />

          {scopeMode === 'custom_shortlists' && (
            <Card padding="sm" className="bg-[#0d1016] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#cbd4e1]">Shortlists</span>
                <Badge tone="accent">{selectedShortlistIds.length}</Badge>
              </div>
              {loadingMeta ? (
                <div className="text-sm text-[#aeb8c9]">Loading...</div>
              ) : shortlists.length === 0 ? (
                <div className="text-sm text-[#7f8ba0]">None</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {shortlists.map((sl) => {
                    const active = selectedShortlistIds.includes(sl.id);
                    return (
                      <button
                        key={sl.id}
                        type="button"
                        onClick={() => toggleShortlistSelection(sl.id)}
                        className={cn(
                          'flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer',
                          active
                            ? 'bg-[#14b8a6]/15 border-[#14b8a6]/50 text-[#f4f6f9]'
                            : 'bg-[#11141a] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.16]'
                        )}
                      >
                        <span className="text-sm font-medium truncate">{sl.name}</span>
                        <Badge tone={active ? 'accent' : 'neutral'}>{sl.channelIds?.length || 0}</Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {scopeMode === 'custom_groups' && (
            <Card padding="sm" className="bg-[#0d1016] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Badge tone="accent">{selectedGroups.length}</Badge>
                  <Badge tone="neutral">{filteredGroups.length}</Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <IconButton
                    icon={<CheckSquare />}
                    title="Select all matching categories"
                    size="sm"
                    onClick={() =>
                      setSelectedGroups((prev) =>
                        Array.from(new Set([...prev, ...filteredGroups.map((g) => g.name)]))
                      )
                    }
                  />
                  <IconButton
                    icon={<Square />}
                    title="Clear matching categories"
                    size="sm"
                    onClick={() => {
                      const drop = new Set(filteredGroups.map((g) => g.name));
                      setSelectedGroups((prev) => prev.filter((g) => !drop.has(g)));
                    }}
                  />
                </div>
              </div>

              <SearchBar
                value={groupSearch}
                onChange={(v) => {
                  setGroupSearch(v);
                  setGroupLimit(80);
                }}
                placeholder="Category"
                title="Filter categories"
              />

              {loadingMeta ? (
                <div className="text-sm text-[#aeb8c9]">Loading...</div>
              ) : filteredGroups.length === 0 ? (
                <div className="text-sm text-[#7f8ba0]">None</div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                    {visibleGroups.map((g) => {
                      const active = selectedGroups.includes(g.name);
                      return (
                        <button
                          key={g.name}
                          type="button"
                          onClick={() => toggleGroupSelection(g.name)}
                          className={cn(
                            'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer min-w-0',
                            active
                              ? 'bg-[#14b8a6]/15 border-[#14b8a6]/50 text-[#f4f6f9]'
                              : 'bg-[#11141a] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.16]'
                          )}
                        >
                          <span className="text-sm font-medium truncate">{g.name}</span>
                          <Badge tone={active ? 'accent' : 'neutral'}>{g.count}</Badge>
                        </button>
                      );
                    })}
                  </div>
                  {filteredGroups.length > groupLimit && (
                    <div className="flex justify-center pt-1">
                      <TextButton
                        size="sm"
                        onClick={() => setGroupLimit((n) => n + 100)}
                      >
                        +{Math.min(100, filteredGroups.length - groupLimit)}
                      </TextButton>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      </Modal>

      <Modal
        open={syncModalOpen}
        onClose={() => {
          clearPollTimer();
          setSyncModalOpen(false);
        }}
        title="EPG Sync"
        size="sm"
        zIndexClass="z-[260]"
        headerLeft={<Tv className="w-6 h-6 text-[#14b8a6]" />}
        footer={
          <TextButton
            variant={isSyncActive ? 'default' : 'primary'}
            onClick={() => {
              clearPollTimer();
              setSyncModalOpen(false);
            }}
          >
            {isSyncActive ? 'Background' : 'Done'}
          </TextButton>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Badge
              tone={
                syncProgress?.status === 'completed'
                  ? 'ok'
                  : syncProgress?.status === 'error'
                  ? 'danger'
                  : 'accent'
              }
            >
              {syncProgress?.status || 'idle'}
            </Badge>
            <span className="text-base font-semibold tabular-nums text-[#f4f6f9]">
              {syncProgress?.progressPercent ?? 0}%
            </span>
          </div>
          <ProgressBar
            percent={syncProgress?.progressPercent ?? 0}
            tone={
              syncProgress?.status === 'completed'
                ? 'ok'
                : syncProgress?.status === 'error'
                ? 'danger'
                : 'accent'
            }
            height="lg"
          />
          {syncProgress?.message && (
            <div className="text-sm text-[#cbd4e1] break-words">{syncProgress.message}</div>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone="neutral">{(syncProgress?.programCount || 0).toLocaleString()}</Badge>
            {(syncProgress?.ruleMatchesCount || 0) > 0 && (
              <Badge tone="info">DVR {syncProgress?.ruleMatchesCount}</Badge>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteProvider}
        title="Delete Provider"
        message={library.name}
        variant="danger"
        confirmTitle="Delete provider"
        loading={deleting}
      />
    </>
  );
}

/* ============================================================================
 * 3. IptvAutoGroupingModal
 * ========================================================================== */

interface AutoGroupCandidate {
  key: string;
  groupName: string;
  masterName: string;
  primaryChannelId: string;
  channelIds: string[];
  selected: boolean;
}

export function IptvAutoGroupingModal({
  open,
  onClose,
  libraryId,
  channels,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  libraryId: string;
  channels: any[];
  onApplied: () => void;
}) {
  const [candidates, setCandidates] = useState<AutoGroupCandidate[]>([]);
  const [search, setSearch] = useState('');
  const [renderLimit, setRenderLimit] = useState(40);
  const [addingToKey, setAddingToKey] = useState<string | null>(null);
  const [sourceSearch, setSourceSearch] = useState('');
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [applyingBatch, setApplyingBatch] = useState(false);

  const channelById = useMemo(() => {
    const map = new Map<string, any>();
    for (const c of channels || []) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [channels]);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setRenderLimit(40);
    setAddingToKey(null);
    setSourceSearch('');

    const clusters = new Map<string, { groupName: string; masterName: string; list: any[] }>();
    for (const ch of channels || []) {
      if (!ch?.id) continue;
      const gName = (ch.group || 'General').trim();
      const cleaned = cleanIptvChannelName(ch.cleanName || ch.name || '');
      const normName = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
      const normGroup = gName.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!normName) continue;
      const key = `${normGroup}:::${normName}`;
      if (!clusters.has(key)) {
        clusters.set(key, { groupName: gName, masterName: cleaned, list: [] });
      }
      clusters.get(key)!.list.push(ch);
    }

    const list: AutoGroupCandidate[] = [];
    for (const [key, entry] of clusters.entries()) {
      if (entry.list.length < 2) continue;
      const sorted = [...entry.list].sort((a, b) => {
        const qa = qualityRank(a.streams?.[0]?.quality || a.name);
        const qb = qualityRank(b.streams?.[0]?.quality || b.name);
        return qb - qa;
      });
      list.push({
        key,
        groupName: entry.groupName,
        masterName: entry.masterName,
        primaryChannelId: sorted[0].id,
        channelIds: sorted.map((c) => c.id),
        selected: true,
      });
    }
    list.sort((a, b) => b.channelIds.length - a.channelIds.length || a.masterName.localeCompare(b.masterName));
    setCandidates(list);
  }, [open, channels]);

  const assignedChannelIds = useMemo(() => {
    const set = new Set<string>();
    for (const g of candidates) {
      for (const cid of g.channelIds) set.add(cid);
    }
    return set;
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (g) =>
        g.masterName.toLowerCase().includes(q) ||
        g.groupName.toLowerCase().includes(q) ||
        g.channelIds.some((id) => {
          const ch = channelById.get(id);
          return ch && String(ch.name || '').toLowerCase().includes(q);
        })
    );
  }, [candidates, search, channelById]);

  const visibleCandidates = useMemo(
    () => filteredCandidates.slice(0, renderLimit),
    [filteredCandidates, renderLimit]
  );

  const selectedCount = useMemo(
    () => candidates.filter((g) => g.selected && g.channelIds.length >= 2).length,
    [candidates]
  );

  const availableAddChannels = useMemo(() => {
    if (!addingToKey) return [];
    const q = sourceSearch.trim().toLowerCase();
    const out: any[] = [];
    for (const ch of channels || []) {
      if (!ch?.id || assignedChannelIds.has(ch.id)) continue;
      if (
        !q ||
        String(ch.name || '').toLowerCase().includes(q) ||
        String(ch.group || '').toLowerCase().includes(q)
      ) {
        out.push(ch);
        if (out.length >= 30) break;
      }
    }
    return out;
  }, [addingToKey, sourceSearch, channels, assignedChannelIds]);

  const updateGroup = (key: string, fn: (g: AutoGroupCandidate) => AutoGroupCandidate) => {
    setCandidates((prev) => prev.map((g) => (g.key === key ? fn(g) : g)));
  };

  const handleRemoveSource = (groupKey: string, channelId: string) => {
    setCandidates((prev) =>
      prev
        .map((g) => {
          if (g.key !== groupKey) return g;
          const nextIds = g.channelIds.filter((id) => id !== channelId);
          const nextPrimary = g.primaryChannelId === channelId ? nextIds[0] || '' : g.primaryChannelId;
          return { ...g, channelIds: nextIds, primaryChannelId: nextPrimary };
        })
        .filter((g) => g.channelIds.length >= 2)
    );
  };

  const handleAddSource = (groupKey: string, channelId: string) => {
    if (assignedChannelIds.has(channelId)) return;
    updateGroup(groupKey, (g) => ({
      ...g,
      channelIds: [...g.channelIds, channelId],
    }));
  };

  const runMerge = async (items: AutoGroupCandidate[], singleKey?: string) => {
    const valid = items.filter((g) => g.primaryChannelId && g.channelIds.length >= 2);
    if (valid.length === 0) return;

    if (singleKey) setApplyingKey(singleKey);
    else setApplyingBatch(true);

    try {
      const batchMerges = valid.map((g) => ({
        primaryChannelId: g.primaryChannelId,
        channelsToMergeIds: g.channelIds.filter((id) => id !== g.primaryChannelId),
        newName: g.masterName.trim() || undefined,
      }));

      const res = await fetch('/api/theater/iptv/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ libraryId, batchMerges }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Merge failed');

      toast.success(data?.message || `Merged ${valid.length}`);
      logClientEvent('IPTV', 'Auto-grouped channels', {
        libraryId,
        groups: valid.length,
      });

      if (singleKey) {
        setCandidates((prev) => prev.filter((g) => g.key !== singleKey));
        onApplied();
      } else {
        onApplied();
        onClose();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Merge failed');
    } finally {
      setApplyingKey(null);
      setApplyingBatch(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Auto-Group"
      size="xl"
      headerLeft={<Layers className="w-6 h-6 text-[#14b8a6]" />}
      headerRight={<Badge tone="accent">{candidates.length}</Badge>}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <Badge tone="neutral">{selectedCount}</Badge>
          <div className="flex items-center gap-2">
            <IconButton icon={<X />} title="Close" onClick={onClose} disabled={applyingBatch} />
            <IconButton
              icon={<GitMerge />}
              title="Apply selected channel merges"
              variant="primary"
              badge={selectedCount}
              badgeTone="neutral"
              loading={applyingBatch}
              disabled={selectedCount === 0}
              onClick={() => void runMerge(candidates.filter((g) => g.selected))}
            />
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <SearchBar
            value={search}
            onChange={(v) => {
              setSearch(v);
              setRenderLimit(40);
            }}
            placeholder="Search"
            title="Filter candidate groups"
            className="flex-1 min-w-[200px]"
          />
          <IconButton
            icon={<CheckSquare />}
            title="Select all filtered groups"
            onClick={() => {
              const keys = new Set(filteredCandidates.map((g) => g.key));
              setCandidates((prev) => prev.map((g) => (keys.has(g.key) ? { ...g, selected: true } : g)));
            }}
          />
          <IconButton
            icon={<Square />}
            title="Deselect all filtered groups"
            onClick={() => {
              const keys = new Set(filteredCandidates.map((g) => g.key));
              setCandidates((prev) => prev.map((g) => (keys.has(g.key) ? { ...g, selected: false } : g)));
            }}
          />
        </div>

        {filteredCandidates.length === 0 ? (
          <EmptyState icon={<Layers />} title="No Duplicates" />
        ) : (
          <div className="space-y-3">
            {visibleCandidates.map((group) => (
              <Card key={group.key} padding="sm" className="bg-[#0d1016] space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <IconButton
                    icon={group.selected ? <CheckSquare /> : <Square />}
                    title={group.selected ? 'Exclude from batch merge' : 'Include in batch merge'}
                    size="sm"
                    active={group.selected}
                    onClick={() =>
                      updateGroup(group.key, (g) => ({ ...g, selected: !g.selected }))
                    }
                  />
                  <input
                    type="text"
                    value={group.masterName}
                    onChange={(e) =>
                      updateGroup(group.key, (g) => ({ ...g, masterName: e.target.value }))
                    }
                    title="Master channel name"
                    className="flex-1 min-w-[160px] h-10 px-3 rounded-lg bg-[#0b0d10] border border-white/[0.1] text-base font-semibold text-[#f4f6f9] focus:border-[#14b8a6] focus:outline-none"
                  />
                  <Badge tone="neutral">{group.groupName}</Badge>
                  <Badge tone="accent">{group.channelIds.length}</Badge>
                  <IconButton
                    icon={<Plus />}
                    title="Add channel source to this group"
                    size="sm"
                    active={addingToKey === group.key}
                    onClick={() => {
                      setAddingToKey((prev) => (prev === group.key ? null : group.key));
                      setSourceSearch('');
                    }}
                  />
                  <IconButton
                    icon={<GitMerge />}
                    title="Merge this group now"
                    size="sm"
                    variant="primary"
                    loading={applyingKey === group.key}
                    disabled={applyingBatch}
                    onClick={() => void runMerge([group], group.key)}
                  />
                </div>

                <div className="space-y-1.5">
                  {group.channelIds.map((cid) => {
                    const ch = channelById.get(cid);
                    if (!ch) return null;
                    const isPrimary = group.primaryChannelId === cid;
                    return (
                      <div
                        key={cid}
                        className={cn(
                          'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border',
                          isPrimary
                            ? 'bg-[#14b8a6]/12 border-[#14b8a6]/45'
                            : 'bg-[#11141a] border-white/[0.07]'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <IconButton
                            icon={<Star />}
                            title={isPrimary ? 'Primary channel' : 'Set as primary channel'}
                            size="sm"
                            variant={isPrimary ? 'active' : 'ghost'}
                            onClick={() =>
                              updateGroup(group.key, (g) => ({ ...g, primaryChannelId: cid }))
                            }
                          />
                          <MediaThumb
                            src={ch.logo}
                            alt={ch.name}
                            fallback={<Tv className="w-5 h-5" />}
                            className="w-9 h-9 rounded-lg object-contain shrink-0 p-0.5"
                          />
                          <span className="text-sm sm:text-base font-medium text-[#f4f6f9] truncate">
                            {ch.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {ch.streams?.[0]?.quality && (
                            <Badge tone="neutral">{ch.streams[0].quality}</Badge>
                          )}
                          {(ch.streams?.length || 1) > 1 && (
                            <Badge tone="info">{ch.streams.length}</Badge>
                          )}
                          <IconButton
                            icon={<X />}
                            title="Remove channel from group"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleRemoveSource(group.key, cid)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {addingToKey === group.key && (
                  <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.1] space-y-2.5">
                    <SearchBar
                      value={sourceSearch}
                      onChange={setSourceSearch}
                      placeholder="Channel"
                      title="Search unassigned channels to add"
                    />
                    <div className="max-h-44 overflow-y-auto space-y-1.5">
                      {availableAddChannels.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0b0d10] border border-white/[0.07]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-[#f4f6f9] truncate">{ch.name}</div>
                            <div className="text-sm text-[#7f8ba0] truncate">{ch.group}</div>
                          </div>
                          <IconButton
                            icon={<Plus />}
                            title="Add to group"
                            size="sm"
                            variant="active"
                            onClick={() => handleAddSource(group.key, ch.id)}
                          />
                        </div>
                      ))}
                      {availableAddChannels.length === 0 && (
                        <div className="text-sm text-[#7f8ba0] py-2 text-center">None</div>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            ))}

            {filteredCandidates.length > renderLimit && (
              <div className="flex justify-center pt-2">
                <TextButton onClick={() => setRenderLimit((n) => n + 40)}>
                  +{Math.min(40, filteredCandidates.length - renderLimit)}
                </TextButton>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ============================================================================
 * 4. IptvChannelSourcesModal
 * ========================================================================== */

export function IptvChannelSourcesModal({
  open,
  channel,
  libraryId,
  allChannels,
  onClose,
  onChannelUpdated,
}: {
  open: boolean;
  channel: any;
  libraryId: string;
  allChannels: any[];
  onClose: () => void;
  onChannelUpdated: (ch: any) => void;
}) {
  const [streams, setStreams] = useState<IptvStreamSource[]>([]);
  const [pendingMergeIds, setPendingMergeIds] = useState<string[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addUrl, setAddUrl] = useState('');
  const [addQuality, setAddQuality] = useState('1080p');
  const [addLabel, setAddLabel] = useState('');
  const [showMergePicker, setShowMergePicker] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [unlinkingUrl, setUnlinkingUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !channel) return;
    const initial: IptvStreamSource[] =
      Array.isArray(channel.streams) && channel.streams.length > 0
        ? channel.streams.map((s: any) => ({
            url: String(s.url || ''),
            quality: String(s.quality || 'SD'),
            label: String(s.label || s.quality || channel.name || 'Stream'),
          }))
        : channel.url
        ? [{ url: String(channel.url), quality: 'SD', label: String(channel.name || 'Default') }]
        : [];
    setStreams(initial);
    setPendingMergeIds([]);
    setShowAddForm(false);
    setAddUrl('');
    setAddQuality('1080p');
    setAddLabel('');
    setShowMergePicker(false);
    setMergeSearch('');
  }, [open, channel]);

  const savedUrlsSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of channel?.streams || []) {
      if (s?.url) set.add(s.url);
    }
    if (channel?.url) set.add(channel.url);
    return set;
  }, [channel]);

  const mergeCandidates = useMemo(() => {
    if (!showMergePicker || !channel) return [];
    const q = mergeSearch.trim().toLowerCase();
    const exclude = new Set([channel.id, ...pendingMergeIds]);
    const list: any[] = [];
    for (const c of allChannels || []) {
      if (!c?.id || exclude.has(c.id)) continue;
      if (
        !q ||
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.cleanName || '').toLowerCase().includes(q) ||
        String(c.group || '').toLowerCase().includes(q)
      ) {
        list.push(c);
        if (list.length >= 30) break;
      }
    }
    return list;
  }, [showMergePicker, mergeSearch, allChannels, channel, pendingMergeIds]);

  const moveStream = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= streams.length) return;
    setStreams((prev) => {
      const next = [...prev];
      const tmp = next[idx];
      next[idx] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const handleAddStream = () => {
    const cleanUrl = addUrl.trim();
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      toast.error('Invalid URL');
      return;
    }
    if (streams.some((s) => s.url === cleanUrl)) {
      toast.error('Duplicate URL');
      return;
    }
    setStreams((prev) => [
      ...prev,
      {
        url: cleanUrl,
        quality: addQuality,
        label: addLabel.trim() || `${addQuality} (${channel?.name || 'Stream'})`,
      },
    ]);
    setAddUrl('');
    setAddLabel('');
    setShowAddForm(false);
  };

  const handleStageMergeChannel = (other: any) => {
    if (!other?.id || pendingMergeIds.includes(other.id)) return;
    setPendingMergeIds((prev) => [...prev, other.id]);
    const otherStreams: IptvStreamSource[] =
      Array.isArray(other.streams) && other.streams.length > 0
        ? other.streams
        : other.url
        ? [{ url: other.url, quality: 'SD', label: other.name || 'Stream' }]
        : [];
    setStreams((prev) => {
      const next = [...prev];
      for (const s of otherStreams) {
        if (s?.url && !next.some((ex) => ex.url === s.url)) {
          next.push({
            url: s.url,
            quality: s.quality || 'SD',
            label: s.label || other.name || 'Stream',
          });
        }
      }
      return next;
    });
  };

  const handleUnstageMergeChannel = (otherId: string) => {
    setPendingMergeIds((prev) => prev.filter((id) => id !== otherId));
    const other = (allChannels || []).find((c) => c.id === otherId);
    if (other) {
      const urls = new Set<string>(
        (other.streams || []).map((s: any) => s.url).concat(other.url ? [other.url] : [])
      );
      setStreams((prev) => {
        const filtered = prev.filter((s) => savedUrlsSet.has(s.url) || !urls.has(s.url));
        return filtered.length > 0 ? filtered : prev;
      });
    }
  };

  const handleUnlinkStream = async (streamUrl: string) => {
    if (!channel || streams.length <= 1) return;
    if (!savedUrlsSet.has(streamUrl)) {
      setStreams((prev) => prev.filter((s) => s.url !== streamUrl));
      return;
    }
    setUnlinkingUrl(streamUrl);
    try {
      const res = await fetch('/api/theater/iptv/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libraryId,
          action: 'unlink',
          channelId: channel.id,
          streamUrl,
          createSeparateChannel: true,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Unlink failed');
      const nextStreams = streams.filter((s) => s.url !== streamUrl);
      setStreams(nextStreams);
      toast.success('Stream split');
      onChannelUpdated({
        ...channel,
        url: nextStreams[0]?.url || channel.url,
        streams: nextStreams,
      });
    } catch (err: any) {
      toast.error(err?.message || 'Unlink failed');
    } finally {
      setUnlinkingUrl(null);
    }
  };

  const handleSave = async () => {
    if (!channel || streams.length === 0) return;
    setSaving(true);
    try {
      // Consolidate merged channels first so SQLite deletes the absorbed channels
      if (pendingMergeIds.length > 0) {
        const mergeRes = await fetch('/api/theater/iptv/merge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            libraryId,
            primaryChannelId: channel.id,
            channelsToMergeIds: pendingMergeIds,
          }),
        });
        const mergeData = await mergeRes.json().catch(() => ({} as any));
        if (!mergeRes.ok) throw new Error(mergeData?.error || 'Merge failed');
      }

      // Persist exact stream ordering & newly added URLs
      const res = await fetch('/api/theater/iptv/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libraryId,
          primaryChannelId: channel.id,
          reorderedStreams: streams,
          ...(pendingMergeIds.length > 0 ? { channelsToMergeIds: pendingMergeIds } : {}),
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Save failed');

      toast.success('Sources saved');
      logClientEvent('IPTV', 'Updated channel sources', {
        libraryId,
        channelId: channel.id,
        streamsCount: streams.length,
        mergedCount: pendingMergeIds.length,
      });
      onChannelUpdated({
        ...channel,
        url: streams[0]?.url || channel.url,
        streams,
      });
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (!open || !channel) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={channel.cleanName || channel.name || 'Sources'}
      size="lg"
      zIndexClass="z-[260]"
      headerLeft={
        <MediaThumb
          src={channel.logo}
          alt={channel.name || 'Channel'}
          fallback={<Tv className="w-5 h-5" />}
          className="w-9 h-9 rounded-lg object-contain p-0.5"
        />
      }
      headerRight={
        <div className="flex items-center gap-1.5">
          <IconButton
            icon={<Plus />}
            title="Add stream URL"
            size="sm"
            active={showAddForm}
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowMergePicker(false);
            }}
          />
          <IconButton
            icon={<GitMerge />}
            title="Merge other channels into this channel"
            size="sm"
            active={showMergePicker}
            onClick={() => {
              setShowMergePicker((v) => !v);
              setShowAddForm(false);
            }}
          />
        </div>
      }
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={saving} />
          <IconButton
            icon={<Save />}
            title="Save stream sources"
            variant="primary"
            loading={saving}
            disabled={streams.length === 0}
            onClick={() => void handleSave()}
          />
        </>
      }
    >
      <div className="space-y-4">
        {showAddForm && (
          <Card padding="sm" className="bg-[#0d1016] space-y-3">
            <TextField
              label="Stream URL"
              value={addUrl}
              onChange={(e) => setAddUrl(e.target.value)}
              placeholder="http://.../live/..."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Quality"
                value={addQuality}
                onChange={setAddQuality}
                options={STREAM_QUALITY_OPTIONS}
              />
              <TextField
                label="Label"
                value={addLabel}
                onChange={(e) => setAddLabel(e.target.value)}
                placeholder="Label"
              />
            </div>
            <div className="flex justify-end">
              <IconButton
                icon={<Plus />}
                title="Add stream"
                variant="primary"
                size="sm"
                onClick={handleAddStream}
              />
            </div>
          </Card>
        )}

        {showMergePicker && (
          <Card padding="sm" className="bg-[#0d1016] space-y-3">
            <SearchBar
              value={mergeSearch}
              onChange={setMergeSearch}
              placeholder="Channel"
              title="Search channels to merge"
            />
            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {mergeCandidates.map((other) => (
                <div
                  key={other.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#11141a] border border-white/[0.07]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#f4f6f9] truncate">{other.name}</div>
                    <div className="text-sm text-[#7f8ba0] truncate">{other.group}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone="neutral">{other.streams?.length || 1}</Badge>
                    <IconButton
                      icon={<GitMerge />}
                      title="Merge this channel"
                      size="sm"
                      variant="active"
                      onClick={() => handleStageMergeChannel(other)}
                    />
                  </div>
                </div>
              ))}
              {mergeCandidates.length === 0 && (
                <div className="text-sm text-[#7f8ba0] py-2 text-center">None</div>
              )}
            </div>
          </Card>
        )}

        {pendingMergeIds.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            {pendingMergeIds.map((id) => {
              const other = (allChannels || []).find((c) => c.id === id);
              return (
                <div
                  key={id}
                  className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-lg bg-[#14b8a6]/15 border border-[#14b8a6]/40 text-sm text-[#5eead4]"
                >
                  <span className="truncate max-w-[180px]">{other?.name || id}</span>
                  <IconButton
                    icon={<X />}
                    title="Unstage merge"
                    size="sm"
                    variant="ghost"
                    className="h-7 min-w-7 px-1"
                    onClick={() => handleUnstageMergeChannel(id)}
                  />
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-2">
          {streams.map((s, idx) => (
            <div
              key={`${s.url}-${idx}`}
              className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Badge tone={idx === 0 ? 'accent' : 'neutral'}>#{idx + 1}</Badge>
                <Badge tone="info">{s.quality || 'SD'}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-medium text-[#f4f6f9] truncate">{s.label}</div>
                  <div className="text-sm text-[#7f8ba0] truncate" title={s.url}>
                    {s.url}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                <IconButton
                  icon={<Copy />}
                  title="Copy stream URL"
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const ok = await copyToClipboard(s.url);
                    if (ok) toast.success('Copied');
                  }}
                />
                <IconButton
                  icon={<ArrowUp />}
                  title="Move up"
                  size="sm"
                  disabled={idx === 0}
                  onClick={() => moveStream(idx, -1)}
                />
                <IconButton
                  icon={<ArrowDown />}
                  title="Move down"
                  size="sm"
                  disabled={idx === streams.length - 1}
                  onClick={() => moveStream(idx, 1)}
                />
                <IconButton
                  icon={<Unlink />}
                  title="Split into separate channel"
                  size="sm"
                  variant="warning"
                  loading={unlinkingUrl === s.url}
                  disabled={streams.length <= 1 || saving}
                  onClick={() => void handleUnlinkStream(s.url)}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ============================================================================
 * 5. ChannelLogoModal (256x256 Interactive Canvas Studio)
 * ========================================================================== */

interface LogoResult {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  source: string;
  format?: string;
}

export function ChannelLogoModal({
  open,
  onClose,
  channel,
  libraryId,
  onLogoUpdated,
}: {
  open: boolean;
  onClose: () => void;
  channel: any;
  libraryId: string;
  onLogoUpdated: (channelId: string, newLogo: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<LogoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [directUrl, setDirectUrl] = useState('');
  const [saving, setSaving] = useState(false);

  // Canvas studio state
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [imgError, setImgError] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [bgStyle, setBgStyle] = useState<'dark' | 'black' | 'transparent'>('transparent');
  const [shape, setShape] = useState<'rounded' | 'circle' | 'square'>('rounded');
  const [removeBg, setRemoveBg] = useState(false);
  const [tolerance, setTolerance] = useState(32);
  const [format, setFormat] = useState<'image/webp' | 'image/png' | 'image/jpeg'>('image/webp');
  const [quality, setQuality] = useState(0.9);
  const [estimatedKb, setEstimatedKb] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const loadImageToCanvas = useCallback((rawSrc: string) => {
    if (!rawSrc) return;
    setImgError(false);
    const trimmed = rawSrc.trim();
    const proxied =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? `/api/theater/iptv/logo?url=${encodeURIComponent(trimmed)}`
        : trimmed;

    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setLoadedImg(img);
      setZoom(100);
      setOffsetX(0);
      setOffsetY(0);
    };
    img.onerror = () => {
      setImgError(true);
    };
    img.src = proxied;
  }, []);

  const runSearch = useCallback(async (q: string) => {
    const clean = q.trim();
    if (!clean) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/theater/iptv/logo/search?q=${encodeURIComponent(clean)}`);
      const data = await res.json().catch(() => ({} as any));
      setResults(Array.isArray(data?.results) ? data.results : []);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !channel) return;
    const cleaned = cleanIptvChannelName(channel.cleanName || channel.name || '');
    setSearchQuery(cleaned);
    setDirectUrl(channel.rawLogo || '');
    setZoom(100);
    setOffsetX(0);
    setOffsetY(0);
    setBgStyle('transparent');
    setShape('rounded');
    setRemoveBg(false);
    setTolerance(32);
    setFormat('image/webp');
    setQuality(0.9);
    setLoadedImg(null);
    setImgError(false);

    if (channel.rawLogo || channel.logo) {
      loadImageToCanvas(channel.rawLogo || channel.logo);
    }
    void runSearch(cleaned);
  }, [open, channel, loadImageToCanvas, runSearch]);

  // Disable transparent BG if JPEG is selected
  useEffect(() => {
    if (format === 'image/jpeg' && bgStyle === 'transparent') {
      setBgStyle('dark');
    }
  }, [format, bgStyle]);

  // Window-tracked pan drag
  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      setOffsetX(dragStateRef.current.origX + dx);
      setOffsetY(dragStateRef.current.origY + dy);
    };
    const onUp = () => {
      dragStateRef.current.active = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [open]);

  // Render 256x256 canvas preview + live KB estimate
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 256;
    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Clipping path by shape
    ctx.beginPath();
    if (shape === 'circle') {
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    } else if (shape === 'rounded') {
      const r = 36;
      ctx.moveTo(r, 0);
      ctx.lineTo(size - r, 0);
      ctx.quadraticCurveTo(size, 0, size, r);
      ctx.lineTo(size, size - r);
      ctx.quadraticCurveTo(size, size, size - r, size);
      ctx.lineTo(r, size);
      ctx.quadraticCurveTo(0, size, 0, size - r);
      ctx.lineTo(0, r);
      ctx.quadraticCurveTo(0, 0, r, 0);
    } else {
      ctx.rect(0, 0, size, size);
    }
    ctx.closePath();
    ctx.clip();

    // Background fill
    if (bgStyle === 'dark') {
      ctx.fillStyle = '#13171e';
      ctx.fillRect(0, 0, size, size);
    } else if (bgStyle === 'black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, size, size);
    }

    if (loadedImg) {
      const natW = loadedImg.naturalWidth || loadedImg.width || 256;
      const natH = loadedImg.naturalHeight || loadedImg.height || 256;
      const baseScale = Math.min((size * 0.84) / natW, (size * 0.84) / natH);
      const drawW = natW * baseScale * (zoom / 100);
      const drawH = natH * baseScale * (zoom / 100);
      const dx = (size - drawW) / 2 + offsetX;
      const dy = (size - drawH) / 2 + offsetY;

      if (removeBg) {
        const off = document.createElement('canvas');
        off.width = size;
        off.height = size;
        const octx = off.getContext('2d');
        if (octx) {
          octx.drawImage(loadedImg, dx, dy, drawW, drawH);
          try {
            const imgData = octx.getImageData(0, 0, size, size);
            const d = imgData.data;
            // Sample opaque corner pixels inside drawn image bounds to find key color
            const samplePts = [
              [Math.max(0, Math.min(size - 1, Math.round(dx + 2))), Math.max(0, Math.min(size - 1, Math.round(dy + 2)))],
              [Math.max(0, Math.min(size - 1, Math.round(dx + drawW - 3))), Math.max(0, Math.min(size - 1, Math.round(dy + 2)))],
              [Math.max(0, Math.min(size - 1, Math.round(dx + 2))), Math.max(0, Math.min(size - 1, Math.round(dy + drawH - 3)))],
              [Math.max(0, Math.min(size - 1, Math.round(dx + drawW - 3))), Math.max(0, Math.min(size - 1, Math.round(dy + drawH - 3)))],
            ];
            let kr = 255;
            let kg = 255;
            let kb = 255;
            for (const [sx, sy] of samplePts) {
              const idx = (sy * size + sx) * 4;
              if (d[idx + 3] > 200) {
                kr = d[idx];
                kg = d[idx + 1];
                kb = d[idx + 2];
                break;
              }
            }
            const tol = tolerance * 2.2;
            const feather = tol + 18;
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] === 0) continue;
              const dr = d[i] - kr;
              const dg = d[i + 1] - kg;
              const db = d[i + 2] - kb;
              const dist = Math.sqrt(dr * dr + dg * dg + db * db);
              if (dist <= tol) {
                d[i + 3] = 0;
              } else if (dist < feather) {
                d[i + 3] = Math.round(d[i + 3] * ((dist - tol) / (feather - tol)));
              }
            }
            octx.putImageData(imgData, 0, 0);
            ctx.drawImage(off, 0, 0);
          } catch {
            ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
          }
        }
      } else {
        ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
      }
    }

    ctx.restore();

    try {
      const dataUrl = canvas.toDataURL(format, format === 'image/png' ? undefined : quality);
      const base64Len = dataUrl.split(',')[1]?.length || 0;
      const bytes = Math.round((base64Len * 3) / 4);
      setEstimatedKb(Math.max(0.1, Number((bytes / 1024).toFixed(1))));
    } catch {
      setEstimatedKb(0);
    }
  }, [open, loadedImg, zoom, offsetX, offsetY, bgStyle, shape, removeBg, tolerance, format, quality]);

  const handleFileUpload = (file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        loadImageToCanvas(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!channel) return;
    setSaving(true);
    try {
      let finalLogo = '';
      if (loadedImg && canvasRef.current) {
        try {
          finalLogo = canvasRef.current.toDataURL(format, format === 'image/png' ? undefined : quality);
        } catch {
          finalLogo = directUrl.trim();
        }
      } else {
        finalLogo = directUrl.trim();
      }

      if (!finalLogo) {
        toast.error('Select a logo');
        setSaving(false);
        return;
      }

      const res = await fetch('/api/theater/iptv/logo/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libraryId,
          channelId: channel.id,
          logoUrl: finalLogo,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Failed to save logo');

      toast.success('Logo saved');
      onLogoUpdated(channel.id, finalLogo);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (!open || !channel) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={channel.cleanName || channel.name || 'Logo'}
      size="xl"
      zIndexClass="z-[270]"
      headerLeft={<ImageIcon className="w-6 h-6 text-[#14b8a6]" />}
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={saving} />
          <IconButton
            icon={<Save />}
            title="Save channel logo"
            variant="primary"
            loading={saving}
            disabled={!loadedImg && !directUrl.trim()}
            onClick={() => void handleSave()}
          />
        </>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Search, Upload & Direct URL */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <div className="flex items-center gap-2">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmit={() => void runSearch(searchQuery)}
              placeholder="Logo"
              title="Search channel logos"
              className="flex-1"
            />
            <IconButton
              icon={<Search />}
              title="Search logos"
              variant="primary"
              loading={searching}
              onClick={() => void runSearch(searchQuery)}
            />
            <input
              ref={uploadRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
            <IconButton
              icon={<Upload />}
              title="Upload image file"
              onClick={() => uploadRef.current?.click()}
            />
          </div>

          <div className="flex items-center gap-2">
            <TextField
              value={directUrl}
              onChange={(e) => setDirectUrl(e.target.value)}
              placeholder="https://.../logo.png"
              className="flex-1"
            />
            <IconButton
              icon={<Link2 />}
              title="Load direct URL into editor"
              disabled={!directUrl.trim()}
              onClick={() => loadImageToCanvas(directUrl)}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[360px] overflow-y-auto pr-1">
            {results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setDirectUrl(item.url);
                  loadImageToCanvas(item.url);
                }}
                title={item.title}
                className="flex flex-col items-center gap-2 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6] transition-colors cursor-pointer"
              >
                <div className="w-full h-20 flex items-center justify-center rounded-lg bg-[#1b212b] p-2 overflow-hidden">
                  <img
                    src={`/api/theater/iptv/logo?url=${encodeURIComponent(item.previewUrl)}`}
                    alt={item.title}
                    loading="lazy"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                <span className="text-sm text-[#cbd4e1] truncate w-full text-center">
                  {item.title}
                </span>
              </button>
            ))}
            {!searching && results.length === 0 && (
              <div className="col-span-full py-10 text-center text-sm text-[#7f8ba0]">
                None
              </div>
            )}
          </div>
        </div>

        {/* Right: 256x256 Interactive Canvas Studio */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
          <Card padding="sm" className="bg-[#0d1016] flex flex-col items-center gap-3">
            <div className="flex items-center justify-between w-full gap-2">
              <Badge tone="neutral">256Ã—256</Badge>
              <div className="flex items-center gap-2">
                {estimatedKb > 0 && <Badge tone="accent">{estimatedKb} KB</Badge>}
                <IconButton
                  icon={<RotateCcw />}
                  title="Reset zoom and position"
                  size="sm"
                  onClick={() => {
                    setZoom(100);
                    setOffsetX(0);
                    setOffsetY(0);
                  }}
                />
              </div>
            </div>

            <div
              className="relative w-[256px] h-[256px] rounded-2xl border border-white/[0.1] overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #1b212b 25%, transparent 25%), linear-gradient(-45deg, #1b212b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b212b 75%), linear-gradient(-45deg, transparent 75%, #1b212b 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                backgroundColor: '#0b0d10',
              }}
              onPointerDown={(e) => {
                dragStateRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: offsetX,
                  origY: offsetY,
                };
              }}
            >
              <canvas ref={canvasRef} width={256} height={256} className="w-[256px] h-[256px] block" />
              {imgError && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#0b0d10]/85 text-sm text-[#fca5a5]">
                  Failed
                </div>
              )}
            </div>

            {/* Zoom slider */}
            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
                <span>Zoom</span>
                <span className="tabular-nums font-semibold text-[#f4f6f9]">{zoom}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={250}
                step={5}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                title="Zoom"
                className="w-full accent-[#14b8a6]"
              />
            </div>

            {/* Background style */}
            <div className="w-full flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm text-[#aeb8c9]">BG</span>
              <div className="flex items-center gap-1.5">
                <TextButton size="sm" active={bgStyle === 'dark'} onClick={() => setBgStyle('dark')}>
                  Dark
                </TextButton>
                <TextButton size="sm" active={bgStyle === 'black'} onClick={() => setBgStyle('black')}>
                  Black
                </TextButton>
                <TextButton
                  size="sm"
                  active={bgStyle === 'transparent'}
                  disabled={format === 'image/jpeg'}
                  onClick={() => setBgStyle('transparent')}
                >
                  Clear
                </TextButton>
              </div>
            </div>

            {/* Shape */}
            <div className="w-full flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm text-[#aeb8c9]">Shape</span>
              <div className="flex items-center gap-1.5">
                <TextButton size="sm" active={shape === 'rounded'} onClick={() => setShape('rounded')}>
                  Round
                </TextButton>
                <TextButton size="sm" active={shape === 'circle'} onClick={() => setShape('circle')}>
                  Circle
                </TextButton>
                <TextButton size="sm" active={shape === 'square'} onClick={() => setShape('square')}>
                  Square
                </TextButton>
              </div>
            </div>

            {/* Color Key BG Removal */}
            <div className="w-full space-y-2 pt-1 border-t border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-[#cbd4e1]">
                  <Eraser className="w-4 h-4 text-[#14b8a6]" />
                  <span>Key</span>
                </div>
                <Switch
                  checked={removeBg}
                  onChange={setRemoveBg}
                  title="Remove solid corner background color"
                />
              </div>
              {removeBg && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
                    <span>Tolerance</span>
                    <span className="tabular-nums font-semibold text-[#f4f6f9]">{tolerance}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={120}
                    step={1}
                    value={tolerance}
                    onChange={(e) => setTolerance(Number(e.target.value))}
                    title="Color removal tolerance"
                    className="w-full accent-[#14b8a6]"
                  />
                </div>
              )}
            </div>

            {/* Format + Quality */}
            <div className="w-full space-y-2 pt-1 border-t border-white/[0.07]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm text-[#aeb8c9]">Format</span>
                <div className="flex items-center gap-1.5">
                  <TextButton size="sm" active={format === 'image/webp'} onClick={() => setFormat('image/webp')}>
                    WebP
                  </TextButton>
                  <TextButton size="sm" active={format === 'image/png'} onClick={() => setFormat('image/png')}>
                    PNG
                  </TextButton>
                  <TextButton size="sm" active={format === 'image/jpeg'} onClick={() => setFormat('image/jpeg')}>
                    JPEG
                  </TextButton>
                </div>
              </div>
              {format !== 'image/png' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
                    <span>Quality</span>
                    <span className="tabular-nums font-semibold text-[#f4f6f9]">
                      {Math.round(quality * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1}
                    step={0.05}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    title="Compression quality"
                    className="w-full accent-[#14b8a6]"
                  />
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </Modal>
  );
}

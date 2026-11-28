'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronRight,
  CircleDot,
  Clock,
  Disc,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  ListChecks,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Save,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Tv,
  Undo2,
  Video,
  X,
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
  NumberField,
  PageHeader,
  ProgressBar,
  SearchBar,
  Select,
  Switch,
  TextButton,
  TextField,
} from '@/ui/primitives';
import {
  cn,
  formatBytes,
  formatRelative,
  localDateKey,
  safeDate,
} from '@/ui/utils/format';
import { logClientEvent } from '@/lib/clientLogger';
import {
  AddIptvProviderModal,
  ChannelLogoModal,
  EpgSyncStatus,
  IptvAutoGroupingModal,
  IptvChannelSourcesModal,
  IptvLibrary,
  IptvSettingsModal,
} from './IptvModals';

interface IptvChannel {
  id: string;
  name: string;
  cleanName?: string;
  logo?: string;
  rawLogo?: string;
  group: string;
  tvgId?: string;
  url: string;
  streams?: Array<{ url: string; quality: string; label: string }>;
}

interface IptvShortlist {
  id: string;
  libraryId?: string;
  name: string;
  channelIds: string[];
}

interface EpgProgram {
  id: string;
  channel_tvg_id: string;
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
}

interface DvrFolder {
  id: string;
  path: string;
  name: string;
  is_default: boolean;
  created_at?: string;
}

interface DvrRule {
  id: string;
  name: string;
  query: string;
  rule_type: 'sports' | 'actor' | 'keyword' | 'title';
  channel_scope: string;
  check_missing_from_library: boolean;
  destination_folder: string;
  padding_minutes: number;
  enabled: boolean;
}

interface DvrRecording {
  id: string;
  rule_id?: string;
  channel_id: string;
  channel_name: string;
  channel_logo?: string;
  stream_url?: string;
  program_title: string;
  program_description?: string;
  start_time: string;
  end_time: string;
  destination_path: string;
  file_path?: string;
  file_size?: number;
  format?: 'mp4' | 'mkv' | 'mp3';
  status: 'scheduled' | 'recording' | 'completed' | 'failed' | 'cancelled';
  error_message?: string;
}

interface FolderEntry {
  name: string;
  path: string;
}

interface FolderLibraryRoot {
  id: string;
  name: string;
  type: string;
  rootPath: string;
}

function fmtTimeShort(input?: string | Date | null): string {
  const d = safeDate(input);
  if (!d) return '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  const todayKey = localDateKey(new Date());
  if (dateKey === todayKey) return 'Today';
  return dt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

function lookupChannelPrograms(
  epgMap: Record<string, EpgProgram[]>,
  ch: IptvChannel
): EpgProgram[] {
  const keys = [
    ch.tvgId,
    ch.tvgId?.toLowerCase(),
    ch.tvgId?.toLowerCase().replace(/[^a-z0-9]/g, ''),
    ch.cleanName,
    ch.cleanName?.toLowerCase(),
    ch.cleanName?.toLowerCase().replace(/[^a-z0-9]/g, ''),
    ch.name,
    ch.name?.toLowerCase(),
    ch.name?.toLowerCase().replace(/[^a-z0-9]/g, ''),
  ].filter(Boolean) as string[];
  for (const k of keys) {
    const arr = epgMap[k];
    if (arr && arr.length > 0) return arr;
  }
  return [];
}

/* ============================================================================
 * Interactive Server Folder Browser (Plex Media Folder Scoped)
 * ========================================================================== */

function ServerFolderBrowser({
  selectedPath,
  onSelectPath,
}: {
  selectedPath: string;
  onSelectPath: (path: string) => void;
}) {
  const [roots, setRoots] = useState<FolderLibraryRoot[]>([]);
  const [currentPath, setCurrentPath] = useState('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [subfolders, setSubfolders] = useState<FolderEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creating, setCreating] = useState(false);
  const [fixingPerms, setFixingPerms] = useState(false);

  const loadPath = useCallback(async (targetPath?: string, libraryId?: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (targetPath) qs.set('path', targetPath);
      else if (libraryId) qs.set('libraryId', libraryId);
      const res = await fetch(`/api/theater/folders?${qs.toString()}`);
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Failed to browse folders');
      setRoots(Array.isArray(data?.libraries) ? data.libraries : []);
      setCurrentPath(String(data?.currentPath || ''));
      setParentPath(data?.parentPath || null);
      setSubfolders(Array.isArray(data?.subfolders) ? data.subfolders : []);
    } catch (err: any) {
      toast.error(err?.message || 'Browse failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPath(selectedPath || undefined);
  }, [loadPath, selectedPath]);

  const handleCreateFolder = async () => {
    if (!currentPath || !newFolderName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/theater/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parentPath: currentPath,
          folderName: newFolderName.trim(),
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Create failed');
      setNewFolderName('');
      toast.success(data?.folderName || 'Folder created');
      if (data?.createdPath) {
        onSelectPath(data.createdPath);
        await loadPath(data.createdPath);
      } else {
        await loadPath(currentPath);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Create failed');
    } finally {
      setCreating(false);
    }
  };

  const handleFixPermissions = async () => {
    if (!currentPath) return;
    setFixingPerms(true);
    try {
      const res = await fetch('/api/theater/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'fix_permissions', parentPath: currentPath }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Permission repair failed');
      toast.success('Permissions repaired');
    } catch (err: any) {
      toast.error(err?.message || 'Permission repair failed');
    } finally {
      setFixingPerms(false);
    }
  };

  return (
    <Card padding="sm" className="bg-[#0d1016] space-y-3">
      {roots.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {roots.map((r) => (
            <TextButton
              key={r.id}
              size="sm"
              active={currentPath === r.rootPath}
              onClick={() => void loadPath(r.rootPath)}
            >
              {r.name}
            </TextButton>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <IconButton
          icon={<ArrowUp />}
          title="Parent folder"
          size="sm"
          disabled={!parentPath || loading}
          onClick={() => parentPath && void loadPath(parentPath)}
        />
        <div
          className="flex-1 min-w-[160px] h-10 px-3 rounded-lg bg-[#0b0d10] border border-white/[0.07] flex items-center text-sm text-[#cbd4e1] truncate"
          title={currentPath}
        >
          {currentPath || '/'}
        </div>
        <IconButton
          icon={<ShieldCheck />}
          title="Repair folder permissions"
          size="sm"
          loading={fixingPerms}
          disabled={!currentPath}
          onClick={() => void handleFixPermissions()}
        />
        <IconButton
          icon={<RefreshCw />}
          title="Refresh folder listing"
          size="sm"
          loading={loading}
          onClick={() => void loadPath(currentPath)}
        />
        <IconButton
          icon={<Check />}
          title="Select current folder"
          size="sm"
          variant="primary"
          disabled={!currentPath}
          onClick={() => {
            onSelectPath(currentPath);
            toast.success('Folder selected');
          }}
        />
      </div>

      <div className="flex items-center gap-2">
        <TextField
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          placeholder="New folder"
          className="flex-1"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleCreateFolder();
            }
          }}
        />
        <IconButton
          icon={<FolderPlus />}
          title="Create subfolder inside current folder"
          variant="active"
          loading={creating}
          disabled={!currentPath || !newFolderName.trim()}
          onClick={() => void handleCreateFolder()}
        />
      </div>

      <div className="max-h-44 overflow-y-auto space-y-1">
        {subfolders.map((sub) => (
          <div
            key={sub.path}
            className={cn(
              'flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors',
              selectedPath === sub.path
                ? 'bg-[#14b8a6]/15 border-[#14b8a6]/45'
                : 'bg-[#11141a] border-white/[0.07] hover:border-white/[0.16]'
            )}
          >
            <button
              type="button"
              onClick={() => void loadPath(sub.path)}
              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
            >
              <Folder className="w-5 h-5 text-[#14b8a6] shrink-0" />
              <span className="text-sm font-medium text-[#f4f6f9] truncate">{sub.name}</span>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <IconButton
                icon={<Check />}
                title={`Select ${sub.name}`}
                size="sm"
                variant={selectedPath === sub.path ? 'primary' : 'ghost'}
                onClick={() => onSelectPath(sub.path)}
              />
              <IconButton
                icon={<ChevronRight />}
                title={`Open ${sub.name}`}
                size="sm"
                variant="ghost"
                onClick={() => void loadPath(sub.path)}
              />
            </div>
          </div>
        ))}
        {!loading && subfolders.length === 0 && (
          <div className="text-sm text-[#7f8ba0] text-center py-3">Empty</div>
        )}
      </div>
    </Card>
  );
}

/* ============================================================================
 * Main IptvManager Component
 * ========================================================================== */

export function IptvManager({
  controlledSubTab,
  onControlledSubTabChange,
}: {
  controlledSubTab?: string;
  onControlledSubTabChange?: (tab: string) => void;
}) {
  const [internalTab, setInternalTab] = useState('guide');
  const activeTab = controlledSubTab || internalTab;
  const setActiveTab = (tab: string) => {
    if (onControlledSubTabChange) onControlledSubTabChange(tab);
    else setInternalTab(tab);
  };

  // Core data
  const [libraries, setLibraries] = useState<IptvLibrary[]>([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState('');
  const [channels, setChannels] = useState<IptvChannel[]>([]);
  const [shortlists, setShortlists] = useState<IptvShortlist[]>([]);
  const [dvrFolders, setDvrFolders] = useState<DvrFolder[]>([]);
  const [dvrRules, setDvrRules] = useState<DvrRule[]>([]);
  const [dvrRecordings, setDvrRecordings] = useState<DvrRecording[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [addProviderOpen, setAddProviderOpen] = useState(false);
  const [settingsLib, setSettingsLib] = useState<IptvLibrary | null>(null);
  const [autoGroupOpen, setAutoGroupOpen] = useState(false);
  const [sourcesChannel, setSourcesChannel] = useState<IptvChannel | null>(null);
  const [logoChannel, setLogoChannel] = useState<IptvChannel | null>(null);

  // EPG Sync Progress Modal (shared for Guide & Providers tabs)
  const [epgSyncModalOpen, setEpgSyncModalOpen] = useState(false);
  const [epgSyncProgress, setEpgSyncProgress] = useState<EpgSyncStatus | null>(null);
  const epgPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearEpgPoll = useCallback(() => {
    if (epgPollRef.current) {
      clearInterval(epgPollRef.current);
      epgPollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearEpgPoll();
  }, [clearEpgPoll]);

  // Guide tab state
  const [guideView, setGuideView] = useState<'timeline' | 'cards'>('timeline');
  const [guideSearch, setGuideSearch] = useState('');
  const [guideShortlistId, setGuideShortlistId] = useState('ALL');
  const [guideCategory, setGuideCategory] = useState('ALL');
  const [guideLimit, setGuideLimit] = useState(40);
  const [windowHours, setWindowHours] = useState<2 | 4 | 6>(4);
  const [windowStart, setWindowStart] = useState<Date>(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
    d.setHours(d.getHours() - 1);
    return d;
  });
  const [epgMap, setEpgMap] = useState<Record<string, EpgProgram[]>>({});
  const fetchedEpgKeysRef = useRef<Set<string>>(new Set());
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 30s clock tick for live indicator & progress bars
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Single Channel 7-Day Schedule Modal
  const [channelSchedule, setChannelSchedule] = useState<{
    channel: IptvChannel;
    programs: EpgProgram[];
    selectedDate: string;
    search: string;
    loading: boolean;
  } | null>(null);

  // Quick Record Modal
  const [quickRecord, setQuickRecord] = useState<{
    channel: IptvChannel;
    program: EpgProgram;
  } | null>(null);
  const [recordFolder, setRecordFolder] = useState('');
  const [recordPadding, setRecordPadding] = useState(15);
  const [recordFormat, setRecordFormat] = useState<'mp4' | 'mkv' | 'mp3'>('mp4');
  const [showRecordBrowser, setShowRecordBrowser] = useState(false);
  const [schedulingRecord, setSchedulingRecord] = useState(false);

  // Shortlist Editor Modal state
  const [editingShortlist, setEditingShortlist] = useState<{ id?: string; name: string } | null>(null);
  const [slDraftName, setSlDraftName] = useState('');
  const [slDraftIds, setSlDraftIds] = useState<string[]>([]);
  const [slRemovedIds, setSlRemovedIds] = useState<string[]>([]);
  const [slBrowseTab, setSlBrowseTab] = useState<'selected' | 'all'>('all');
  const [slCategory, setSlCategory] = useState('ALL');
  const [slSearch, setSlSearch] = useState('');
  const [slLayout, setSlLayout] = useState<'grid' | 'list'>('list');
  const [slRenderLimit, setSlRenderLimit] = useState(60);
  const [savingShortlist, setSavingShortlist] = useState(false);
  const [confirmDeleteSl, setConfirmDeleteSl] = useState<IptvShortlist | null>(null);
  const [deletingSl, setDeletingSl] = useState(false);

  // Recordings tab state
  const [recFilter, setRecFilter] = useState<'all' | 'active' | 'scheduled' | 'completed' | 'failed'>('all');
  const [confirmCancelRec, setConfirmCancelRec] = useState<DvrRecording | null>(null);
  const [confirmDeleteRec, setConfirmDeleteRec] = useState<DvrRecording | null>(null);
  const [mutatingRec, setMutatingRec] = useState(false);

  // Providers tab delete confirm
  const [confirmDeleteProvider, setConfirmDeleteProvider] = useState<IptvLibrary | null>(null);
  const [deletingProvider, setDeletingProvider] = useState(false);

  // Storage tab state
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderPath, setNewFolderPath] = useState('');
  const [newFolderDefault, setNewFolderDefault] = useState(false);
  const [addingFolder, setAddingFolder] = useState(false);
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<DvrFolder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState(false);

  // Rules tab state
  const [ruleName, setRuleName] = useState('');
  const [ruleQuery, setRuleQuery] = useState('');
  const [ruleType, setRuleType] = useState<'sports' | 'actor' | 'keyword' | 'title'>('keyword');
  const [ruleScope, setRuleScope] = useState('all');
  const [ruleFolder, setRuleFolder] = useState('');
  const [rulePadding, setRulePadding] = useState(15);
  const [ruleCheckMissing, setRuleCheckMissing] = useState(false);
  const [showRuleBrowser, setShowRuleBrowser] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [scanningRules, setScanningRules] = useState(false);
  const [confirmDeleteRule, setConfirmDeleteRule] = useState<DvrRule | null>(null);
  const [deletingRule, setDeletingRule] = useState(false);

  const activeLibrary = useMemo(
    () => libraries.find((l) => l.id === selectedLibraryId) || null,
    [libraries, selectedLibraryId]
  );

  // Fetch DVR state only
  const fetchDvrOnly = useCallback(async () => {
    try {
      const res = await fetch('/api/theater/iptv/dvr');
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) return;
      const folders: DvrFolder[] = Array.isArray(data?.folders) ? data.folders : [];
      setDvrFolders(folders);
      setDvrRules(Array.isArray(data?.rules) ? data.rules : []);
      setDvrRecordings(Array.isArray(data?.recordings) ? data.recordings : []);
      const defaultPath =
        folders.find((f) => f.is_default)?.path || folders[0]?.path || '';
      setRecordFolder((prev) => prev || defaultPath);
      setRuleFolder((prev) => prev || defaultPath);
    } catch {}
  }, []);

  // Fetch provider channels + shortlists
  const fetchProviderData = useCallback(async (libId: string) => {
    if (!libId) {
      setChannels([]);
      setShortlists([]);
      setEpgMap({});
      fetchedEpgKeysRef.current.clear();
      return;
    }
    try {
      const [chRes, slRes] = await Promise.all([
        fetch(`/api/theater/iptv?libraryId=${encodeURIComponent(libId)}`),
        fetch(`/api/theater/iptv/shortlists?libraryId=${encodeURIComponent(libId)}`),
      ]);
      const chData = await chRes.json().catch(() => ({} as any));
      const slData = await slRes.json().catch(() => ({} as any));
      setChannels(Array.isArray(chData?.channels) ? chData.channels : []);
      setShortlists(Array.isArray(slData?.shortlists) ? slData.shortlists : []);
      setEpgMap({});
      fetchedEpgKeysRef.current.clear();
    } catch {
      setChannels([]);
      setShortlists([]);
    }
  }, []);

  // Full reload
  const fetchAll = useCallback(
    async (preferredLibId?: string) => {
      setLoading(true);
      try {
        const libRes = await fetch('/api/theater/libraries');
        const libData = await libRes.json().catch(() => ({} as any));
        const allLibs: IptvLibrary[] = Array.isArray(libData)
          ? libData
          : Array.isArray(libData?.libraries)
          ? libData.libraries
          : [];
        const liveLibs = allLibs.filter((l) => l.type === 'live');
        setLibraries(liveLibs);

        const nextId =
          (preferredLibId && liveLibs.some((l) => l.id === preferredLibId) && preferredLibId) ||
          (selectedLibraryId && liveLibs.some((l) => l.id === selectedLibraryId) && selectedLibraryId) ||
          liveLibs[0]?.id ||
          '';

        setSelectedLibraryId(nextId);
        await Promise.all([fetchProviderData(nextId), fetchDvrOnly()]);
      } finally {
        setLoading(false);
      }
    },
    [selectedLibraryId, fetchProviderData, fetchDvrOnly]
  );

  useEffect(() => {
    void fetchAll();
    const onUpdated = () => void fetchAll();
    window.addEventListener('theater-libraries-updated', onUpdated);
    return () => window.removeEventListener('theater-libraries-updated', onUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-poll recordings every 10s when active or scheduled recordings exist
  const hasActiveRecordings = useMemo(
    () => dvrRecordings.some((r) => r.status === 'recording' || r.status === 'scheduled'),
    [dvrRecordings]
  );

  useEffect(() => {
    if (!hasActiveRecordings) return;
    const timer = setInterval(() => {
      void fetchDvrOnly();
    }, 10000);
    return () => clearInterval(timer);
  }, [hasActiveRecordings, fetchDvrOnly]);

  // Unique categories for filters & rules
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of channels) {
      const g = c.group || 'General';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [channels]);

  // Filtered channels for TV Guide
  const filteredGuideChannels = useMemo(() => {
    let list = channels;
    if (guideShortlistId !== 'ALL') {
      const sl = shortlists.find((s) => s.id === guideShortlistId);
      if (sl) {
        const idSet = new Set(sl.channelIds);
        const lowerSet = new Set(sl.channelIds.map((x) => String(x).toLowerCase()));
        list = list.filter(
          (c) =>
            idSet.has(c.id) ||
            (c.tvgId && idSet.has(c.tvgId)) ||
            (c.cleanName && lowerSet.has(c.cleanName.toLowerCase())) ||
            lowerSet.has(c.name.toLowerCase())
        );
      }
    }
    if (guideCategory !== 'ALL') {
      list = list.filter((c) => c.group === guideCategory);
    }
    const q = guideSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        if (
          c.name.toLowerCase().includes(q) ||
          (c.cleanName && c.cleanName.toLowerCase().includes(q)) ||
          c.group.toLowerCase().includes(q)
        ) {
          return true;
        }
        const progs = lookupChannelPrograms(epgMap, c);
        return progs.some(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.description && p.description.toLowerCase().includes(q))
        );
      });
    }
    return list;
  }, [channels, shortlists, guideShortlistId, guideCategory, guideSearch, epgMap]);

  const visibleGuideChannels = useMemo(
    () => filteredGuideChannels.slice(0, guideLimit),
    [filteredGuideChannels, guideLimit]
  );

  // Fetch EPG ONLY for currently visible filtered channels (NOT blindly slice(0, 150)!)
  const visibleTvgKeySignature = useMemo(
    () =>
      visibleGuideChannels
        .map((c) => c.tvgId || c.cleanName || c.name)
        .filter(Boolean)
        .join('|'),
    [visibleGuideChannels]
  );

  useEffect(() => {
    if (!selectedLibraryId || activeTab !== 'guide' || visibleGuideChannels.length === 0) return;

    const missingKeys: string[] = [];
    for (const c of visibleGuideChannels) {
      const key = (c.tvgId || c.cleanName || c.name || '').trim();
      if (!key) continue;
      if (!fetchedEpgKeysRef.current.has(key)) {
        fetchedEpgKeysRef.current.add(key);
        missingKeys.push(key);
      }
    }
    if (missingKeys.length === 0) return;

    let cancelled = false;
    const fetchChunks = async () => {
      const chunkSize = 80;
      for (let i = 0; i < missingKeys.length; i += chunkSize) {
        if (cancelled) return;
        const slice = missingKeys.slice(i, i + chunkSize);
        try {
          const res = await fetch(
            `/api/theater/iptv/epg?libraryId=${encodeURIComponent(selectedLibraryId)}&tvgIds=${encodeURIComponent(slice.join(','))}`
          );
          const data = await res.json().catch(() => ({} as any));
          if (!cancelled && res.ok && data?.epg) {
            setEpgMap((prev) => ({ ...prev, ...data.epg }));
          }
        } catch {}
      }
    };
    void fetchChunks();
    return () => {
      cancelled = true;
    };
  }, [selectedLibraryId, activeTab, visibleTvgKeySignature, visibleGuideChannels]);

  // Trigger EPG sync with progress modal
  const triggerEpgSync = async (lib: IptvLibrary) => {
    try {
      const res = await fetch('/api/theater/iptv/epg/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libraryId: lib.id,
          epgUrl: lib.folders?.[1] || '',
          intervalHours: lib.folders?.[2] || '24',
          scopeConfig: lib.folders?.[4] || 'all',
          background: true,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'EPG sync failed');

      setEpgSyncProgress(
        data?.status || {
          libraryId: lib.id,
          libraryName: lib.name,
          status: 'downloading',
          progressPercent: 10,
          message: 'Downloading XMLTV',
          programCount: 0,
          ruleMatchesCount: 0,
        }
      );
      setEpgSyncModalOpen(true);
      clearEpgPoll();
      epgPollRef.current = setInterval(async () => {
        try {
          const pRes = await fetch(`/api/theater/iptv/epg/sync?libraryId=${encodeURIComponent(lib.id)}`);
          const pData = await pRes.json().catch(() => ({} as any));
          if (!pRes.ok) return;
          setEpgSyncProgress(pData as EpgSyncStatus);
          if (pData?.status === 'completed' || pData?.status === 'error') {
            clearEpgPoll();
            if (pData.status === 'completed') {
              toast.success(pData.message || 'EPG synced');
              fetchedEpgKeysRef.current.clear();
              setEpgMap({});
              void fetchAll(selectedLibraryId);
            } else {
              toast.error(pData.error || 'EPG sync failed');
            }
          }
        } catch {}
      }, 1000);
    } catch (err: any) {
      toast.error(err?.message || 'EPG sync failed');
    }
  };

  // Single Channel 7-Day Schedule Modal opener (FIX: safeDate + localDateKey)
  const openChannelSchedule = async (channel: IptvChannel) => {
    const todayKey = localDateKey(new Date());
    setChannelSchedule({
      channel,
      programs: [],
      selectedDate: todayKey,
      search: '',
      loading: true,
    });
    if (!selectedLibraryId) return;
    try {
      const tvgId = channel.tvgId || channel.cleanName || channel.name;
      const res = await fetch(
        `/api/theater/iptv/epg?libraryId=${encodeURIComponent(selectedLibraryId)}&tvgId=${encodeURIComponent(tvgId)}`
      );
      const data = await res.json().catch(() => ({} as any));
      const progs: EpgProgram[] = Array.isArray(data?.programs) ? data.programs : [];

      // Choose today's local date key if present, else first available program's local date key
      const dayKeys = new Set<string>();
      for (const p of progs) {
        const sd = safeDate(p.start_time);
        if (sd) dayKeys.add(localDateKey(sd));
      }
      const sortedDays = Array.from(dayKeys).sort();
      const chosenDay = dayKeys.has(todayKey) ? todayKey : sortedDays[0] || todayKey;

      setChannelSchedule((prev) =>
        prev
          ? {
              ...prev,
              programs: progs,
              selectedDate: chosenDay,
              loading: false,
            }
          : null
      );
    } catch {
      setChannelSchedule((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  // Channel 7-day schedule grouped cleanly by localDateKey(safeDate(p.start_time))
  const scheduleByDay = useMemo(() => {
    const map = new Map<string, EpgProgram[]>();
    if (!channelSchedule) return map;
    for (const p of channelSchedule.programs) {
      const sd = safeDate(p.start_time);
      if (!sd) continue;
      const key = localDateKey(sd);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return map;
  }, [channelSchedule]);

  const scheduleDayKeys = useMemo(() => Array.from(scheduleByDay.keys()).sort(), [scheduleByDay]);

  const scheduleVisiblePrograms = useMemo(() => {
    if (!channelSchedule) return [];
    const list = scheduleByDay.get(channelSchedule.selectedDate) || [];
    const q = channelSchedule.search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
    );
  }, [channelSchedule, scheduleByDay]);

  // Quick Record Submit
  const handleQuickRecordSubmit = async () => {
    if (!quickRecord || !recordFolder.trim()) {
      toast.error('Select destination folder');
      return;
    }
    setSchedulingRecord(true);
    try {
      const { channel, program } = quickRecord;
      const startD = safeDate(program.start_time) || new Date();
      const endD = safeDate(program.end_time) || new Date(startD.getTime() + 2 * 3600 * 1000);
      const isLive = startD.getTime() <= Date.now() && endD.getTime() > Date.now();
      const streamUrl = channel.streams?.[0]?.url || channel.url || '';

      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isLive ? 'record_now' : 'schedule_recording',
          channelId: channel.id,
          channelName: channel.cleanName || channel.name,
          channelLogo: channel.logo,
          streamUrl,
          programTitle: program.title,
          programDescription: program.description || '',
          startTime: startD.toISOString(),
          endTime: endD.toISOString(),
          destinationFolder: recordFolder.trim(),
          paddingMinutes: recordPadding,
          format: recordFormat,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Recording failed');
      toast.success(isLive ? 'Recording started' : 'Recording scheduled');
      logClientEvent('IPTV-DVR', isLive ? 'Started live recording' : 'Scheduled program recording', {
        channel: channel.name,
        program: program.title,
      });
      setQuickRecord(null);
      setShowRecordBrowser(false);
      void fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Failed');
    } finally {
      setSchedulingRecord(false);
    }
  };

  // Shortlist Editor helpers
  const openShortlistEditor = (sl?: IptvShortlist) => {
    setEditingShortlist({ id: sl?.id, name: sl?.name || '' });
    setSlDraftName(sl?.name || '');
    setSlDraftIds(sl ? [...(sl.channelIds || [])] : []);
    setSlRemovedIds([]);
    setSlBrowseTab(sl && sl.channelIds.length > 0 ? 'selected' : 'all');
    setSlCategory('ALL');
    setSlSearch('');
    setSlRenderLimit(60);
  };

  const slDraftIdSet = useMemo(() => new Set(slDraftIds), [slDraftIds]);

  const slFilteredChannels = useMemo(() => {
    let list = channels;
    if (slBrowseTab === 'selected') {
      list = list.filter((c) => slDraftIdSet.has(c.id));
    }
    if (slCategory !== 'ALL') {
      list = list.filter((c) => c.group === slCategory);
    }
    const q = slSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.cleanName && c.cleanName.toLowerCase().includes(q)) ||
          c.group.toLowerCase().includes(q)
      );
    }
    return list;
  }, [channels, slBrowseTab, slDraftIdSet, slCategory, slSearch]);

  const slVisibleChannels = useMemo(
    () => slFilteredChannels.slice(0, slRenderLimit),
    [slFilteredChannels, slRenderLimit]
  );

  const toggleShortlistChannel = (cid: string) => {
    if (slDraftIdSet.has(cid)) {
      setSlDraftIds((prev) => prev.filter((id) => id !== cid));
      setSlRemovedIds((prev) => (prev.includes(cid) ? prev : [cid, ...prev]));
    } else {
      setSlDraftIds((prev) => [...prev, cid]);
      setSlRemovedIds((prev) => prev.filter((id) => id !== cid));
    }
  };

  const handleUndoRemoval = () => {
    if (slRemovedIds.length === 0) return;
    const [lastRemoved, ...rest] = slRemovedIds;
    setSlRemovedIds(rest);
    setSlDraftIds((prev) => (prev.includes(lastRemoved) ? prev : [...prev, lastRemoved]));
  };

  const handleSaveShortlist = async () => {
    if (!selectedLibraryId || !slDraftName.trim()) {
      toast.error('Enter shortlist name');
      return;
    }
    setSavingShortlist(true);
    try {
      const res = await fetch('/api/theater/iptv/shortlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingShortlist?.id,
          libraryId: selectedLibraryId,
          name: slDraftName.trim(),
          channelIds: slDraftIds,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Save failed');
      toast.success('Shortlist saved');
      setEditingShortlist(null);
      await fetchProviderData(selectedLibraryId);
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSavingShortlist(false);
    }
  };

  const handleDeleteShortlist = async () => {
    if (!confirmDeleteSl) return;
    setDeletingSl(true);
    try {
      const res = await fetch(
        `/api/theater/iptv/shortlists?id=${encodeURIComponent(confirmDeleteSl.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      toast.success('Shortlist deleted');
      setConfirmDeleteSl(null);
      await fetchProviderData(selectedLibraryId);
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setDeletingSl(false);
    }
  };

  // Recordings actions
  const filteredRecordings = useMemo(() => {
    if (recFilter === 'all') return dvrRecordings;
    if (recFilter === 'active') return dvrRecordings.filter((r) => r.status === 'recording');
    if (recFilter === 'scheduled') return dvrRecordings.filter((r) => r.status === 'scheduled');
    if (recFilter === 'completed') return dvrRecordings.filter((r) => r.status === 'completed');
    return dvrRecordings.filter((r) => r.status === 'failed' || r.status === 'cancelled');
  }, [dvrRecordings, recFilter]);

  const handleCancelRecording = async () => {
    if (!confirmCancelRec) return;
    setMutatingRec(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel_recording', id: confirmCancelRec.id }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Cancel failed');
      toast.success('Cancelled');
      setConfirmCancelRec(null);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Cancel failed');
    } finally {
      setMutatingRec(false);
    }
  };

  const handleDeleteRecording = async () => {
    if (!confirmDeleteRec) return;
    setMutatingRec(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_recording', id: confirmDeleteRec.id }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      toast.success('Removed');
      setConfirmDeleteRec(null);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setMutatingRec(false);
    }
  };

  // Provider delete from Providers tab
  const handleDeleteProvider = async () => {
    if (!confirmDeleteProvider) return;
    setDeletingProvider(true);
    try {
      const res = await fetch(
        `/api/theater/libraries?id=${encodeURIComponent(confirmDeleteProvider.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      toast.success('Provider deleted');
      window.dispatchEvent(new CustomEvent('theater-libraries-updated'));
      setConfirmDeleteProvider(null);
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setDeletingProvider(false);
    }
  };

  // Storage actions
  const handleAddFolder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newFolderPath.trim()) {
      toast.error('Select a folder path');
      return;
    }
    setAddingFolder(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_folder',
          path: newFolderPath.trim(),
          name: newFolderName.trim() || undefined,
          isDefault: newFolderDefault,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Add failed');
      toast.success('Folder added');
      setNewFolderName('');
      setNewFolderPath('');
      setNewFolderDefault(false);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Add failed');
    } finally {
      setAddingFolder(false);
    }
  };

  const handleDeleteFolder = async () => {
    if (!confirmDeleteFolder) return;
    setDeletingFolder(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_folder', id: confirmDeleteFolder.id }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      toast.success('Folder removed');
      setConfirmDeleteFolder(null);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setDeletingFolder(false);
    }
  };

  // Rules actions
  const handleAddRule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!ruleName.trim() || !ruleQuery.trim() || !ruleFolder.trim()) {
      toast.error('Fill name, query, and folder');
      return;
    }
    setSavingRule(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_rule',
          rule: {
            name: ruleName.trim(),
            query: ruleQuery.trim(),
            rule_type: ruleType,
            channel_scope: ruleScope,
            destination_folder: ruleFolder.trim(),
            padding_minutes: rulePadding,
            check_missing_from_library: ruleCheckMissing,
            enabled: true,
          },
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Save rule failed');
      toast.success('Rule created');
      setRuleName('');
      setRuleQuery('');
      setRuleCheckMissing(false);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Save rule failed');
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleRule = async (rule: DvrRule, nextEnabled: boolean) => {
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_rule',
          rule: { ...rule, enabled: nextEnabled },
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Update failed');
      setDvrRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, enabled: nextEnabled } : r))
      );
    } catch (err: any) {
      toast.error(err?.message || 'Update failed');
    }
  };

  const handleDeleteRule = async () => {
    if (!confirmDeleteRule) return;
    setDeletingRule(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_rule', id: confirmDeleteRule.id }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      toast.success('Rule deleted');
      setConfirmDeleteRule(null);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setDeletingRule(false);
    }
  };

  const handleScanRules = async () => {
    if (!selectedLibraryId) return;
    setScanningRules(true);
    try {
      const res = await fetch('/api/theater/iptv/dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scan_rules', libraryId: selectedLibraryId }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Scan failed');
      toast.success(`Matched ${Number(data?.matchedCount || 0)}`);
      await fetchDvrOnly();
    } catch (err: any) {
      toast.error(err?.message || 'Scan failed');
    } finally {
      setScanningRules(false);
    }
  };

  // Timeline axis math
  const windowStartMs = windowStart.getTime();
  const windowTotalMs = windowHours * 3600 * 1000;
  const windowEndMs = windowStartMs + windowTotalMs;
  const timelineTicks = useMemo(() => {
    const arr: Date[] = [];
    const slotCount = windowHours * 2;
    for (let i = 0; i < slotCount; i++) {
      arr.push(new Date(windowStartMs + i * 30 * 60 * 1000));
    }
    return arr;
  }, [windowStartMs, windowHours]);

  const nowPercent =
    nowMs >= windowStartMs && nowMs <= windowEndMs
      ? ((nowMs - windowStartMs) / windowTotalMs) * 100
      : null;

  const activeRecCount = useMemo(
    () => dvrRecordings.filter((r) => r.status === 'recording').length,
    [dvrRecordings]
  );

  const isEpgSyncRunning =
    epgSyncProgress &&
    ['downloading', 'parsing', 'saving', 'scanning_rules'].includes(epgSyncProgress.status);

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Clean Single Header: Provider Dropdown + Edit + Add + 6 IconTabs */}
      <PageHeader
        title="Live TV"
        tabs={
          <IconTabs
            activeId={activeTab}
            onChange={setActiveTab}
            items={[
              { id: 'guide', icon: <CalendarRange />, title: 'TV Guide' },
              {
                id: 'shortlists',
                icon: <ListChecks />,
                title: 'Shortlists',
                badge: shortlists.length || undefined,
              },
              {
                id: 'recordings',
                icon: <Disc />,
                title: 'Recordings',
                badge: activeRecCount > 0 ? activeRecCount : dvrRecordings.length || undefined,
              },
              {
                id: 'providers',
                icon: <Server />,
                title: 'Providers',
                badge: libraries.length || undefined,
              },
              {
                id: 'storage',
                icon: <HardDrive />,
                title: 'Storage',
                badge: dvrFolders.length || undefined,
              },
              {
                id: 'rules',
                icon: <Sparkles />,
                title: 'Smart Rules',
                badge: dvrRules.length || undefined,
              },
            ]}
          />
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {libraries.length > 0 && (
              <Select
                value={selectedLibraryId}
                onChange={(id) => {
                  setSelectedLibraryId(id);
                  setGuideShortlistId('ALL');
                  setGuideCategory('ALL');
                  setGuideLimit(40);
                  void fetchProviderData(id);
                }}
                title="Select IPTV provider"
                className="min-w-[170px] max-w-[240px]"
                options={libraries.map((l) => ({ value: l.id, label: l.name }))}
              />
            )}
            {activeLibrary && (
              <IconButton
                icon={<Settings />}
                title="Edit provider settings"
                onClick={() => setSettingsLib(activeLibrary)}
              />
            )}
            <IconButton
              icon={<Plus />}
              title="Add IPTV provider"
              variant="primary"
              onClick={() => setAddProviderOpen(true)}
            />
          </div>
        }
      />

      {/* Empty State when no providers */}
      {!loading && libraries.length === 0 && activeTab !== 'storage' && activeTab !== 'recordings' && (
        <EmptyState
          icon={<Tv />}
          title="No Providers"
          action={
            <IconButton
              icon={<Plus />}
              title="Add IPTV provider"
              variant="primary"
              size="lg"
              onClick={() => setAddProviderOpen(true)}
            />
          }
        />
      )}

      {/* ====================================================================
       * TAB 1: TV GUIDE
       * ================================================================== */}
      {activeTab === 'guide' && libraries.length > 0 && (
        <div className="space-y-4 min-w-0">
          {/* Controls bar */}
          <Card padding="sm" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <IconTabs
                activeId={guideView}
                onChange={(id) => setGuideView(id as 'timeline' | 'cards')}
                items={[
                  { id: 'timeline', icon: <CalendarRange />, title: 'Timeline grid' },
                  { id: 'cards', icon: <LayoutGrid />, title: 'Channel cards' },
                ]}
              />
              {activeLibrary && (
                <IconButton
                  icon={<RefreshCw />}
                  title="Sync EPG guide"
                  variant="active"
                  onClick={() => void triggerEpgSync(activeLibrary)}
                />
              )}
              <SearchBar
                value={guideSearch}
                onChange={(v) => {
                  setGuideSearch(v);
                  setGuideLimit(40);
                }}
                placeholder="Search"
                title="Search channels and shows"
                className="flex-1 min-w-[180px]"
              />
              <Select
                value={guideShortlistId}
                onChange={(v) => {
                  setGuideShortlistId(v);
                  setGuideLimit(40);
                }}
                title="Shortlist filter"
                className="min-w-[150px]"
                options={[
                  { value: 'ALL', label: 'All Lists' },
                  ...shortlists.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
              <Select
                value={guideCategory}
                onChange={(v) => {
                  setGuideCategory(v);
                  setGuideLimit(40);
                }}
                title="Category filter"
                className="min-w-[160px]"
                options={[
                  { value: 'ALL', label: 'All Categories' },
                  ...categories.map((c) => ({ value: c.name, label: `${c.name} (${c.count})` })),
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/[0.07]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <TextButton
                  size="sm"
                  onClick={() => setWindowStart((d) => new Date(d.getTime() - 2 * 3600 * 1000))}
                >
                  -2h
                </TextButton>
                <TextButton
                  size="sm"
                  variant="active"
                  onClick={() => {
                    const d = new Date();
                    d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
                    d.setHours(d.getHours() - 1);
                    setWindowStart(d);
                  }}
                >
                  Now
                </TextButton>
                <TextButton
                  size="sm"
                  onClick={() => setWindowStart((d) => new Date(d.getTime() + 2 * 3600 * 1000))}
                >
                  +2h
                </TextButton>
                <input
                  type="date"
                  value={localDateKey(windowStart)}
                  onChange={(e) => {
                    const parts = e.target.value.split('-').map(Number);
                    if (parts.length === 3) {
                      setWindowStart(new Date(parts[0], parts[1] - 1, parts[2], 8, 0, 0));
                    }
                  }}
                  title="Jump to date"
                  className="h-10 px-3 rounded-lg bg-[#0b0d10] border border-white/[0.1] text-sm text-[#f4f6f9] focus:border-[#14b8a6] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {([2, 4, 6] as const).map((h) => (
                  <TextButton
                    key={h}
                    size="sm"
                    active={windowHours === h}
                    onClick={() => setWindowHours(h)}
                  >
                    {h}h
                  </TextButton>
                ))}
                <Badge tone="neutral">{filteredGuideChannels.length.toLocaleString()}</Badge>
              </div>
            </div>
          </Card>

          {filteredGuideChannels.length === 0 ? (
            <EmptyState icon={<Tv />} title="No Channels" />
          ) : guideView === 'timeline' ? (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <div className="min-w-[820px]">
                  {/* Time Header */}
                  <div className="flex border-b border-white/[0.07] bg-[#0d1016]">
                    <div className="w-56 shrink-0 px-4 py-3 border-r border-white/[0.07] sticky left-0 z-20 bg-[#0d1016] flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#aeb8c9]">
                        {fmtDayLabel(localDateKey(windowStart))}
                      </span>
                      <Badge tone="neutral">{visibleGuideChannels.length}</Badge>
                    </div>
                    <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${timelineTicks.length}, minmax(0, 1fr))` }}>
                      {timelineTicks.map((t, i) => (
                        <div
                          key={i}
                          className="px-2.5 py-3 text-sm font-semibold tabular-nums text-[#aeb8c9] border-r border-white/[0.07]/60 last:border-r-0"
                        >
                          {fmtTimeShort(t)}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Channel Rows */}
                  <div className="divide-y divide-white/[0.06]">
                    {visibleGuideChannels.map((ch) => {
                      const progs = lookupChannelPrograms(epgMap, ch).filter((p) => {
                        const s = safeDate(p.start_time)?.getTime() || 0;
                        const e = safeDate(p.end_time)?.getTime() || 0;
                        return e > windowStartMs && s < windowEndMs;
                      });

                      return (
                        <div key={ch.id} className="flex min-h-[68px] hover:bg-[#1b212b]/35">
                          <button
                            type="button"
                            onClick={() => void openChannelSchedule(ch)}
                            title={`Open 7-day schedule for ${ch.cleanName || ch.name}`}
                            className="w-56 shrink-0 px-3 py-2.5 border-r border-white/[0.07] sticky left-0 z-10 bg-[#11141a] hover:bg-[#1b212b] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                          >
                            <MediaThumb
                              src={ch.logo}
                              alt={ch.name}
                              fallback={<Tv className="w-5 h-5" />}
                              className="w-10 h-10 rounded-lg object-contain shrink-0 p-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[#f4f6f9] truncate">
                                {ch.cleanName || ch.name}
                              </div>
                              <div className="text-sm text-[#7f8ba0] truncate">{ch.group}</div>
                            </div>
                          </button>

                          <div className="flex-1 relative bg-[#0b0d10]/50">
                            {nowPercent !== null && (
                              <div
                                className="absolute top-0 bottom-0 w-0.5 bg-[#14b8a6] z-10 pointer-events-none"
                                style={{ left: `${nowPercent}%` }}
                              />
                            )}
                            {progs.length === 0 ? (
                              <div className="h-full flex items-center px-4 text-sm text-[#7f8ba0]">
                                â€”
                              </div>
                            ) : (
                              progs.map((p) => {
                                const sMs = safeDate(p.start_time)?.getTime() || windowStartMs;
                                const eMs = safeDate(p.end_time)?.getTime() || sMs + 1800000;
                                const clampedStart = Math.max(windowStartMs, sMs);
                                const clampedEnd = Math.min(windowEndMs, eMs);
                                const leftPct = ((clampedStart - windowStartMs) / windowTotalMs) * 100;
                                const widthPct = Math.max(
                                  2,
                                  ((clampedEnd - clampedStart) / windowTotalMs) * 100
                                );
                                const isLive = sMs <= nowMs && eMs > nowMs;

                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => {
                                      setQuickRecord({ channel: ch, program: p });
                                      setShowRecordBrowser(false);
                                    }}
                                    title={`${p.title} (${fmtTimeShort(p.start_time)}â€“${fmtTimeShort(p.end_time)})`}
                                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                    className={cn(
                                      'absolute top-1.5 bottom-1.5 px-2.5 rounded-lg border text-left overflow-hidden flex flex-col justify-center transition-colors cursor-pointer',
                                      isLive
                                        ? 'bg-[#14b8a6]/18 border-[#14b8a6]/55 text-[#f4f6f9] hover:bg-[#14b8a6]/28'
                                        : 'bg-[#11141a] border-white/[0.1] text-[#cbd4e1] hover:border-[#14b8a6]/60'
                                    )}
                                  >
                                    <div className="text-sm font-semibold truncate">{p.title}</div>
                                    <div className="text-sm text-[#aeb8c9] tabular-nums truncate">
                                      {fmtTimeShort(p.start_time)}â€“{fmtTimeShort(p.end_time)}
                                    </div>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Card>
          ) : (
            /* Channel Cards View */
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleGuideChannels.map((ch) => {
                const progs = lookupChannelPrograms(epgMap, ch);
                const liveProg = progs.find((p) => {
                  const s = safeDate(p.start_time)?.getTime() || 0;
                  const e = safeDate(p.end_time)?.getTime() || 0;
                  return s <= nowMs && e > nowMs;
                });
                const nextProg = progs.find((p) => (safeDate(p.start_time)?.getTime() || 0) > nowMs);

                let pct = 0;
                if (liveProg) {
                  const s = safeDate(liveProg.start_time)?.getTime() || 0;
                  const e = safeDate(liveProg.end_time)?.getTime() || 1;
                  pct = Math.max(0, Math.min(100, Math.round(((nowMs - s) / Math.max(1, e - s)) * 100)));
                }

                return (
                  <Card key={ch.id} padding="sm" className="flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => void openChannelSchedule(ch)}
                        title={`Open 7-day schedule for ${ch.cleanName || ch.name}`}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <MediaThumb
                          src={ch.logo}
                          alt={ch.name}
                          fallback={<Tv className="w-6 h-6" />}
                          className="w-12 h-12 rounded-xl object-contain shrink-0 p-1"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-semibold text-[#f4f6f9] truncate">
                            {ch.cleanName || ch.name}
                          </div>
                          <div className="text-sm text-[#7f8ba0] truncate">{ch.group}</div>
                        </div>
                      </button>
                      {ch.streams?.[0]?.quality && (
                        <Badge tone="neutral">{ch.streams[0].quality}</Badge>
                      )}
                    </div>

                    {liveProg ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickRecord({ channel: ch, program: liveProg });
                          setShowRecordBrowser(false);
                        }}
                        className="w-full p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 text-left space-y-2 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone="accent">LIVE</Badge>
                          <span className="text-sm tabular-nums text-[#aeb8c9]">
                            {fmtTimeShort(liveProg.start_time)}â€“{fmtTimeShort(liveProg.end_time)}
                          </span>
                        </div>
                        <div className="text-base font-semibold text-[#f4f6f9] truncate">
                          {liveProg.title}
                        </div>
                        <ProgressBar percent={pct} height="sm" />
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] text-sm text-[#7f8ba0]">
                        â€”
                      </div>
                    )}

                    {nextProg && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickRecord({ channel: ch, program: nextProg });
                          setShowRecordBrowser(false);
                        }}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0b0d10] border border-white/[0.07] hover:border-white/[0.16] text-left cursor-pointer"
                      >
                        <span className="text-sm text-[#cbd4e1] truncate">{nextProg.title}</span>
                        <span className="text-sm tabular-nums text-[#7f8ba0] shrink-0">
                          {fmtTimeShort(nextProg.start_time)}
                        </span>
                      </button>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {filteredGuideChannels.length > guideLimit && (
            <div className="flex justify-center pt-2">
              <TextButton onClick={() => setGuideLimit((n) => n + 40)}>
                +{Math.min(40, filteredGuideChannels.length - guideLimit)}
              </TextButton>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
       * TAB 2: SHORTLISTS
       * ================================================================== */}
      {activeTab === 'shortlists' && libraries.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Badge tone="neutral">{channels.length.toLocaleString()}</Badge>
            <div className="flex items-center gap-2">
              <IconButton
                icon={<Layers />}
                title="Auto-group duplicate channels"
                onClick={() => setAutoGroupOpen(true)}
                disabled={channels.length < 2}
              />
              <IconButton
                icon={<Plus />}
                title="Create new shortlist"
                variant="primary"
                onClick={() => openShortlistEditor()}
              />
            </div>
          </div>

          {shortlists.length === 0 ? (
            <EmptyState
              icon={<ListChecks />}
              title="No Shortlists"
              action={
                <IconButton
                  icon={<Plus />}
                  title="Create shortlist"
                  variant="primary"
                  size="lg"
                  onClick={() => openShortlistEditor()}
                />
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {shortlists.map((sl) => {
                const sample = channels.filter((c) => sl.channelIds.includes(c.id)).slice(0, 6);
                return (
                  <Card key={sl.id} className="flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-lg font-semibold text-[#f4f6f9] truncate">
                          {sl.name}
                        </div>
                        <div className="mt-1">
                          <Badge tone="accent">{sl.channelIds.length}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <IconButton
                          icon={<Pencil />}
                          title={`Edit ${sl.name}`}
                          size="sm"
                          onClick={() => openShortlistEditor(sl)}
                        />
                        <IconButton
                          icon={<Trash2 />}
                          title={`Delete ${sl.name}`}
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmDeleteSl(sl)}
                        />
                      </div>
                    </div>

                    {sample.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {sample.map((ch) => (
                          <MediaThumb
                            key={ch.id}
                            src={ch.logo}
                            alt={ch.name}
                            fallback={<Tv className="w-5 h-5" />}
                            className="w-10 h-10 rounded-lg object-contain shrink-0 p-1 bg-[#0d1016] border border-white/[0.07]"
                          />
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
       * TAB 3: RECORDINGS
       * ================================================================== */}
      {activeTab === 'recordings' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ['all', 'All'],
                  ['active', 'Live'],
                  ['scheduled', 'Queued'],
                  ['completed', 'Done'],
                  ['failed', 'Failed'],
                ] as const
              ).map(([id, label]) => (
                <TextButton
                  key={id}
                  size="sm"
                  active={recFilter === id}
                  onClick={() => setRecFilter(id)}
                >
                  {label}
                </TextButton>
              ))}
            </div>
            <IconButton
              icon={<RefreshCw />}
              title="Refresh recordings"
              onClick={() => void fetchDvrOnly()}
            />
          </div>

          {filteredRecordings.length === 0 ? (
            <EmptyState icon={<Disc />} title="No Recordings" />
          ) : (
            <div className="space-y-3">
              {filteredRecordings.map((rec) => {
                const statusTone =
                  rec.status === 'recording'
                    ? 'danger'
                    : rec.status === 'scheduled'
                    ? 'info'
                    : rec.status === 'completed'
                    ? 'ok'
                    : rec.status === 'failed'
                    ? 'warn'
                    : 'neutral';
                const canCancel = rec.status === 'recording' || rec.status === 'scheduled';
                return (
                  <Card key={rec.id} padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <MediaThumb
                        src={rec.channel_logo}
                        alt={rec.channel_name}
                        fallback={<Video className="w-6 h-6" />}
                        className="w-12 h-12 rounded-xl object-contain shrink-0 p-1"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-base font-semibold text-[#f4f6f9] truncate">
                          {rec.program_title}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-sm text-[#aeb8c9]">
                          <span>{rec.channel_name}</span>
                          <span>â€¢</span>
                          <span className="tabular-nums">
                            {fmtTimeShort(rec.start_time)}â€“{fmtTimeShort(rec.end_time)}
                          </span>
                          {rec.format && <Badge tone="neutral">{rec.format.toUpperCase()}</Badge>}
                          {(rec.file_size || 0) > 0 && (
                            <Badge tone="neutral">{formatBytes(rec.file_size)}</Badge>
                          )}
                        </div>
                        <div className="text-sm text-[#7f8ba0] truncate" title={rec.file_path || rec.destination_path}>
                          {rec.destination_path}
                        </div>
                        {rec.error_message && (
                          <div className="text-sm text-[#fca5a5] truncate">{rec.error_message}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <Badge tone={statusTone}>{rec.status}</Badge>
                      {canCancel ? (
                        <IconButton
                          icon={<X />}
                          title="Cancel recording"
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmCancelRec(rec)}
                        />
                      ) : (
                        <IconButton
                          icon={<Trash2 />}
                          title="Remove recording entry"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteRec(rec)}
                        />
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
       * TAB 4: PROVIDERS
       * ================================================================== */}
      {activeTab === 'providers' && (
        <div className="space-y-4">
          {libraries.length === 0 ? (
            <EmptyState
              icon={<Server />}
              title="No Providers"
              action={
                <IconButton
                  icon={<Plus />}
                  title="Add IPTV provider"
                  variant="primary"
                  size="lg"
                  onClick={() => setAddProviderOpen(true)}
                />
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {libraries.map((lib) => {
                const isSelected = lib.id === selectedLibraryId;
                const interval = lib.folders?.[2] || '24';
                const lastSync = lib.folders?.[3] || '';
                const scope = lib.folders?.[4] || 'all';
                const hasEpg = Boolean(lib.folders?.[1]);
                return (
                  <Card
                    key={lib.id}
                    className={cn(
                      'flex flex-col justify-between gap-4',
                      isSelected && 'border-[#14b8a6]/55'
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-lg font-semibold text-[#f4f6f9] truncate">
                            {lib.name}
                          </span>
                          {isSelected && <Badge tone="accent">Active</Badge>}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge tone={hasEpg ? 'ok' : 'warn'}>{hasEpg ? 'EPG' : 'No EPG'}</Badge>
                          <Badge tone="neutral">{interval === '0' ? 'Manual' : `${interval}h`}</Badge>
                          <Badge tone="neutral">
                            {scope === 'all'
                              ? 'All'
                              : scope.startsWith('groups:')
                              ? 'Groups'
                              : 'Shortlists'}
                          </Badge>
                          {lastSync && safeDate(lastSync) && (
                            <Badge tone="info">{formatRelative(lastSync)}</Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
                      {!isSelected && (
                        <IconButton
                          icon={<Check />}
                          title={`Select ${lib.name}`}
                          size="sm"
                          onClick={() => {
                            setSelectedLibraryId(lib.id);
                            void fetchProviderData(lib.id);
                          }}
                        />
                      )}
                      <IconButton
                        icon={<RefreshCw />}
                        title="Sync EPG guide"
                        size="sm"
                        variant="active"
                        onClick={() => void triggerEpgSync(lib)}
                      />
                      <IconButton
                        icon={<Settings />}
                        title="Provider settings"
                        size="sm"
                        onClick={() => setSettingsLib(lib)}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title={`Delete ${lib.name}`}
                        size="sm"
                        variant="danger"
                        onClick={() => setConfirmDeleteProvider(lib)}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
       * TAB 5: STORAGE
       * ================================================================== */}
      {activeTab === 'storage' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-6 h-6 text-[#14b8a6]" />
                <span className="text-lg font-semibold text-[#f4f6f9]">Add Folder</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-[#aeb8c9]">Default</span>
                <Switch
                  checked={newFolderDefault}
                  onChange={setNewFolderDefault}
                  title="Set as default DVR folder"
                />
              </div>
            </div>

            <form onSubmit={handleAddFolder} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextField
                  label="Name"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Recordings"
                />
                <TextField
                  label="Path"
                  value={newFolderPath}
                  onChange={(e) => setNewFolderPath(e.target.value)}
                  placeholder="/mnt/user/..."
                />
              </div>

              <ServerFolderBrowser
                selectedPath={newFolderPath}
                onSelectPath={(p) => {
                  setNewFolderPath(p);
                  if (!newFolderName.trim()) {
                    const seg = p.split(/[\\/]/).filter(Boolean).pop();
                    if (seg) setNewFolderName(seg);
                  }
                }}
              />

              <div className="flex justify-end">
                <IconButton
                  type="submit"
                  icon={<FolderPlus />}
                  title="Add storage folder"
                  variant="primary"
                  loading={addingFolder}
                  disabled={!newFolderPath.trim()}
                />
              </div>
            </form>
          </Card>

          <div className="lg:col-span-6 space-y-3">
            {dvrFolders.length === 0 ? (
              <EmptyState icon={<HardDrive />} title="No Folders" />
            ) : (
              dvrFolders.map((fld) => {
                const isAutoPlex = fld.id.startsWith('plex_lib_');
                return (
                  <Card key={fld.id} padding="sm" className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <HardDrive className="w-6 h-6 text-[#14b8a6] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-semibold text-[#f4f6f9] truncate">
                            {fld.name}
                          </span>
                          {fld.is_default && <Badge tone="accent">Default</Badge>}
                        </div>
                        <div className="text-sm text-[#7f8ba0] truncate" title={fld.path}>
                          {fld.path}
                        </div>
                      </div>
                    </div>
                    {!isAutoPlex && (
                      <IconButton
                        icon={<Trash2 />}
                        title={`Delete ${fld.name}`}
                        size="sm"
                        variant="danger"
                        onClick={() => setConfirmDeleteFolder(fld)}
                      />
                    )}
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 6: SMART RULES
       * ================================================================== */}
      {activeTab === 'rules' && (
        <div className="space-y-5">
          <div className="flex items-center justify-end gap-2">
            <IconButton
              icon={<Radar />}
              title="Scan TV guide against active rules"
              variant="primary"
              loading={scanningRules}
              disabled={!selectedLibraryId}
              onClick={() => void handleScanRules()}
            />
          </div>

          <Card className="space-y-4">
            <form onSubmit={handleAddRule} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <TextField
                  label="Name"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Rule"
                />
                <TextField
                  label="Query"
                  value={ruleQuery}
                  onChange={(e) => setRuleQuery(e.target.value)}
                  placeholder="Keywords"
                />
                <Select
                  label="Type"
                  value={ruleType}
                  onChange={(v) => setRuleType(v as DvrRule['rule_type'])}
                  options={[
                    { value: 'keyword', label: 'Keyword' },
                    { value: 'title', label: 'Title' },
                    { value: 'sports', label: 'Sports' },
                    { value: 'actor', label: 'Actor' },
                  ]}
                />
                <Select
                  label="Scope"
                  value={ruleScope}
                  onChange={setRuleScope}
                  options={[
                    { value: 'all', label: 'All' },
                    ...categories.map((c) => ({ value: c.name, label: c.name })),
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="flex items-end gap-2 sm:col-span-2">
                  <Select
                    label="Folder"
                    value={ruleFolder}
                    onChange={setRuleFolder}
                    className="flex-1"
                    options={
                      dvrFolders.length > 0
                        ? [
                            ...dvrFolders.map((f) => ({ value: f.path, label: `${f.name} (${f.path})` })),
                            ...(ruleFolder && !dvrFolders.some((f) => f.path === ruleFolder)
                              ? [{ value: ruleFolder, label: ruleFolder }]
                              : []),
                          ]
                        : [{ value: ruleFolder || '', label: ruleFolder || 'Select folder' }]
                    }
                  />
                  <IconButton
                    icon={<FolderOpen />}
                    title="Browse server folders"
                    active={showRuleBrowser}
                    onClick={() => setShowRuleBrowser((v) => !v)}
                  />
                </div>
                <NumberField
                  label="Padding"
                  value={rulePadding}
                  onCommit={setRulePadding}
                  min={0}
                  max={120}
                  suffix="m"
                />
              </div>

              {showRuleBrowser && (
                <ServerFolderBrowser
                  selectedPath={ruleFolder}
                  onSelectPath={(p) => {
                    setRuleFolder(p);
                    setShowRuleBrowser(false);
                  }}
                />
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.07] flex-wrap">
                <div className="flex items-center gap-2.5">
                  <Switch
                    checked={ruleCheckMissing}
                    onChange={setRuleCheckMissing}
                    title="Only record if missing from media library"
                  />
                  <span className="text-sm font-medium text-[#cbd4e1]">Missing</span>
                </div>
                <IconButton
                  type="submit"
                  icon={<Plus />}
                  title="Save smart DVR rule"
                  variant="primary"
                  loading={savingRule}
                  disabled={!ruleName.trim() || !ruleQuery.trim() || !ruleFolder.trim()}
                />
              </div>
            </form>
          </Card>

          {dvrRules.length === 0 ? (
            <EmptyState icon={<Sparkles />} title="No Rules" />
          ) : (
            <div className="space-y-3">
              {dvrRules.map((r) => (
                <Card key={r.id} padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-semibold text-[#f4f6f9]">{r.name}</span>
                      <Badge tone="accent">{r.query}</Badge>
                      <Badge tone="neutral">{r.rule_type}</Badge>
                      <Badge tone="neutral">+{r.padding_minutes}m</Badge>
                      {r.check_missing_from_library && <Badge tone="info">Missing</Badge>}
                    </div>
                    <div className="text-sm text-[#7f8ba0] truncate" title={r.destination_folder}>
                      {r.destination_folder}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
                    <Switch
                      checked={r.enabled}
                      onChange={(next) => void handleToggleRule(r, next)}
                      title={r.enabled ? 'Disable rule' : 'Enable rule'}
                    />
                    <IconButton
                      icon={<Trash2 />}
                      title={`Delete ${r.name}`}
                      size="sm"
                      variant="danger"
                      onClick={() => setConfirmDeleteRule(r)}
                    />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
       * SINGLE CHANNEL 7-DAY SCHEDULE MODAL (localDateKey + safeDate)
       * ================================================================== */}
      <Modal
        open={Boolean(channelSchedule)}
        onClose={() => setChannelSchedule(null)}
        title={channelSchedule?.channel.cleanName || channelSchedule?.channel.name || 'Schedule'}
        size="lg"
        headerLeft={
          channelSchedule ? (
            <MediaThumb
              src={channelSchedule.channel.logo}
              alt={channelSchedule.channel.name}
              fallback={<Tv className="w-5 h-5" />}
              className="w-9 h-9 rounded-lg object-contain p-0.5"
            />
          ) : undefined
        }
      >
        {channelSchedule && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {scheduleDayKeys.map((dayKey) => (
                <TextButton
                  key={dayKey}
                  size="sm"
                  active={channelSchedule.selectedDate === dayKey}
                  onClick={() =>
                    setChannelSchedule((prev) =>
                      prev ? { ...prev, selectedDate: dayKey } : null
                    )
                  }
                >
                  {fmtDayLabel(dayKey)}
                </TextButton>
              ))}
            </div>

            <SearchBar
              value={channelSchedule.search}
              onChange={(v) =>
                setChannelSchedule((prev) => (prev ? { ...prev, search: v } : null))
              }
              placeholder="Search"
              title="Search channel schedule"
            />

            {channelSchedule.loading ? (
              <div className="py-10 text-center text-base text-[#aeb8c9]">Loading...</div>
            ) : scheduleVisiblePrograms.length === 0 ? (
              <EmptyState icon={<Clock />} title="No Programs" />
            ) : (
              <div className="space-y-2 max-h-[55dvh] overflow-y-auto pr-1">
                {scheduleVisiblePrograms.map((p) => {
                  const sMs = safeDate(p.start_time)?.getTime() || 0;
                  const eMs = safeDate(p.end_time)?.getTime() || 0;
                  const isLive = sMs <= nowMs && eMs > nowMs;
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        'flex items-center justify-between gap-3 p-3 rounded-xl border',
                        isLive
                          ? 'bg-[#14b8a6]/12 border-[#14b8a6]/45'
                          : 'bg-[#0d1016] border-white/[0.07]'
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold tabular-nums text-[#5eead4]">
                            {fmtTimeShort(p.start_time)}â€“{fmtTimeShort(p.end_time)}
                          </span>
                          {isLive && <Badge tone="accent">LIVE</Badge>}
                        </div>
                        <div className="text-base font-semibold text-[#f4f6f9]">{p.title}</div>
                        {p.description && (
                          <div className="text-sm text-[#aeb8c9] line-clamp-2">
                            {p.description}
                          </div>
                        )}
                      </div>
                      <IconButton
                        icon={<CircleDot />}
                        title={`Record ${p.title}`}
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setQuickRecord({ channel: channelSchedule.channel, program: p });
                          setShowRecordBrowser(false);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ====================================================================
       * QUICK RECORD MODAL (With Server Folder Browser & Presets)
       * ================================================================== */}
      <Modal
        open={Boolean(quickRecord)}
        onClose={() => {
          setQuickRecord(null);
          setShowRecordBrowser(false);
        }}
        title="Record"
        size="md"
        zIndexClass="z-[250]"
        headerLeft={<CircleDot className="w-6 h-6 text-[#ef4444]" />}
        footer={
          <>
            <IconButton
              icon={<X />}
              title="Cancel"
              onClick={() => setQuickRecord(null)}
              disabled={schedulingRecord}
            />
            <IconButton
              icon={<Check />}
              title="Confirm recording"
              variant="primary"
              loading={schedulingRecord}
              disabled={!recordFolder.trim()}
              onClick={() => void handleQuickRecordSubmit()}
            />
          </>
        }
      >
        {quickRecord && (
          <div className="space-y-4">
            <Card padding="sm" className="bg-[#0d1016] flex items-center gap-3">
              <MediaThumb
                src={quickRecord.channel.logo}
                alt={quickRecord.channel.name}
                fallback={<Tv className="w-6 h-6" />}
                className="w-12 h-12 rounded-xl object-contain shrink-0 p-1"
              />
              <div className="min-w-0 flex-1">
                <div className="text-base font-semibold text-[#f4f6f9] truncate">
                  {quickRecord.program.title}
                </div>
                <div className="text-sm text-[#aeb8c9] tabular-nums">
                  {quickRecord.channel.cleanName || quickRecord.channel.name} â€¢{' '}
                  {fmtTimeShort(quickRecord.program.start_time)}â€“
                  {fmtTimeShort(quickRecord.program.end_time)}
                </div>
              </div>
            </Card>

            {/* Format */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-medium text-[#aeb8c9]">Format</span>
              <div className="flex items-center gap-1.5">
                {(['mp4', 'mkv', 'mp3'] as const).map((fmt) => (
                  <TextButton
                    key={fmt}
                    size="sm"
                    active={recordFormat === fmt}
                    onClick={() => setRecordFormat(fmt)}
                  >
                    .{fmt}
                  </TextButton>
                ))}
              </div>
            </div>

            {/* Folder quick presets + Server Folder Browser */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[#aeb8c9]">Folder</span>
                <IconButton
                  icon={<FolderOpen />}
                  title="Browse server folders"
                  size="sm"
                  active={showRecordBrowser}
                  onClick={() => setShowRecordBrowser((v) => !v)}
                />
              </div>

              {dvrFolders.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {dvrFolders.map((f) => (
                    <TextButton
                      key={f.id}
                      size="sm"
                      active={recordFolder === f.path}
                      onClick={() => setRecordFolder(f.path)}
                    >
                      {f.name}
                    </TextButton>
                  ))}
                </div>
              )}

              <TextField
                value={recordFolder}
                onChange={(e) => setRecordFolder(e.target.value)}
                placeholder="/mnt/user/..."
              />

              {showRecordBrowser && (
                <ServerFolderBrowser
                  selectedPath={recordFolder}
                  onSelectPath={(p) => {
                    setRecordFolder(p);
                    setShowRecordBrowser(false);
                  }}
                />
              )}
            </div>

            {/* Padding */}
            <div className="flex items-end justify-between gap-3 flex-wrap">
              <NumberField
                label="Padding"
                value={recordPadding}
                onCommit={setRecordPadding}
                min={0}
                max={120}
                suffix="m"
                className="w-32"
              />
              <div className="flex items-center gap-1.5">
                {[0, 5, 15, 30].map((m) => (
                  <TextButton
                    key={m}
                    size="sm"
                    active={recordPadding === m}
                    onClick={() => setRecordPadding(m)}
                  >
                    {m}m
                  </TextButton>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ====================================================================
       * SHORTLIST EDITOR MODAL
       * ================================================================== */}
      <Modal
        open={Boolean(editingShortlist)}
        onClose={() => setEditingShortlist(null)}
        title={editingShortlist?.id ? 'Shortlist' : 'New Shortlist'}
        size="xl"
        headerLeft={<ListChecks className="w-6 h-6 text-[#14b8a6]" />}
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2">
              <Badge tone="accent">{slDraftIds.length}</Badge>
              {slRemovedIds.length > 0 && (
                <IconButton
                  icon={<Undo2 />}
                  title="Undo last channel removal"
                  size="sm"
                  variant="warning"
                  badge={slRemovedIds.length}
                  onClick={handleUndoRemoval}
                />
              )}
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                icon={<X />}
                title="Cancel"
                onClick={() => setEditingShortlist(null)}
                disabled={savingShortlist}
              />
              <IconButton
                icon={<Save />}
                title="Save shortlist"
                variant="primary"
                loading={savingShortlist}
                disabled={!slDraftName.trim()}
                onClick={() => void handleSaveShortlist()}
              />
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <TextField
              label="Name"
              value={slDraftName}
              onChange={(e) => setSlDraftName(e.target.value)}
              placeholder="Shortlist"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <TextButton
                  size="sm"
                  active={slBrowseTab === 'selected'}
                  onClick={() => {
                    setSlBrowseTab('selected');
                    setSlRenderLimit(60);
                  }}
                >
                  Selected ({slDraftIds.length})
                </TextButton>
                <TextButton
                  size="sm"
                  active={slBrowseTab === 'all'}
                  onClick={() => {
                    setSlBrowseTab('all');
                    setSlRenderLimit(60);
                  }}
                >
                  All ({channels.length})
                </TextButton>
              </div>
              <IconTabs
                activeId={slLayout}
                onChange={(id) => setSlLayout(id as 'grid' | 'list')}
                items={[
                  { id: 'list', icon: <List />, title: 'List view' },
                  { id: 'grid', icon: <LayoutGrid />, title: 'Grid view' },
                ]}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <SearchBar
              value={slSearch}
              onChange={(v) => {
                setSlSearch(v);
                setSlRenderLimit(60);
              }}
              placeholder="Search"
              title="Search channels"
              className="flex-1 min-w-[180px]"
            />
            <Select
              value={slCategory}
              onChange={(v) => {
                setSlCategory(v);
                setSlRenderLimit(60);
              }}
              title="Category"
              className="min-w-[160px]"
              options={[
                { value: 'ALL', label: 'All Categories' },
                ...categories.map((c) => ({ value: c.name, label: `${c.name} (${c.count})` })),
              ]}
            />
            <IconButton
              icon={<CheckSquare />}
              title="Select all filtered channels"
              onClick={() =>
                setSlDraftIds((prev) =>
                  Array.from(new Set([...prev, ...slFilteredChannels.map((c) => c.id)]))
                )
              }
            />
            <IconButton
              icon={<Square />}
              title="Deselect all filtered channels"
              onClick={() => {
                const drop = new Set(slFilteredChannels.map((c) => c.id));
                const removedNow = slDraftIds.filter((id) => drop.has(id));
                if (removedNow.length > 0) {
                  setSlRemovedIds((prev) => [...removedNow, ...prev]);
                }
                setSlDraftIds((prev) => prev.filter((id) => !drop.has(id)));
              }}
            />
          </div>

          {slFilteredChannels.length === 0 ? (
            <EmptyState icon={<Tv />} title="No Channels" />
          ) : (
            <div className="space-y-3">
              <div
                className={cn(
                  'max-h-[48dvh] overflow-y-auto pr-1',
                  slLayout === 'grid'
                    ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
                    : 'space-y-1.5'
                )}
              >
                {slVisibleChannels.map((ch) => {
                  const checked = slDraftIdSet.has(ch.id);
                  return (
                    <div
                      key={ch.id}
                      className={cn(
                        'flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border transition-colors',
                        checked
                          ? 'bg-[#14b8a6]/14 border-[#14b8a6]/50'
                          : 'bg-[#0d1016] border-white/[0.07]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleShortlistChannel(ch.id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <MediaThumb
                          src={ch.logo}
                          alt={ch.name}
                          fallback={<Tv className="w-5 h-5" />}
                          className="w-10 h-10 rounded-lg object-contain shrink-0 p-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm sm:text-base font-semibold text-[#f4f6f9] truncate">
                            {ch.cleanName || ch.name}
                          </div>
                          <div className="text-sm text-[#7f8ba0] truncate">{ch.group}</div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <IconButton
                          icon={<Sliders />}
                          title="Manage channel stream sources"
                          size="sm"
                          variant="ghost"
                          badge={(ch.streams?.length || 1) > 1 ? ch.streams?.length : undefined}
                          onClick={() => setSourcesChannel(ch)}
                        />
                        <IconButton
                          icon={<ImageIcon />}
                          title="Edit channel logo"
                          size="sm"
                          variant="ghost"
                          onClick={() => setLogoChannel(ch)}
                        />
                        <IconButton
                          icon={checked ? <CheckSquare /> : <Square />}
                          title={checked ? 'Remove from shortlist' : 'Add to shortlist'}
                          size="sm"
                          active={checked}
                          onClick={() => toggleShortlistChannel(ch.id)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {slFilteredChannels.length > slRenderLimit && (
                <div className="flex justify-center">
                  <TextButton size="sm" onClick={() => setSlRenderLimit((n) => n + 60)}>
                    +{Math.min(60, slFilteredChannels.length - slRenderLimit)}
                  </TextButton>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* ====================================================================
       * EPG SYNC PROGRESS MODAL
       * ================================================================== */}
      <Modal
        open={epgSyncModalOpen}
        onClose={() => {
          clearEpgPoll();
          setEpgSyncModalOpen(false);
        }}
        title="EPG Sync"
        size="sm"
        zIndexClass="z-[260]"
        headerLeft={<Tv className="w-6 h-6 text-[#14b8a6]" />}
        footer={
          <TextButton
            variant={isEpgSyncRunning ? 'default' : 'primary'}
            onClick={() => {
              clearEpgPoll();
              setEpgSyncModalOpen(false);
            }}
          >
            {isEpgSyncRunning ? 'Background' : 'Done'}
          </TextButton>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Badge
              tone={
                epgSyncProgress?.status === 'completed'
                  ? 'ok'
                  : epgSyncProgress?.status === 'error'
                  ? 'danger'
                  : 'accent'
              }
            >
              {epgSyncProgress?.status || 'idle'}
            </Badge>
            <span className="text-base font-semibold tabular-nums text-[#f4f6f9]">
              {epgSyncProgress?.progressPercent ?? 0}%
            </span>
          </div>
          <ProgressBar
            percent={epgSyncProgress?.progressPercent ?? 0}
            tone={
              epgSyncProgress?.status === 'completed'
                ? 'ok'
                : epgSyncProgress?.status === 'error'
                ? 'danger'
                : 'accent'
            }
            height="lg"
          />
          {epgSyncProgress?.message && (
            <div className="text-sm text-[#cbd4e1] break-words">{epgSyncProgress.message}</div>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone="neutral">{(epgSyncProgress?.programCount || 0).toLocaleString()}</Badge>
            {(epgSyncProgress?.ruleMatchesCount || 0) > 0 && (
              <Badge tone="info">DVR {epgSyncProgress?.ruleMatchesCount}</Badge>
            )}
          </div>
        </div>
      </Modal>

      {/* ====================================================================
       * SHARED IPTV MODALS & CONFIRM DIALOGS
       * ================================================================== */}
      <AddIptvProviderModal
        open={addProviderOpen}
        onClose={() => setAddProviderOpen(false)}
        onAdded={(newLibId) => void fetchAll(newLibId)}
      />

      <IptvSettingsModal
        open={Boolean(settingsLib)}
        onClose={() => setSettingsLib(null)}
        library={settingsLib}
        onUpdated={() => void fetchAll(selectedLibraryId)}
      />

      <IptvAutoGroupingModal
        open={autoGroupOpen}
        onClose={() => setAutoGroupOpen(false)}
        libraryId={selectedLibraryId}
        channels={channels}
        onApplied={() => void fetchProviderData(selectedLibraryId)}
      />

      <IptvChannelSourcesModal
        open={Boolean(sourcesChannel)}
        channel={sourcesChannel}
        libraryId={selectedLibraryId}
        allChannels={channels}
        onClose={() => setSourcesChannel(null)}
        onChannelUpdated={() => void fetchProviderData(selectedLibraryId)}
      />

      <ChannelLogoModal
        open={Boolean(logoChannel)}
        onClose={() => setLogoChannel(null)}
        channel={logoChannel}
        libraryId={selectedLibraryId}
        onLogoUpdated={(cid, newLogo) => {
          setChannels((prev) =>
            prev.map((c) => (c.id === cid ? { ...c, logo: newLogo, rawLogo: newLogo } : c))
          );
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteSl)}
        onClose={() => setConfirmDeleteSl(null)}
        onConfirm={handleDeleteShortlist}
        title="Delete Shortlist"
        message={confirmDeleteSl?.name}
        variant="danger"
        confirmTitle="Delete shortlist"
        loading={deletingSl}
      />

      <ConfirmDialog
        open={Boolean(confirmCancelRec)}
        onClose={() => setConfirmCancelRec(null)}
        onConfirm={handleCancelRecording}
        title="Cancel Recording"
        message={confirmCancelRec?.program_title}
        variant="danger"
        confirmTitle="Cancel recording"
        loading={mutatingRec}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteRec)}
        onClose={() => setConfirmDeleteRec(null)}
        onConfirm={handleDeleteRecording}
        title="Remove Recording"
        message={confirmDeleteRec?.program_title}
        variant="danger"
        confirmTitle="Remove recording"
        loading={mutatingRec}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteProvider)}
        onClose={() => setConfirmDeleteProvider(null)}
        onConfirm={handleDeleteProvider}
        title="Delete Provider"
        message={confirmDeleteProvider?.name}
        variant="danger"
        confirmTitle="Delete provider"
        loading={deletingProvider}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteFolder)}
        onClose={() => setConfirmDeleteFolder(null)}
        onConfirm={handleDeleteFolder}
        title="Delete Folder"
        message={confirmDeleteFolder?.name}
        variant="danger"
        confirmTitle="Delete folder"
        loading={deletingFolder}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteRule)}
        onClose={() => setConfirmDeleteRule(null)}
        onConfirm={handleDeleteRule}
        title="Delete Rule"
        message={confirmDeleteRule?.name}
        variant="danger"
        confirmTitle="Delete rule"
        loading={deletingRule}
      />
    </div>
  );
}

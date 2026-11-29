'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sliders,
  Plus,
  RefreshCw,
  Pencil,
  ChevronDown,
  ChevronUp,
  Check,
  X,
  Loader2,
  Film,
  Tv,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  Modal,
  Switch,
  Select,
  NumberField,
  TextField,
  SearchBar,
  Card,
  Badge,
  EmptyState,
} from '@/ui/primitives';
import { twColorToHex } from '@/lib/instanceColor';

interface ArrInstance {
  id: string;
  name: string;
  type: 'radarr' | 'sonarr';
  color?: string;
  enabled?: boolean;
}

interface QualityProfile {
  id: number;
  name: string;
  instanceId: string;
  instanceName: string;
  instanceType: 'radarr' | 'sonarr';
  instanceColor?: string;
  upgradeAllowed: boolean;
  cutoff: number;
  items: any[];
  customFormats?: Array<{ customFormatId?: number; format?: number; name?: string; score: number }>;
  formatItems?: Array<{ format: number; name?: string; score: number }>;
}

const QUALITY_GROUPS = [
  {
    label: '2160p',
    items: [
      { id: 18, name: 'Remux-2160p' },
      { id: 19, name: 'Bluray-2160p' },
      { id: 17, name: 'WEB 2160p' },
      { id: 23, name: 'WEBRip-2160p' },
      { id: 16, name: 'HDTV-2160p' },
    ],
  },
  {
    label: '1080p',
    items: [
      { id: 30, name: 'Remux-1080p' },
      { id: 27, name: 'Bluray-1080p' },
      { id: 3, name: 'WEB 1080p' },
      { id: 25, name: 'WEBRip-1080p' },
      { id: 9, name: 'HDTV-1080p' },
    ],
  },
  {
    label: '720p',
    items: [
      { id: 6, name: 'Bluray-720p' },
      { id: 5, name: 'WEB 720p' },
      { id: 26, name: 'WEBRip-720p' },
      { id: 7, name: 'HDTV-720p' },
    ],
  },
  {
    label: 'SD',
    items: [
      { id: 2, name: 'DVD' },
      { id: 1, name: 'SDTV' },
    ],
  },
];

const ALL_QUALITY_IDS = QUALITY_GROUPS.flatMap((g) => g.items.map((i) => i.id));

const CUTOFF_OPTIONS = [
  { value: '0', label: 'Any' },
  { value: '27', label: 'Bluray-1080p' },
  { value: '3', label: 'WEB 1080p' },
  { value: '30', label: 'Remux-1080p' },
  { value: '19', label: 'Bluray-2160p' },
  { value: '18', label: 'Remux-2160p' },
  { value: '17', label: 'WEB 2160p' },
  { value: '6', label: 'Bluray-720p' },
  { value: '5', label: 'WEB 720p' },
];

function resolveCutoffLabel(profile: QualityProfile): string {
  if (!profile.cutoff) return 'Any';
  for (const item of profile.items || []) {
    if (item.id === profile.cutoff && item.name) return item.name;
    if (item.quality?.id === profile.cutoff && item.quality?.name) return item.quality.name;
    if (Array.isArray(item.items)) {
      for (const sub of item.items) {
        if (sub.quality?.id === profile.cutoff && sub.quality?.name) return sub.quality.name;
      }
    }
  }
  const found = CUTOFF_OPTIONS.find((o) => Number(o.value) === profile.cutoff);
  return found ? found.label : `#${profile.cutoff}`;
}

function extractAllowedQualityIds(items: any[] | undefined): Set<number> {
  const allowed = new Set<number>();
  if (!Array.isArray(items)) return allowed;
  for (const entry of items) {
    if (entry.allowed) {
      if (entry.quality?.id !== undefined) allowed.add(Number(entry.quality.id));
      if (Array.isArray(entry.items)) {
        for (const sub of entry.items) {
          if (sub.quality?.id !== undefined) allowed.add(Number(sub.quality.id));
        }
      }
    }
  }
  return allowed;
}

export function ProfilesTab() {
  const [instances, setInstances] = useState<ArrInstance[]>([]);
  const [profiles, setProfiles] = useState<QualityProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'All' | 'radarr' | 'sonarr'>('All');
  const [filterInstanceIds, setFilterInstanceIds] = useState<string[]>([]);

  // Expandable assigned media per profile
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [assignedMediaMap, setAssignedMediaMap] = useState<Record<string, any[]>>({});
  const [loadingMediaKey, setLoadingMediaKey] = useState<string | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<QualityProfile | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftInstanceIds, setDraftInstanceIds] = useState<string[]>([]);
  const [draftUpgradeAllowed, setDraftUpgradeAllowed] = useState(true);
  const [draftCutoff, setDraftCutoff] = useState(0);
  const [draftQualities, setDraftQualities] = useState<Set<number>>(new Set([3, 5, 6, 7, 9, 17, 27, 30]));
  const [availableFormats, setAvailableFormats] = useState<any[]>([]);
  const [formatScores, setFormatScores] = useState<Record<number, number>>({});
  const [loadingFormats, setLoadingFormats] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadProfiles = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const instRes = await fetch('/api/instances');
      const instData = instRes.ok ? await instRes.json().catch(() => ([] as any)) : ([] as any);
      const arrInstances: ArrInstance[] = (Array.isArray(instData) ? instData : []).filter(
        (i: any) => (i.type === 'radarr' || i.type === 'sonarr') && i.enabled !== false
      );
      setInstances(arrInstances);

      const nested = await Promise.all(
        arrInstances.map(async (inst) => {
          try {
            const res = await fetch(`/api/instances/profiles?instanceId=${encodeURIComponent(inst.id)}`);
            if (!res.ok) return [] as QualityProfile[];
            const list = await res.json().catch(() => ([] as any));
            const arr = Array.isArray(list) ? list : list.profiles || [];
            return arr.map((p: any) => ({
              ...p,
              instanceId: inst.id,
              instanceName: inst.name,
              instanceType: inst.type,
              instanceColor: inst.color,
            })) as QualityProfile[];
          } catch {
            return [] as QualityProfile[];
          }
        })
      );
      setProfiles(nested.flat());
    } catch {
      toast.error('Failed to load profiles');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles(false);
  }, [loadProfiles]);

  const fetchFormatsForInstance = useCallback(async (instanceId: string) => {
    if (!instanceId) {
      setAvailableFormats([]);
      return;
    }
    setLoadingFormats(true);
    try {
      const res = await fetch(`/api/customformats?instanceId=${encodeURIComponent(instanceId)}`);
      if (res.ok) {
        const data = await res.json().catch(() => ({} as any));
        setAvailableFormats(Array.isArray(data.formats) ? data.formats : []);
      } else {
        setAvailableFormats([]);
      }
    } catch {
      setAvailableFormats([]);
    } finally {
      setLoadingFormats(false);
    }
  }, []);

  const openCreateModal = () => {
    setEditingProfile(null);
    setDraftName('');
    const defaultInst = instances[0]?.id ? [instances[0].id] : [];
    setDraftInstanceIds(defaultInst);
    setDraftUpgradeAllowed(true);
    setDraftCutoff(0);
    setDraftQualities(new Set([3, 5, 6, 7, 9, 17, 27, 30]));
    setFormatScores({});
    setAvailableFormats([]);
    setModalOpen(true);
    if (defaultInst[0]) void fetchFormatsForInstance(defaultInst[0]);
  };

  const openEditModal = (profile: QualityProfile) => {
    setEditingProfile(profile);
    setDraftName(profile.name || '');
    setDraftInstanceIds([profile.instanceId]);
    setDraftUpgradeAllowed(profile.upgradeAllowed !== false);
    setDraftCutoff(Number(profile.cutoff || 0));
    const extracted = extractAllowedQualityIds(profile.items);
    setDraftQualities(extracted.size > 0 ? extracted : new Set([3, 27]));

    const scores: Record<number, number> = {};
    const formatList = profile.formatItems || profile.customFormats || [];
    for (const cf of formatList) {
      const fid = Number((cf as any).format ?? (cf as any).customFormatId);
      if (Number.isFinite(fid) && fid > 0) {
        scores[fid] = Number(cf.score || 0);
      }
    }
    setFormatScores(scores);
    setAvailableFormats([]);
    setModalOpen(true);
    void fetchFormatsForInstance(profile.instanceId);
  };

  const toggleDraftInstance = (id: string) => {
    if (editingProfile) return;
    setDraftInstanceIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (next.length > 0 && prev.length === 0) {
        void fetchFormatsForInstance(next[0]);
      } else if (next.length === 0) {
        setAvailableFormats([]);
      }
      return next;
    });
  };

  const toggleQuality = (id: number) => {
    setDraftQualities((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleQualityGroup = (ids: number[]) => {
    const allOn = ids.every((id) => draftQualities.has(id));
    setDraftQualities((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (allOn) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const handleSaveProfile = async () => {
    if (!draftName.trim()) {
      toast.error('Profile name required');
      return;
    }
    if (draftInstanceIds.length === 0) {
      toast.error('Select at least one instance');
      return;
    }
    if (draftQualities.size === 0) {
      toast.error('Enable at least one quality');
      return;
    }

    setSaving(true);
    const isEdit = Boolean(editingProfile);

    // Build items array preserving original structure if editing, otherwise standard items
    let itemsPayload: any[];
    if (isEdit && Array.isArray(editingProfile?.items) && editingProfile.items.length > 0) {
      itemsPayload = editingProfile.items.map((entry: any) => {
        if (entry.quality?.id !== undefined) {
          return { ...entry, allowed: draftQualities.has(Number(entry.quality.id)) };
        }
        if (Array.isArray(entry.items)) {
          const groupAllowed = entry.items.some(
            (sub: any) => sub.quality?.id !== undefined && draftQualities.has(Number(sub.quality.id))
          );
          return { ...entry, allowed: groupAllowed };
        }
        return entry;
      });
    } else {
      itemsPayload = ALL_QUALITY_IDS.map((id) => ({
        quality: { id },
        allowed: draftQualities.has(id),
      }));
    }

    const customFormats = Object.entries(formatScores)
      .filter(([, score]) => Number(score) !== 0)
      .map(([id, score]) => ({ customFormatId: Number(id), score: Number(score) }));

    const formatItems = availableFormats.map((f) => ({
      format: Number(f.id),
      name: f.name,
      score: Number(formatScores[f.id] || 0),
    }));

    try {
      const results = await Promise.all(
        draftInstanceIds.map((instId) =>
          fetch('/api/profiles', {
            method: isEdit ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              instanceId: instId,
              profile: {
                ...(isEdit ? editingProfile : {}),
                ...(isEdit ? { id: editingProfile?.id } : {}),
                name: draftName.trim(),
                upgradeAllowed: draftUpgradeAllowed,
                cutoff: draftCutoff,
                items: itemsPayload,
                customFormats,
                ...(formatItems.length > 0 ? { formatItems } : {}),
              },
            }),
          })
        )
      );

      if (results.some((r) => !r.ok)) {
        const firstErr = results.find((r) => !r.ok);
        const errJson = firstErr ? await firstErr.json().catch(() => ({} as any)) : ({} as any);
        toast.error(errJson.error || `Failed to ${isEdit ? 'update' : 'create'} profile`);
        return;
      }

      toast.success(isEdit ? 'Profile updated' : 'Profile created');
      setModalOpen(false);
      setEditingProfile(null);
      await loadProfiles(true);
    } catch {
      toast.error(`Error ${isEdit ? 'updating' : 'creating'} profile`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAssignedMedia = async (profile: QualityProfile) => {
    const profKey = `${profile.instanceId}-${profile.id}`;
    if (expandedKey === profKey) {
      setExpandedKey(null);
      return;
    }
    setExpandedKey(profKey);
    if (assignedMediaMap[profKey]) return;

    setLoadingMediaKey(profKey);
    try {
      const endpoint = profile.instanceType === 'radarr' ? '/api/radarr/all' : '/api/sonarr/all';
      const res = await fetch(`${endpoint}?instanceId=${encodeURIComponent(profile.instanceId)}`);
      if (!res.ok) throw new Error();
      const raw = await res.json().catch(() => ([] as any));
      const arr = Array.isArray(raw) ? raw : raw.items || [];
      const matching = arr.filter(
        (m: any) =>
          Number(m.qualityProfileId) === Number(profile.id) &&
          (!m.instanceId || String(m.instanceId) === String(profile.instanceId))
      );
      setAssignedMediaMap((prev) => ({ ...prev, [profKey]: matching }));
    } catch {
      toast.error('Failed to load assigned media');
    } finally {
      setLoadingMediaKey(null);
    }
  };

  const toggleFilterInstance = (id: string) => {
    setFilterInstanceIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const visibleInstances = useMemo(() => {
    if (filterType === 'All') return instances;
    return instances.filter((i) => i.type === filterType);
  }, [instances, filterType]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filterType !== 'All' && p.instanceType !== filterType) return false;
      if (filterInstanceIds.length > 0 && !filterInstanceIds.includes(p.instanceId)) return false;
      if (q) {
        return (
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.instanceName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [profiles, filterType, filterInstanceIds, searchQuery]);

  const cutoffOptions = useMemo(() => {
    const opts = [...CUTOFF_OPTIONS];
    if (draftCutoff && !opts.some((o) => Number(o.value) === draftCutoff)) {
      opts.push({
        value: String(draftCutoff),
        label: editingProfile ? resolveCutoffLabel(editingProfile) : `#${draftCutoff}`,
      });
    }
    return opts;
  }, [draftCutoff, editingProfile]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['All', 'radarr', 'sonarr'] as const).map((t) => (
              <TextButton
                key={t}
                size="sm"
                active={filterType === t}
                onClick={() => setFilterType(t)}
              >
                {t === 'All' ? 'All' : t === 'radarr' ? 'Radarr' : 'Sonarr'}
              </TextButton>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <IconButton
              icon={<RefreshCw />}
              title="Refresh quality profiles"
              loading={refreshing}
              onClick={() => void loadProfiles(true)}
            />
            <IconButton
              icon={<Plus />}
              title="Create quality profile"
              variant="primary"
              disabled={instances.length === 0}
              onClick={openCreateModal}
            />
          </div>
        </div>

        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search profiles"
          title="Search quality profiles"
        />

        {visibleInstances.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {visibleInstances.map((inst) => {
              const active = filterInstanceIds.includes(inst.id);
              const hex = twColorToHex(inst.color);
              return (
                <button
                  key={inst.id}
                  type="button"
                  onClick={() => toggleFilterInstance(inst.id)}
                  title={`Filter by ${inst.name}`}
                  style={
                    active
                      ? { backgroundColor: `${hex}22`, borderColor: `${hex}60` }
                      : { borderColor: `${hex}24` }
                  }
                  className={`inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'bg-[#0d1016] text-[#cbd4e1] hover:border-white/[0.2]'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />
                  <span>{inst.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Grid */}
      {loading ? (
        <Card className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </Card>
      ) : filteredProfiles.length === 0 ? (
        <EmptyState
          icon={<Sliders />}
          title="No Profiles"
          action={
            instances.length > 0 ? (
              <IconButton
                icon={<Plus />}
                title="Create quality profile"
                variant="primary"
                onClick={openCreateModal}
              />
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProfiles.map((profile) => {
            const profKey = `${profile.instanceId}-${profile.id}`;
            const isExpanded = expandedKey === profKey;
            const assigned = assignedMediaMap[profKey] || [];
            const hex = twColorToHex(profile.instanceColor);
            const cutoffLabel = resolveCutoffLabel(profile);

            return (
              <Card
                key={profKey}
                className="flex flex-col justify-between gap-4"
                style={{
                  borderColor: `${hex}28`,
                  borderLeftWidth: 3.5,
                  borderLeftColor: hex,
                  backgroundImage: `linear-gradient(90deg, ${hex}12 0%, transparent 45%)`,
                }}
              >
                <div className="space-y-3">
                  {/* Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-2">
                      <h3 className="text-lg font-semibold text-[#f4f6f9] truncate" title={profile.name}>
                        {profile.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-semibold text-white"
                          style={{
                            backgroundColor: `${hex}28`,
                            border: `1px solid ${hex}70`,
                          }}
                        >
                          {profile.instanceType === 'radarr' ? (
                            <Film className="w-4 h-4" />
                          ) : (
                            <Tv className="w-4 h-4" />
                          )}
                          <span>{profile.instanceName}</span>
                        </span>
                        <Badge tone={profile.upgradeAllowed ? 'ok' : 'neutral'}>
                          {profile.upgradeAllowed ? 'Upgrades' : 'Fixed'}
                        </Badge>
                      </div>
                    </div>

                    <IconButton
                      icon={<Pencil />}
                      title={`Edit ${profile.name}`}
                      size="sm"
                      onClick={() => openEditModal(profile)}
                    />
                  </div>

                  {/* Cutoff */}
                  <div className="flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] text-sm">
                    <span className="text-[#aeb8c9]">Cutoff</span>
                    <span className="font-semibold text-[#f4f6f9]">{cutoffLabel}</span>
                  </div>
                </div>

                {/* Expandable Assigned Media */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-2.5 pl-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#cbd4e1]">Assigned</span>
                      {assignedMediaMap[profKey] && (
                        <Badge tone="neutral">{assigned.length}</Badge>
                      )}
                    </div>
                    <IconButton
                      icon={isExpanded ? <ChevronUp /> : <ChevronDown />}
                      title={isExpanded ? 'Hide assigned media' : 'Show assigned media'}
                      size="sm"
                      variant="ghost"
                      loading={loadingMediaKey === profKey}
                      onClick={() => void handleToggleAssignedMedia(profile)}
                    />
                  </div>

                  {isExpanded && (
                    <div className="p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07] max-h-56 overflow-y-auto space-y-1.5">
                      {loadingMediaKey === profKey ? (
                        <div className="flex justify-center py-4">
                          <Loader2 className="w-5 h-5 animate-spin text-[#14b8a6]" />
                        </div>
                      ) : assigned.length === 0 ? (
                        <div className="text-sm text-[#7f8ba0] text-center py-3">None</div>
                      ) : (
                        assigned.map((m: any) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 py-1.5 border-b border-white/[0.07]/60 last:border-0 text-sm"
                          >
                            <span className="text-[#f4f6f9] truncate">{m.title}</span>
                            {m.year && (
                              <span className="text-[#7f8ba0] font-mono shrink-0">{m.year}</span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Profile Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingProfile(null);
        }}
        title={editingProfile ? 'Edit' : 'Create'}
        size="lg"
        footer={
          <>
            <IconButton
              icon={<X />}
              title="Cancel"
              onClick={() => {
                setModalOpen(false);
                setEditingProfile(null);
              }}
              disabled={saving}
            />
            <IconButton
              icon={<Check />}
              title={editingProfile ? 'Save quality profile' : 'Create quality profile'}
              variant="primary"
              loading={saving}
              onClick={() => void handleSaveProfile()}
            />
          </>
        }
      >
        <div className="space-y-5">
          <TextField
            label="Name"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Profile"
          />

          {/* Instances */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#aeb8c9]">Instances</span>
              {!editingProfile && instances.length > 1 && (
                <TextButton
                  size="sm"
                  onClick={() => {
                    const next =
                      draftInstanceIds.length === instances.length ? [] : instances.map((i) => i.id);
                    setDraftInstanceIds(next);
                    if (next[0]) void fetchFormatsForInstance(next[0]);
                  }}
                >
                  {draftInstanceIds.length === instances.length ? 'Clear' : 'All'}
                </TextButton>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {instances.map((inst) => {
                const selected = draftInstanceIds.includes(inst.id);
                const disabled = Boolean(editingProfile) && !selected;
                const hex = twColorToHex(inst.color);
                return (
                  <button
                    key={inst.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleDraftInstance(inst.id)}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                      selected
                        ? 'bg-[#14b8a6]/15 border-[#14b8a6]/55 text-[#f4f6f9]'
                        : 'bg-[#0d1016] border-white/[0.07] text-[#aeb8c9] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />
                      <span className="text-base font-semibold truncate">{inst.name}</span>
                    </div>
                    <Badge tone="neutral">{inst.type === 'radarr' ? 'Radarr' : 'Sonarr'}</Badge>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upgrade + Cutoff */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <Select
              label="Cutoff"
              value={String(draftCutoff)}
              onChange={(v) => setDraftCutoff(Number(v))}
              options={cutoffOptions}
            />
            <div className="flex items-center justify-between h-11 px-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <span className="text-base font-medium text-[#f4f6f9]">Upgrades</span>
              <Switch
                checked={draftUpgradeAllowed}
                onChange={setDraftUpgradeAllowed}
                title="Allow quality upgrades"
              />
            </div>
          </div>

          {/* Qualities */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#aeb8c9]">Qualities</span>
              <TextButton
                size="sm"
                onClick={() =>
                  setDraftQualities(
                    draftQualities.size === ALL_QUALITY_IDS.length
                      ? new Set()
                      : new Set(ALL_QUALITY_IDS)
                  )
                }
              >
                {draftQualities.size === ALL_QUALITY_IDS.length ? 'Clear' : 'All'}
              </TextButton>
            </div>
            <div className="space-y-2.5">
              {QUALITY_GROUPS.map((group) => {
                const ids = group.items.map((i) => i.id);
                const enabledCount = ids.filter((id) => draftQualities.has(id)).length;
                return (
                  <div
                    key={group.label}
                    className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <TextButton
                        size="sm"
                        active={enabledCount === ids.length}
                        onClick={() => toggleQualityGroup(ids)}
                      >
                        {`${group.label} (${enabledCount}/${ids.length})`}
                      </TextButton>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.items.map((q) => (
                        <TextButton
                          key={q.id}
                          size="sm"
                          active={draftQualities.has(q.id)}
                          onClick={() => toggleQuality(q.id)}
                        >
                          {q.name}
                        </TextButton>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Custom Formats */}
          {(loadingFormats || availableFormats.length > 0) && (
            <div className="space-y-2.5">
              <span className="text-sm font-medium text-[#aeb8c9]">Formats</span>
              {loadingFormats ? (
                <div className="flex justify-center py-6">
                  <Loader2 className="w-6 h-6 animate-spin text-[#14b8a6]" />
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {availableFormats.map((f: any) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                    >
                      <span className="text-base font-medium text-[#f4f6f9] truncate">{f.name}</span>
                      <NumberField
                        value={Number(formatScores[f.id] || 0)}
                        onCommit={(val) => setFormatScores((prev) => ({ ...prev, [f.id]: val }))}
                        title={`Score for ${f.name}`}
                        className="w-28 shrink-0"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

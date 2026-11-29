'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Sliders, Check, X, Trash2, Zap, Globe, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  Modal,
  Switch,
  Select,
  NumberField,
  SearchBar,
  EmptyState,
} from '@/ui/primitives';
import { twColorToHex } from '@/lib/instanceColor';

interface IndexerRule {
  id?: string | number;
  max_snatches?: number | null;
  max_size_bytes?: number | null;
  current_snatches?: number;
  current_size_bytes?: number;
  interval?: 'daily' | 'weekly' | 'monthly';
  auto_manage?: boolean;
}

interface IndexerItem {
  id: number;
  name: string;
  enable: boolean;
  prowlarr_name: string;
  prowlarr_instance_id: string;
  prowlarr_color?: string;
  rule: IndexerRule | null;
  stats?: {
    numberOfQueries?: number;
    numberOfGrabs?: number;
    averageResponseTime?: number;
  } | null;
}

export function IndexersTab() {
  const [indexers, setIndexers] = useState<IndexerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [instanceFilter, setInstanceFilter] = useState('ALL');
  const [testingKey, setTestingKey] = useState<string | null>(null);

  // Quota modal
  const [modalMode, setModalMode] = useState<'single' | 'global' | null>(null);
  const [selectedIndexer, setSelectedIndexer] = useState<IndexerItem | null>(null);
  const [maxSnatches, setMaxSnatches] = useState<number>(0);
  const [maxSizeGb, setMaxSizeGb] = useState<number>(0);
  const [interval, setIntervalVal] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [autoManage, setAutoManage] = useState<boolean>(true);
  const [savingRule, setSavingRule] = useState(false);

  const loadIndexers = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/prowlarr/indexers');
      if (r.ok) {
        const d = await r.json();
        setIndexers(Array.isArray(d) ? d : d.indexers || []);
      }
    } catch {
      toast.error('Failed to load indexers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIndexers();
  }, [loadIndexers]);

  const prowlarrInstances = useMemo(() => {
    const map = new Map<string, string>();
    indexers.forEach((i) => map.set(i.prowlarr_instance_id, i.prowlarr_name));
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [indexers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return indexers.filter((i) => {
      if (instanceFilter !== 'ALL' && i.prowlarr_instance_id !== instanceFilter) return false;
      if (q && !i.name.toLowerCase().includes(q) && !i.prowlarr_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [indexers, search, instanceFilter]);

  const handleToggleEnable = async (idx: IndexerItem, next: boolean) => {
    setIndexers((prev) =>
      prev.map((x) =>
        x.id === idx.id && x.prowlarr_instance_id === idx.prowlarr_instance_id ? { ...x, enable: next } : x
      )
    );
    try {
      const res = await fetch(`/api/prowlarr/indexers/${idx.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceId: idx.prowlarr_instance_id, enable: next }),
      });
      if (!res.ok) throw new Error();
      toast.success(next ? `${idx.name} enabled` : `${idx.name} disabled`);
    } catch {
      setIndexers((prev) =>
        prev.map((x) =>
          x.id === idx.id && x.prowlarr_instance_id === idx.prowlarr_instance_id ? { ...x, enable: !next } : x
        )
      );
      toast.error('Toggle failed');
    }
  };

  const handleTest = async (idx: IndexerItem) => {
    const key = `${idx.prowlarr_instance_id}-${idx.id}`;
    setTestingKey(key);
    try {
      const res = await fetch('/api/prowlarr/indexers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ indexerId: idx.id, prowlarrInstanceId: idx.prowlarr_instance_id }),
      });
      const d = await res.json();
      if (res.ok && d.success !== false) toast.success(`${idx.name}: OK`);
      else toast.error(d.message || d.error || `${idx.name}: failed`);
    } catch {
      toast.error('Test failed');
    } finally {
      setTestingKey(null);
    }
  };

  const openModal = (mode: 'single' | 'global', idx?: IndexerItem) => {
    setModalMode(mode);
    setSelectedIndexer(idx || null);
    setMaxSnatches(idx?.rule?.max_snatches ? Number(idx.rule.max_snatches) : 0);
    setMaxSizeGb(idx?.rule?.max_size_bytes ? Number((idx.rule.max_size_bytes / 1024 ** 3).toFixed(2)) : 0);
    setIntervalVal(idx?.rule?.interval || 'daily');
    setAutoManage(idx?.rule?.auto_manage !== false);
  };

  const handleSaveRule = async () => {
    setSavingRule(true);
    try {
      const targets = modalMode === 'global' ? indexers : selectedIndexer ? [selectedIndexer] : [];
      const snatchesVal = maxSnatches > 0 ? Math.floor(maxSnatches) : null;
      const bytesVal = maxSizeGb > 0 ? Math.round(maxSizeGb * 1024 ** 3) : null;

      for (const idx of targets) {
        const res = await fetch('/api/prowlarr/rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: idx.rule?.id,
            indexer_id: idx.id,
            prowlarr_instance_id: idx.prowlarr_instance_id,
            name: idx.name,
            max_snatches: snatchesVal,
            max_size_bytes: bytesVal,
            interval,
            auto_manage: autoManage,
          }),
        });
        if (!res.ok) throw new Error(`Failed for ${idx.name}`);
      }
      toast.success('Quota rules saved');
      setModalMode(null);
      await loadIndexers();
    } catch (e: any) {
      toast.error(e?.message || 'Save failed');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async () => {
    if (!selectedIndexer?.rule?.id) return;
    setSavingRule(true);
    try {
      const res = await fetch(`/api/prowlarr/rules?id=${encodeURIComponent(String(selectedIndexer.rule.id))}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error();
      toast.success('Rule removed');
      setModalMode(null);
      await loadIndexers();
    } catch {
      toast.error('Remove failed');
    } finally {
      setSavingRule(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchBar value={search} onChange={setSearch} placeholder="Filter indexers" className="flex-1 min-w-[200px]" />
        {prowlarrInstances.length > 1 && (
          <Select
            value={instanceFilter}
            onChange={setInstanceFilter}
            options={[{ value: 'ALL', label: 'All' }, ...prowlarrInstances.map((p) => ({ value: p.id, label: p.name }))]}
            className="w-40"
          />
        )}
        <IconButton icon={<Sliders />} title="Apply quota limits to all indexers" onClick={() => openModal('global')} />
        <IconButton icon={<RefreshCw />} title="Refresh indexers" loading={loading} onClick={() => void loadIndexers()} />
      </div>

      {loading && indexers.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Globe />} title="Indexers" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((idx) => {
            const key = `${idx.prowlarr_instance_id}-${idx.id}`;
            const grabs = idx.stats?.numberOfGrabs ?? idx.rule?.current_snatches ?? 0;
            const dlGb = ((idx.rule?.current_size_bytes || 0) / 1024 ** 3).toFixed(2);
            const maxGb = idx.rule?.max_size_bytes ? (idx.rule.max_size_bytes / 1024 ** 3).toFixed(1) : null;
            const limitHit =
              Boolean(idx.rule?.max_snatches && grabs >= idx.rule.max_snatches) ||
              Boolean(idx.rule?.max_size_bytes && (idx.rule.current_size_bytes || 0) >= idx.rule.max_size_bytes);

            const hex = twColorToHex(idx.prowlarr_color);

            return (
              <Card
                key={key}
                className={`space-y-4 ${limitHit ? 'border-[#f59e0b]/60' : ''}`}
                style={
                  limitHit
                    ? { borderLeftWidth: 3.5, borderLeftColor: hex }
                    : {
                        borderColor: `${hex}28`,
                        borderLeftWidth: 3.5,
                        borderLeftColor: hex,
                        backgroundImage: `linear-gradient(90deg, ${hex}12 0%, transparent 45%)`,
                      }
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="text-lg font-semibold text-white truncate">{idx.name}</div>
                    <span
                      className="inline-block px-2.5 py-0.5 rounded-md text-sm font-semibold text-white"
                      style={{ backgroundColor: `${twColorToHex(idx.prowlarr_color)}33`, border: `1px solid ${twColorToHex(idx.prowlarr_color)}80` }}
                    >
                      {idx.prowlarr_name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <IconButton
                      icon={<Zap />}
                      title={`Test ${idx.name}`}
                      size="sm"
                      loading={testingKey === key}
                      onClick={() => void handleTest(idx)}
                    />
                    <Switch checked={idx.enable} onChange={(v) => void handleToggleEnable(idx, v)} title={`Enable ${idx.name}`} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-sm">
                  <div className="p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-[#7f8ba0]">Grabs</div>
                    <div className="text-base font-semibold tabular-nums text-white">
                      {grabs}{idx.rule?.max_snatches ? ` / ${idx.rule.max_snatches}` : ''}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-[#7f8ba0]">Data</div>
                    <div className="text-base font-semibold tabular-nums text-white">
                      {dlGb} GB{maxGb ? ` / ${maxGb}` : ''}
                    </div>
                  </div>
                  {(idx.stats?.numberOfQueries || 0) > 0 && (
                    <>
                      <div className="p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                        <div className="text-[#7f8ba0]">Queries</div>
                        <div className="text-base font-semibold tabular-nums text-white">{idx.stats?.numberOfQueries}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                        <div className="text-[#7f8ba0]">Latency</div>
                        <div className="text-base font-semibold tabular-nums text-white">{idx.stats?.averageResponseTime ?? 0} ms</div>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {idx.rule?.interval && <Badge tone="neutral">{idx.rule.interval}</Badge>}
                    {idx.rule?.auto_manage && !idx.enable && <Badge tone="warn">Auto-Paused</Badge>}
                  </div>
                  <IconButton icon={<Sliders />} title="Edit quota limits" size="sm" onClick={() => openModal('single', idx)} />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalMode !== null}
        onClose={() => setModalMode(null)}
        title={modalMode === 'global' ? 'Quotas' : selectedIndexer?.name || 'Quota'}
        size="sm"
        zIndexClass="z-[350]"
        footer={
          <>
            {modalMode === 'single' && selectedIndexer?.rule?.id && (
              <IconButton icon={<Trash2 />} title="Remove rule" variant="danger" loading={savingRule} onClick={() => void handleDeleteRule()} className="mr-auto" />
            )}
            <IconButton icon={<X />} title="Cancel" onClick={() => setModalMode(null)} disabled={savingRule} />
            <IconButton icon={<Check />} title="Save quota limits" variant="primary" loading={savingRule} onClick={() => void handleSaveRule()} />
          </>
        }
      >
        <div className="space-y-4">
          <NumberField label="Snatches (0 = ∞)" value={maxSnatches} min={0} max={100000} onCommit={setMaxSnatches} />
          <NumberField label="Size GB (0 = ∞)" value={maxSizeGb} min={0} max={100000} step={1} onCommit={setMaxSizeGb} suffix="GB" />
          <Select
            label="Interval"
            value={interval}
            onChange={(v) => setIntervalVal(v as any)}
            options={[
              { value: 'daily', label: 'Daily' },
              { value: 'weekly', label: 'Weekly' },
              { value: 'monthly', label: 'Monthly' },
            ]}
          />
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <span className="text-base text-white">Auto-Pause</span>
            <Switch checked={autoManage} onChange={setAutoManage} title="Automatically pause indexer when limit is reached" />
          </div>
        </div>
      </Modal>
    </div>
  );
}

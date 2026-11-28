'use client';

import React, { useEffect, useState } from 'react';
import { Smartphone, Folder, Battery, Zap, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Switch } from '@/ui/primitives';

export interface DeviceInfo {
  id: string;
  name: string;
  type: 'adb' | 'local_folder';
  role?: 'sync_target' | 'upload_bridge';
  target: string;
  schedulearrFolder?: string;
  enabled?: boolean;
  online?: boolean;
  batteryLevel?: number;
  isCharging?: boolean;
  storageFree?: string;
}

export interface SyncMediaDescriptor {
  id: string;
  title: string;
  category?: string;
  path?: string;
  streamUrl?: string;
  sizeBytes?: number;
  provenance?: string;
}

export function ConnectedDevicesToggle({
  media,
  onSyncChange,
}: {
  media: SyncMediaDescriptor;
  onSyncChange?: (deviceId: string, enabled: boolean) => void;
}) {
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [syncMap, setSyncMap] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    Promise.all([
      fetch('/api/devices', { signal: controller.signal }).then((r) => (r.ok ? r.json() : { devices: [] })),
      fetch(`/api/devices/sync?mediaId=${encodeURIComponent(media.id)}`, { signal: controller.signal }).then((r) =>
        r.ok ? r.json() : { items: [] }
      ),
    ])
      .then(([dRes, sRes]) => {
        const list: DeviceInfo[] = (dRes.devices || []).filter(
          (d: DeviceInfo) => d.enabled !== false && d.role !== 'upload_bridge'
        );
        setDevices(list);
        const nextMap: Record<string, boolean> = {};
        const validIds = new Set(list.map((d) => d.id));
        const items = sRes.items || sRes.syncedDevices || [];
        if (Array.isArray(items)) {
          for (const entry of items) {
            const devId = typeof entry === 'string' ? entry : entry.deviceId;
            if (devId && validIds.has(devId)) {
              const status = typeof entry === 'object' ? entry.status : 'queued';
              if (status !== 'failed' && status !== 'canceled') {
                nextMap[devId] = true;
              }
            }
          }
        }
        if (sRes.syncMap && typeof sRes.syncMap === 'object') {
          for (const [k, v] of Object.entries(sRes.syncMap)) {
            if (validIds.has(k) && v) nextMap[k] = true;
          }
        }
        setSyncMap(nextMap);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [media.id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-4 rounded-xl bg-[#0d1016] border border-white/[0.07]">
        <Loader2 className="w-5 h-5 animate-spin text-[#14b8a6]" />
      </div>
    );
  }

  if (devices.length === 0) return null;

  const activeCount = devices.filter((d) => syncMap[d.id]).length;

  const handleToggle = async (device: DeviceInfo, nextVal: boolean) => {
    setBusyId(device.id);
    setSyncMap((prev) => ({ ...prev, [device.id]: nextVal }));
    try {
      const res = await fetch('/api/devices/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: device.id, media, enable: nextVal }),
      });
      if (!res.ok) throw new Error('Sync toggle failed');
      onSyncChange?.(device.id, nextVal);
      toast.success(nextVal ? `${device.name}: queued` : `${device.name}: removed`);
    } catch {
      setSyncMap((prev) => ({ ...prev, [device.id]: !nextVal }));
      toast.error(`Failed to update ${device.name}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[#aeb8c9]">Devices</span>
        <span className="text-sm font-semibold tabular-nums text-[#14b8a6]">
          {activeCount} / {devices.length}
        </span>
      </div>
      <div className="space-y-2">
        {devices.map((dev) => (
          <div
            key={dev.id}
            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#1b212b] flex items-center justify-center text-[#aeb8c9] shrink-0">
                {dev.type === 'adb' ? <Smartphone className="w-5 h-5" /> : <Folder className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-[#f4f6f9] truncate">{dev.name}</span>
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${dev.online ? 'bg-[#22c55e]' : 'bg-[#7f8ba0]'}`}
                    title={dev.online ? 'Online' : 'Offline'}
                  />
                </div>
                <div className="flex items-center gap-3 text-sm text-[#7f8ba0] truncate">
                  <span className="truncate">{dev.schedulearrFolder || '/sdcard/Schedulearr'}</span>
                  {dev.storageFree && <span className="shrink-0 tabular-nums">{dev.storageFree}</span>}
                  {dev.batteryLevel !== undefined && (
                    <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                      {dev.isCharging ? <Zap className="w-3.5 h-3.5 text-[#f59e0b]" /> : <Battery className="w-3.5 h-3.5" />}
                      {dev.batteryLevel}%
                    </span>
                  )}
                </div>
              </div>
            </div>
            <Switch
              checked={Boolean(syncMap[dev.id])}
              onChange={(val) => void handleToggle(dev, val)}
              disabled={busyId === dev.id}
              title={`Sync to ${dev.name}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

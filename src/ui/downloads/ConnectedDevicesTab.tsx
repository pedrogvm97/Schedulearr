'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Smartphone,
  Folder,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  HardDrive,
  Battery,
  Zap,
  Check,
  X,
  Disc,
  BookOpen,
  Film,
  Send,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  Switch,
  Select,
  TextField,
  Card,
  Badge,
  ProgressBar,
  EmptyState,
} from '@/ui/primitives';
import { formatBytes, formatSpeed } from '@/ui/utils/format';

export interface ConnectedDevice {
  id: string;
  name: string;
  type: 'adb' | 'local_folder';
  role?: 'upload_bridge' | 'sync_target';
  target: string;
  schedulearrFolder: string;
  enabled: boolean;
  isOnline?: boolean;
  batteryLevel?: number;
  isCharging?: boolean;
  storageFree?: string;
  storageTotal?: string;
  lastSyncAt?: string;
  createdAt?: string;
}

export interface DeviceSyncItem {
  id: string;
  deviceId: string;
  deviceName: string;
  mediaId: string;
  mediaTitle: string;
  mediaType: 'music' | 'album' | 'audiobook' | 'movie' | 'show' | 'photo';
  sourcePath: string;
  targetPath?: string;
  sizeBytes: number;
  status: 'queued' | 'syncing' | 'completed' | 'failed';
  progress: number;
  speedBps: number;
  error?: string;
  addedAt?: string;
  completedAt?: string;
}

const ADB_FOLDER_PRESETS = [
  '/sdcard/Schedulearr',
  '/sdcard/Music/Schedulearr',
  '/sdcard/Audiobooks/Schedulearr',
  '/sdcard/Movies/Schedulearr',
  '/sdcard/DCIM/SchedulearrSync',
];

const LOCAL_FOLDER_PRESETS = [
  '/mnt/user/downloads/device',
  '/mnt/user/media/sync',
  '/data/sync',
];

export function ConnectedDevicesTab() {
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [queue, setQueue] = useState<DeviceSyncItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [editingDevice, setEditingDevice] = useState<Partial<ConnectedDevice> | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConnectedDevice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async (shouldTest = false) => {
    if (shouldTest) setRefreshing(true);
    try {
      const res = await fetch(`/api/devices${shouldTest ? '?test=true' : ''}`);
      if (res.ok) {
        const data = await res.json().catch(() => ({} as any));
        setDevices(Array.isArray(data.devices) ? data.devices : []);
        setQueue(Array.isArray(data.queue) ? data.queue : []);
      }
    } catch {
      // Ignore silent polling errors
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(true);
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void loadData(false);
      }
    }, 5000);
    return () => clearInterval(id);
  }, [loadData]);

  const openAddModal = () => {
    setEditingDevice({
      name: '',
      role: 'sync_target',
      type: 'adb',
      target: '',
      schedulearrFolder: '/sdcard/Schedulearr',
      enabled: true,
    });
  };

  const handleSaveDevice = async () => {
    if (!editingDevice) return;
    const name = String(editingDevice.name || '').trim();
    const target = String(editingDevice.target || '').trim();
    if (!name || !target) {
      toast.error('Name and target are required');
      return;
    }

    const deviceType = editingDevice.type || 'adb';
    const defaultFolder = deviceType === 'adb' ? '/sdcard/Schedulearr' : target;

    setSaving(true);
    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device: {
            ...editingDevice,
            name,
            target,
            type: deviceType,
            role: editingDevice.role || 'sync_target',
            schedulearrFolder: String(editingDevice.schedulearrFolder || '').trim() || defaultFolder,
            enabled: editingDevice.enabled !== false,
          },
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        toast.error(data.error || 'Failed to save device');
        return;
      }
      toast.success(`Saved ${name}`);
      setEditingDevice(null);
      await loadData(true);
    } catch {
      toast.error('Failed to save device');
    } finally {
      setSaving(false);
    }
  };

  const handleTestDevice = async (device: ConnectedDevice) => {
    setTestingId(device.id);
    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test', device }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (res.ok && data.ok) {
        toast.success(data.message || `Connected to ${device.name}`);
        await loadData(false);
      } else {
        toast.error(data.message || data.error || `Could not reach ${device.name}`);
        await loadData(false);
      }
    } catch {
      toast.error('Connection test failed');
    } finally {
      setTestingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/devices?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error();
      toast.success(`Removed ${deleteTarget.name}`);
      setDeleteTarget(null);
      await loadData(false);
    } catch {
      toast.error('Failed to remove device');
    } finally {
      setDeleting(false);
    }
  };

  const handleCancelSync = async (itemId: string) => {
    try {
      const res = await fetch(`/api/devices/sync?id=${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error();
      toast.success('Sync job removed');
      await loadData(false);
    } catch {
      toast.error('Failed to remove sync job');
    }
  };

  const getMediaIcon = (type: string) => {
    if (type === 'music' || type === 'album') return <Disc className="w-5 h-5 text-[#f59e0b]" />;
    if (type === 'audiobook') return <BookOpen className="w-5 h-5 text-[#14b8a6]" />;
    if (type === 'movie' || type === 'show') return <Film className="w-5 h-5 text-[#38bdf8]" />;
    return <Folder className="w-5 h-5 text-[#aeb8c9]" />;
  };

  const folderPresets = editingDevice?.type === 'local_folder' ? LOCAL_FOLDER_PRESETS : ADB_FOLDER_PRESETS;

  return (
    <div className="space-y-5">
      {/* Action Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold text-[#f4f6f9]">Devices</h2>
          <Badge tone="neutral">{devices.length}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <IconButton
            icon={<RefreshCw />}
            title="Test and refresh all connected devices"
            loading={refreshing}
            onClick={() => void loadData(true)}
          />
          <IconButton
            icon={<Plus />}
            title="Add connected device or local folder"
            variant="primary"
            onClick={openAddModal}
          />
        </div>
      </div>

      {/* Devices Grid */}
      {loading ? (
        <Card className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </Card>
      ) : devices.length === 0 ? (
        <EmptyState
          icon={<Smartphone />}
          title="No Devices"
          action={
            <IconButton
              icon={<Plus />}
              title="Add device"
              variant="primary"
              onClick={openAddModal}
            />
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {devices.map((device) => {
            const isTesting = testingId === device.id;
            return (
              <Card key={device.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-[#1b212b] border border-white/[0.1] flex items-center justify-center text-[#14b8a6] shrink-0">
                        {device.type === 'adb' ? (
                          <Smartphone className="w-6 h-6" />
                        ) : (
                          <Folder className="w-6 h-6" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-lg font-semibold text-[#f4f6f9] truncate">
                            {device.name}
                          </span>
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              device.isOnline ? 'bg-[#22c55e]' : 'bg-[#7f8ba0]'
                            }`}
                            title={device.isOnline ? 'Online' : 'Offline'}
                          />
                        </div>
                        <div className="text-sm font-mono text-[#7f8ba0] truncate" title={device.target}>
                          {device.target}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        icon={<RefreshCw />}
                        title="Test connection and verify folder"
                        size="sm"
                        loading={isTesting}
                        onClick={() => void handleTestDevice(device)}
                      />
                      <IconButton
                        icon={<Pencil />}
                        title="Edit device settings"
                        size="sm"
                        onClick={() => setEditingDevice({ ...device })}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title="Remove device"
                        size="sm"
                        variant="danger"
                        onClick={() => setDeleteTarget(device)}
                      />
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={device.role === 'upload_bridge' ? 'info' : 'accent'}>
                      {device.role === 'upload_bridge' ? 'Bridge' : 'Sync'}
                    </Badge>
                    <Badge tone="neutral">{device.type === 'adb' ? 'ADB' : 'Folder'}</Badge>
                    {device.enabled === false && <Badge tone="warn">Disabled</Badge>}
                  </div>

                  {/* Folder */}
                  <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm font-mono text-[#f4f6f9] truncate" title={device.schedulearrFolder}>
                      {device.schedulearrFolder}
                    </div>
                  </div>

                  {/* Telemetry */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center gap-2.5">
                      <HardDrive className="w-5 h-5 text-[#38bdf8] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm text-[#7f8ba0]">Storage</div>
                        <div className="text-sm font-semibold font-mono text-[#f4f6f9] truncate">
                          {device.storageFree
                            ? device.storageTotal
                              ? `${device.storageFree} / ${device.storageTotal}`
                              : device.storageFree
                            : 'â€”'}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center gap-2.5">
                      <Battery className="w-5 h-5 text-[#22c55e] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm text-[#7f8ba0]">Battery</div>
                        <div className="text-sm font-semibold font-mono text-[#f4f6f9] flex items-center gap-1">
                          {device.batteryLevel !== undefined ? (
                            <>
                              <span>{device.batteryLevel}%</span>
                              {device.isCharging && <Zap className="w-4 h-4 text-[#f59e0b]" />}
                            </>
                          ) : (
                            'â€”'
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Status */}
                <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-sm">
                  <span className="text-[#7f8ba0]">{device.type === 'adb' ? 'ADB' : 'Mount'}</span>
                  <Badge tone={device.isOnline ? 'ok' : 'neutral'}>
                    {device.isOnline ? 'Online' : 'Offline'}
                  </Badge>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Device Sync Activity Queue */}
      {queue.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <Send className="w-5 h-5 text-[#14b8a6]" />
            <h3 className="text-lg font-semibold text-[#f4f6f9]">Queue</h3>
            <Badge tone="accent">{queue.length}</Badge>
          </div>

          <div className="space-y-2.5">
            {queue.map((item) => {
              const tone =
                item.status === 'completed'
                  ? 'ok'
                  : item.status === 'failed'
                  ? 'danger'
                  : item.status === 'syncing'
                  ? 'accent'
                  : 'neutral';
              return (
                <Card key={item.id} padding="sm" className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-11 h-11 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-center shrink-0">
                        {getMediaIcon(item.mediaType)}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-semibold text-[#f4f6f9] truncate">
                            {item.mediaTitle}
                          </span>
                          <Badge tone={tone}>{item.status}</Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[#aeb8c9]">
                          <span className="text-[#14b8a6] font-medium">{item.deviceName}</span>
                          {item.sizeBytes > 0 && (
                            <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span>
                          )}
                          {item.speedBps > 0 && (
                            <span className="tabular-nums text-[#7f8ba0]">
                              {formatSpeed(item.speedBps)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                      <span className="text-sm font-semibold tabular-nums text-[#f4f6f9]">
                        {Math.round(item.progress || 0)}%
                      </span>
                      <IconButton
                        icon={<X />}
                        title="Cancel or dismiss sync job"
                        size="sm"
                        variant="danger"
                        onClick={() => void handleCancelSync(item.id)}
                      />
                    </div>
                  </div>

                  <ProgressBar
                    percent={item.progress || 0}
                    tone={item.status === 'failed' ? 'danger' : item.status === 'completed' ? 'ok' : 'accent'}
                    height="sm"
                  />

                  {item.error && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/30 text-sm text-[#fca5a5]">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span className="break-words">{item.error}</span>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Device Modal */}
      <Modal
        open={Boolean(editingDevice)}
        onClose={() => setEditingDevice(null)}
        title={editingDevice?.id ? 'Device' : 'Add'}
        size="md"
        footer={
          <>
            <IconButton
              icon={<X />}
              title="Cancel"
              onClick={() => setEditingDevice(null)}
              disabled={saving}
            />
            <IconButton
              icon={<Check />}
              title="Save device and verify folder"
              variant="primary"
              loading={saving}
              onClick={() => void handleSaveDevice()}
            />
          </>
        }
      >
        {editingDevice && (
          <div className="space-y-4">
            <TextField
              label="Name"
              value={editingDevice.name || ''}
              onChange={(e) => setEditingDevice({ ...editingDevice, name: e.target.value })}
              placeholder="Tablet"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Role"
                value={editingDevice.role || 'sync_target'}
                onChange={(val) => {
                  const nextRole = val as 'sync_target' | 'upload_bridge';
                  const curFolder = editingDevice.schedulearrFolder || '';
                  const nextFolder =
                    nextRole === 'upload_bridge'
                      ? '/sdcard/DCIM/SchedulearrSync'
                      : curFolder.includes('DCIM')
                      ? '/sdcard/Schedulearr'
                      : curFolder || '/sdcard/Schedulearr';
                  setEditingDevice({ ...editingDevice, role: nextRole, schedulearrFolder: nextFolder });
                }}
                options={[
                  { value: 'sync_target', label: 'Sync' },
                  { value: 'upload_bridge', label: 'Bridge' },
                ]}
              />

              <Select
                label="Type"
                value={editingDevice.type || 'adb'}
                onChange={(val) => {
                  const nextType = val as 'adb' | 'local_folder';
                  const nextFolder =
                    nextType === 'local_folder'
                      ? LOCAL_FOLDER_PRESETS[0]
                      : editingDevice.role === 'upload_bridge'
                      ? '/sdcard/DCIM/SchedulearrSync'
                      : '/sdcard/Schedulearr';
                  setEditingDevice({
                    ...editingDevice,
                    type: nextType,
                    schedulearrFolder: nextFolder,
                  });
                }}
                options={[
                  { value: 'adb', label: 'ADB' },
                  { value: 'local_folder', label: 'Folder' },
                ]}
              />
            </div>

            <TextField
              label={editingDevice.type === 'local_folder' ? 'Path' : 'Target'}
              value={editingDevice.target || ''}
              onChange={(e) => setEditingDevice({ ...editingDevice, target: e.target.value })}
              placeholder={editingDevice.type === 'local_folder' ? '/mnt/user/downloads/device' : 'host:5555'}
            />

            <div className="space-y-2">
              <TextField
                label="Folder"
                value={editingDevice.schedulearrFolder || ''}
                onChange={(e) => setEditingDevice({ ...editingDevice, schedulearrFolder: e.target.value })}
                placeholder={editingDevice.type === 'local_folder' ? '/mnt/user/downloads/device' : '/sdcard/Schedulearr'}
              />
              <div className="flex flex-wrap gap-1.5">
                {folderPresets.map((preset) => (
                  <TextButton
                    key={preset}
                    size="sm"
                    active={editingDevice.schedulearrFolder === preset}
                    onClick={() => setEditingDevice({ ...editingDevice, schedulearrFolder: preset })}
                    className="font-mono h-9 px-2.5"
                    title={`Use folder ${preset}`}
                  >
                    {preset}
                  </TextButton>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <span className="text-base font-medium text-[#f4f6f9]">Enabled</span>
              <Switch
                checked={editingDevice.enabled !== false}
                onChange={(checked) => setEditingDevice({ ...editingDevice, enabled: checked })}
                title="Enable or disable device sync"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Device Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete"
        message={deleteTarget ? deleteTarget.name : undefined}
        variant="danger"
        confirmTitle="Remove device"
        loading={deleting}
      />
    </div>
  );
}

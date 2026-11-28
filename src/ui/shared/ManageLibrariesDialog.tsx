'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Film,
  Tv,
  Music,
  BookOpen,
  Radio,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  Check,
  X,
  Server,
  Upload,
  FolderPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, TextField, Switch, Badge, Card } from '@/ui/primitives';

interface TheaterLib {
  id: string;
  name: string;
  type: string;
  folders: string[];
  plexSectionId?: string;
  plex_section_id?: string;
  instanceId?: string;
}

const LIB_TYPES = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'Shows' },
  { id: 'music', label: 'Music' },
  { id: 'audiobooks', label: 'Books' },
  { id: 'live', label: 'Live' },
] as const;

export function ManageLibrariesDialog({
  open,
  onClose,
  onLibrariesChanged,
}: {
  open: boolean;
  onClose: () => void;
  onLibrariesChanged?: () => void;
}) {
  const [libraries, setLibraries] = useState<TheaterLib[]>([]);
  const [sources, setSources] = useState<any>({ commonMounts: [], plex: [], radarr: [], sonarr: [] });
  const [filterType, setFilterType] = useState<string>('all');
  const [showPlexDrawer, setShowPlexDrawer] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [rescanningId, setRescanningId] = useState<string | null>(null);

  // Add form
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'movie' | 'tv' | 'music' | 'audiobooks' | 'live'>('movie');
  const [newFolders, setNewFolders] = useState<string[]>([]);
  const [folderInput, setFolderInput] = useState('');
  const [plexBind, setPlexBind] = useState<{ sectionId?: string; instanceId?: string }>({});
  const [iptvMode, setIptvMode] = useState<'url' | 'xtream' | 'upload'>('url');
  const [iptvUrl, setIptvUrl] = useState('');
  const [iptvEpg, setIptvEpg] = useState('');
  const [xtreamHost, setXtreamHost] = useState('');
  const [xtreamUser, setXtreamUser] = useState('');
  const [xtreamPass, setXtreamPass] = useState('');
  const [iptvFile, setIptvFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);

  // Edit form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editFolders, setEditFolders] = useState<string[]>([]);
  const [editFolderDraft, setEditFolderDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation
  const [deletingLib, setDeletingLib] = useState<TheaterLib | null>(null);
  const [deleteGenerated, setDeleteGenerated] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadData = async () => {
    try {
      const [lRes, sRes] = await Promise.all([
        fetch('/api/theater/libraries'),
        fetch('/api/theater/sources'),
      ]);
      if (lRes.ok) {
        const ld = await lRes.json();
        setLibraries(Array.isArray(ld) ? ld : ld.libraries || []);
      }
      if (sRes.ok) {
        setSources(await sRes.json());
      }
    } catch {}
  };

  useEffect(() => {
    if (open) void loadData();
  }, [open]);

  const notifyChanged = () => {
    window.dispatchEvent(new CustomEvent('theater-libraries-updated'));
    onLibrariesChanged?.();
  };

  const filteredLibraries = useMemo(() => {
    if (filterType === 'all') return libraries;
    return libraries.filter((l) => {
      const t = (l.type || '').toLowerCase();
      if (filterType === 'tv') return t === 'tv' || t === 'show' || t === 'series';
      return t === filterType;
    });
  }, [libraries, filterType]);

  const handleImportPlex = async (sec: any, asAudiobook = false) => {
    const type = asAudiobook
      ? 'audiobooks'
      : sec.mediaType === 'show' || sec.plexType === 'show'
        ? 'tv'
        : sec.mediaType === 'music' || sec.plexType === 'artist'
          ? 'music'
          : 'movie';
    try {
      const res = await fetch('/api/theater/libraries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: sec.title || sec.name,
          type,
          folders: sec.locations || sec.folders || [],
          plexSectionId: String(sec.sectionId || sec.id || ''),
          instanceId: sec.instanceId,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Library imported');
      await loadData();
      notifyChanged();
    } catch {
      toast.error('Import failed');
    }
  };

  const handleCreate = async () => {
    const cleanName = newName.trim();
    if (!cleanName) {
      toast.warning('Enter a library name');
      return;
    }
    setCreating(true);
    try {
      let foldersToSave = [...newFolders];
      if (folderInput.trim()) foldersToSave.push(folderInput.trim());

      let m3uFinal = iptvUrl.trim();
      let epgFinal = iptvEpg.trim();
      if (newType === 'live') {
        if (iptvMode === 'xtream') {
          const host = xtreamHost.trim().replace(/\/+$/, '');
          m3uFinal = `${host}/get.php?username=${encodeURIComponent(xtreamUser)}&password=${encodeURIComponent(xtreamPass)}&type=m3u_plus&output=ts`;
          if (!epgFinal) {
            epgFinal = `${host}/xmltv.php?username=${encodeURIComponent(xtreamUser)}&password=${encodeURIComponent(xtreamPass)}`;
          }
        }
        foldersToSave = [m3uFinal || 'local_file_upload', epgFinal, '24', ''];
      }

      const res = await fetch('/api/theater/libraries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          type: newType,
          folders: foldersToSave,
          plexSectionId: plexBind.sectionId,
          instanceId: plexBind.instanceId,
        }),
      });
      const created = await res.json();
      if (!res.ok) throw new Error(created.error || 'Create failed');
      const newLibId = created.id || created.library?.id;

      if (newType === 'live' && newLibId) {
        const fd = new FormData();
        fd.append('libraryId', newLibId);
        if (iptvMode === 'upload' && iptvFile) fd.append('file', iptvFile);
        else if (m3uFinal) fd.append('url', m3uFinal);
        if (epgFinal) fd.append('epgUrl', epgFinal);
        const iptvRes = await fetch('/api/theater/iptv', { method: 'POST', body: fd });
        if (!iptvRes.ok) {
          await fetch(`/api/theater/libraries?id=${encodeURIComponent(newLibId)}`, { method: 'DELETE' }).catch(() => {});
          throw new Error('IPTV channel sync failed');
        }
      }

      toast.success('Library created');
      setShowAddForm(false);
      setNewName('');
      setNewFolders([]);
      setFolderInput('');
      setPlexBind({});
      setIptvUrl('');
      setIptvEpg('');
      setIptvFile(null);
      await loadData();
      notifyChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to create library');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (lib: TheaterLib) => {
    const nextFolders = [...editFolders, ...(editFolderDraft.trim() ? [editFolderDraft.trim()] : [])];
    if (!editName.trim() || nextFolders.length === 0) {
      toast.warning('Name and at least one path required');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch('/api/theater/libraries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: lib.id, name: editName.trim(), folders: nextFolders }),
      });
      if (!res.ok) throw new Error();
      if (lib.type === 'live' && nextFolders[0] && nextFolders[0] !== lib.folders?.[0]) {
        await fetch('/api/theater/iptv', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ libraryId: lib.id, resyncChannels: true, streamUrl: nextFolders[0] }),
        });
      }
      toast.success('Library updated');
      setEditingId(null);
      setEditFolderDraft('');
      await loadData();
      notifyChanged();
    } catch {
      toast.error('Failed to save');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRescan = async (lib: TheaterLib) => {
    setRescanningId(lib.id);
    try {
      if (lib.type === 'live') {
        await fetch('/api/theater/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ libraryId: lib.id, force: true }),
        });
      } else {
        await fetch(`/api/theater/items?libraryId=${encodeURIComponent(lib.id)}&refresh=true`);
      }
      toast.success('Rescanned');
      notifyChanged();
    } catch {
      toast.error('Rescan failed');
    } finally {
      setRescanningId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingLib) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/theater/libraries?id=${encodeURIComponent(deletingLib.id)}&deleteGeneratedData=${deleteGenerated}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error();
      try {
        const cached = window.localStorage.getItem('schedulearr_theater_libraries_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            window.localStorage.setItem(
              'schedulearr_theater_libraries_cache',
              JSON.stringify(parsed.filter((l: any) => l.id !== deletingLib.id))
            );
          }
        }
      } catch {}
      toast.success('Library deleted');
      setDeletingLib(null);
      setDeleteGenerated(false);
      await loadData();
      notifyChanged();
    } catch {
      toast.error('Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const libIcon = (type: string) => {
    const t = (type || '').toLowerCase();
    if (t === 'movie') return <Film className="w-5 h-5 text-[#14b8a6]" />;
    if (t === 'tv' || t === 'show' || t === 'series') return <Tv className="w-5 h-5 text-[#38bdf8]" />;
    if (t === 'music') return <Music className="w-5 h-5 text-[#f59e0b]" />;
    if (t === 'audiobooks') return <BookOpen className="w-5 h-5 text-[#a78bfa]" />;
    return <Radio className="w-5 h-5 text-[#ef4444]" />;
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Libraries"
        size="xl"
        zIndexClass="z-[350]"
        headerRight={
          <div className="flex items-center gap-1.5">
            <IconButton
              icon={<Server />}
              title="Import from Plex libraries"
              badge={sources?.plex?.length || 0}
              active={showPlexDrawer}
              size="sm"
              onClick={() => setShowPlexDrawer((s) => !s)}
            />
            <IconButton
              icon={showAddForm ? <X /> : <Plus />}
              title={showAddForm ? 'Cancel new library' : 'Add library'}
              variant={showAddForm ? 'default' : 'primary'}
              size="sm"
              onClick={() => setShowAddForm((s) => !s)}
            />
          </div>
        }
      >
        <div className="space-y-4">
          {/* Category Filters */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {LIB_TYPES.map((t) => (
              <TextButton key={t.id} size="sm" active={filterType === t.id} onClick={() => setFilterType(t.id)}>
                {t.label}
              </TextButton>
            ))}
          </div>

          {/* Plex Import Drawer */}
          {showPlexDrawer && (
            <Card padding="sm" className="bg-[#0d1016] space-y-2.5">
              <div className="text-base font-semibold text-white">Plex</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(sources?.plex || []).map((sec: any, idx: number) => {
                  const connected = libraries.some(
                    (l) => String(l.plexSectionId || l.plex_section_id || '') === String(sec.sectionId || sec.id)
                  );
                  const isMusic = sec.mediaType === 'music' || sec.plexType === 'artist';
                  return (
                    <div
                      key={sec.id || idx}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#11141a] border border-white/[0.07]"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-white truncate">{sec.title || sec.name}</div>
                        <div className="text-sm text-[#7f8ba0] truncate">{sec.locations?.[0] || sec.plexType}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {connected ? (
                          <Badge tone="ok">Linked</Badge>
                        ) : (
                          <>
                            <IconButton icon={<Plus />} title="Import library" size="sm" variant="primary" onClick={() => void handleImportPlex(sec, false)} />
                            {isMusic && (
                              <IconButton icon={<BookOpen />} title="Import as Audiobooks" size="sm" onClick={() => void handleImportPlex(sec, true)} />
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Create Library Form */}
          {showAddForm && (
            <Card className="bg-[#0d1016] space-y-4">
              <TextField label="Name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Movies" />

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(['movie', 'tv', 'music', 'audiobooks', 'live'] as const).map((t) => (
                  <TextButton
                    key={t}
                    size="sm"
                    active={newType === t}
                    onClick={() => {
                      setNewType(t);
                      setNewFolders([]);
                      setPlexBind({});
                    }}
                  >
                    {t === 'tv' ? 'Shows' : t === 'audiobooks' ? 'Books' : t === 'live' ? 'Live' : t.charAt(0).toUpperCase() + t.slice(1)}
                  </TextButton>
                ))}
              </div>

              {newType === 'live' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <TextButton size="sm" active={iptvMode === 'url'} onClick={() => setIptvMode('url')}>M3U</TextButton>
                    <TextButton size="sm" active={iptvMode === 'xtream'} onClick={() => setIptvMode('xtream')}>Xtream</TextButton>
                    <TextButton size="sm" active={iptvMode === 'upload'} onClick={() => setIptvMode('upload')}>File</TextButton>
                  </div>
                  {iptvMode === 'url' && (
                    <TextField label="M3U" value={iptvUrl} onChange={(e) => setIptvUrl(e.target.value)} placeholder="https://..." />
                  )}
                  {iptvMode === 'xtream' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <TextField label="Host" value={xtreamHost} onChange={(e) => setXtreamHost(e.target.value)} placeholder="http://host:8080" />
                      <TextField label="User" value={xtreamUser} onChange={(e) => setXtreamUser(e.target.value)} />
                      <TextField label="Pass" type="password" value={xtreamPass} onChange={(e) => setXtreamPass(e.target.value)} />
                    </div>
                  )}
                  {iptvMode === 'upload' && (
                    <label className="flex items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-[#343f52] bg-[#0b0d10] cursor-pointer text-base text-[#cbd4e1]">
                      <Upload className="w-5 h-5 text-[#14b8a6]" />
                      <span>{iptvFile ? iptvFile.name : 'M3U'}</span>
                      <input type="file" accept=".m3u,.m3u8,.txt" className="hidden" onChange={(e) => setIptvFile(e.target.files?.[0] || null)} />
                    </label>
                  )}
                  <TextField label="EPG" value={iptvEpg} onChange={(e) => setIptvEpg(e.target.value)} placeholder="XMLTV URL" />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <TextField
                      value={folderInput}
                      onChange={(e) => setFolderInput(e.target.value)}
                      placeholder="/data/media"
                      className="flex-1"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && folderInput.trim()) {
                          e.preventDefault();
                          setNewFolders((prev) => [...prev, folderInput.trim()]);
                          setFolderInput('');
                        }
                      }}
                    />
                    <IconButton
                      icon={<FolderPlus />}
                      title="Add folder path"
                      onClick={() => {
                        if (!folderInput.trim()) return;
                        setNewFolders((prev) => [...prev, folderInput.trim()]);
                        setFolderInput('');
                      }}
                    />
                  </div>
                  {newFolders.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {newFolders.map((f, i) => (
                        <Badge key={i} tone="accent">
                          <span className="truncate max-w-[260px]">{f}</span>
                          <button
                            type="button"
                            onClick={() => setNewFolders((prev) => prev.filter((_, idx) => idx !== i))}
                            className="ml-1 hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                  {(sources?.commonMounts || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {sources.commonMounts.map((m: string) => (
                        <TextButton
                          key={m}
                          size="sm"
                          onClick={() => setNewFolders((prev) => (prev.includes(m) ? prev : [...prev, m]))}
                        >
                          {m}
                        </TextButton>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <IconButton icon={<X />} title="Cancel" onClick={() => setShowAddForm(false)} />
                <IconButton icon={<Check />} title="Create library" variant="primary" loading={creating} onClick={() => void handleCreate()} />
              </div>
            </Card>
          )}

          {/* Libraries List */}
          <div className="space-y-2.5">
            {filteredLibraries.map((lib) => {
              const isEditing = editingId === lib.id;
              return (
                <div key={lib.id} className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                  {isEditing ? (
                    <div className="space-y-3">
                      <TextField label="Name" value={editName} onChange={(e) => setEditName(e.target.value)} />
                      <div className="flex flex-wrap gap-2">
                        {editFolders.map((f, i) => (
                          <Badge key={i} tone="neutral">
                            <span className="truncate max-w-[260px]">{f}</span>
                            <button
                              type="button"
                              onClick={() => setEditFolders((prev) => prev.filter((_, idx) => idx !== i))}
                              className="ml-1 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <TextField
                          value={editFolderDraft}
                          onChange={(e) => setEditFolderDraft(e.target.value)}
                          placeholder={lib.type === 'live' ? 'Stream / EPG URL' : '/path/to/folder'}
                          className="flex-1"
                        />
                        <IconButton
                          icon={<FolderPlus />}
                          title="Add path"
                          onClick={() => {
                            if (!editFolderDraft.trim()) return;
                            setEditFolders((prev) => [...prev, editFolderDraft.trim()]);
                            setEditFolderDraft('');
                          }}
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <IconButton icon={<X />} title="Cancel" onClick={() => setEditingId(null)} />
                        <IconButton
                          icon={<Check />}
                          title="Save changes"
                          variant="primary"
                          loading={savingEdit}
                          disabled={editFolders.length === 0 && !editFolderDraft.trim()}
                          onClick={() => void handleSaveEdit(lib)}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-11 h-11 rounded-xl bg-[#1b212b] flex items-center justify-center shrink-0">
                          {libIcon(lib.type)}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-lg font-semibold text-white truncate">{lib.name}</span>
                            <Badge tone="neutral">{lib.type}</Badge>
                            {(lib.plexSectionId || lib.plex_section_id) && <Badge tone="info">Plex</Badge>}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {(lib.folders || []).filter(Boolean).slice(0, 3).map((f, i) => (
                              <span key={i} className="text-sm font-mono text-[#7f8ba0] truncate max-w-[340px]">
                                {f}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <IconButton
                          icon={<RefreshCw />}
                          title="Rescan library"
                          size="sm"
                          loading={rescanningId === lib.id}
                          onClick={() => void handleRescan(lib)}
                        />
                        <IconButton
                          icon={<Pencil />}
                          title="Edit library"
                          size="sm"
                          onClick={() => {
                            setEditingId(lib.id);
                            setEditName(lib.name);
                            setEditFolders([...(lib.folders || [])]);
                            setEditFolderDraft('');
                          }}
                        />
                        <IconButton
                          icon={<Trash2 />}
                          title="Delete library"
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setDeleteGenerated(false);
                            setDeletingLib(lib);
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deletingLib)}
        onClose={() => {
          setDeletingLib(null);
          setDeleteGenerated(false);
        }}
        title="Delete"
        size="sm"
        zIndexClass="z-[380]"
        footer={
          <>
            <IconButton
              icon={<X />}
              title="Cancel"
              onClick={() => {
                setDeletingLib(null);
                setDeleteGenerated(false);
              }}
            />
            <IconButton
              icon={<Trash2 />}
              title="Confirm delete library"
              variant="danger"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            />
          </>
        }
      >
        <div className="space-y-4">
          <div className="text-lg font-semibold text-white">{deletingLib?.name}</div>
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <span className="text-base text-[#cbd4e1]">AI Data</span>
            <Switch checked={deleteGenerated} onChange={setDeleteGenerated} title="Also delete generated AI assets" />
          </div>
        </div>
      </Modal>
    </>
  );
}

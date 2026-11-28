'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  RefreshCw,
  Plus,
  Trash2,
  Film,
  Tv,
  Music,
  Camera,
  Folder,
  Check,
  X,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  TextField,
  SearchBar,
  EmptyState,
} from '@/ui/primitives';

interface PlexLibrary {
  id: string;
  title: string;
  type: string;
  instanceId?: string;
  instanceName?: string;
}

interface PlexUser {
  id: string;
  username: string;
  title?: string;
  email?: string;
  thumb?: string;
  isOwner?: boolean;
  isHomeUser?: boolean;
  sharedServerId?: string;
  instanceId?: string;
  librarySectionIds?: string[];
}

export function PlexUsersTab() {
  const [users, setUsers] = useState<PlexUser[]>([]);
  const [libraries, setLibraries] = useState<PlexLibrary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [isHomeUser, setIsHomeUser] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [selectedLibs, setSelectedLibs] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlexUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/plex/users');
      if (r.ok) {
        const d = await r.json();
        setUsers(d.users || []);
        const libs: PlexLibrary[] = d.libraries || [];
        setLibraries(libs);
        setSelectedLibs(libs.map((l) => String(l.id)));
      }
    } catch {
      toast.error('Failed to load Plex users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(
      (u) =>
        !q ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
    );
  }, [users, search]);

  const libIcon = (type: string) => {
    const t = (type || '').toLowerCase();
    if (t === 'movie') return <Film className="w-4 h-4" />;
    if (t === 'show') return <Tv className="w-4 h-4" />;
    if (t === 'artist' || t === 'music') return <Music className="w-4 h-4" />;
    if (t === 'photo') return <Camera className="w-4 h-4" />;
    return <Folder className="w-4 h-4" />;
  };

  const handleToggleLibrary = async (user: PlexUser, libId: string) => {
    if (user.isOwner) return;
    const prev = (user.librarySectionIds || []).map(String);
    const next = prev.includes(libId) ? prev.filter((x) => x !== libId) : [...prev, libId];

    setUsers((list) =>
      list.map((u) => (u.id === user.id && u.instanceId === user.instanceId ? { ...u, librarySectionIds: next } : u))
    );

    try {
      const res = await fetch('/api/plex/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          sharedServerId: user.sharedServerId,
          instanceId: user.instanceId,
          librarySectionIds: next,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Libraries updated');
    } catch {
      setUsers((list) =>
        list.map((u) => (u.id === user.id && u.instanceId === user.instanceId ? { ...u, librarySectionIds: prev } : u))
      );
      toast.error('Update failed');
    }
  };

  const handleAddUser = async () => {
    if (!username.trim() && !email.trim()) {
      toast.warning('Enter username or email');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/plex/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim() || email.trim(),
          email: isHomeUser ? '' : email.trim(),
          isHomeUser,
          librarySectionIds: selectedLibs,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Add failed');
      toast.success('User added');
      setAddOpen(false);
      setUsername('');
      setEmail('');
      await loadUsers();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to add user');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/plex/users?userId=${encodeURIComponent(deleteTarget.id)}&instanceId=${encodeURIComponent(deleteTarget.instanceId || '')}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error();
      toast.success('User removed');
      setDeleteTarget(null);
      await loadUsers();
    } catch {
      toast.error('Remove failed');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchBar value={search} onChange={setSearch} placeholder="Filter users" className="flex-1 min-w-[200px]" />
        <IconButton icon={<RefreshCw />} title="Refresh Plex users" loading={loading} onClick={() => void loadUsers()} />
        <IconButton
          icon={<Plus />}
          title="Add Plex user or invite friend"
          variant="primary"
          onClick={() => {
            setUsername('');
            setEmail('');
            setIsHomeUser(true);
            setSelectedLibs(libraries.map((l) => String(l.id)));
            setAddOpen(true);
          }}
        />
      </div>

      {loading && users.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </div>
      ) : filteredUsers.length === 0 ? (
        <EmptyState icon={<Users />} title="Users" />
      ) : (
        <div className="space-y-3">
          {filteredUsers.map((user) => {
            const scopedLibs = libraries.filter((l) => !user.instanceId || !l.instanceId || l.instanceId === user.instanceId);
            const activeSet = new Set((user.librarySectionIds || []).map(String));
            return (
              <Card key={`${user.instanceId || 'p'}-${user.id}`} className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {user.thumb ? (
                      <img src={user.thumb} alt={user.username} className="w-12 h-12 rounded-full object-cover border border-white/[0.1]" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[#1b212b] border border-white/[0.1] flex items-center justify-center font-semibold text-white">
                        {(user.username || '?').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-semibold text-white truncate">{user.username}</span>
                        <Badge tone={user.isOwner ? 'accent' : user.isHomeUser ? 'info' : 'neutral'}>
                          {user.isOwner ? 'Owner' : user.isHomeUser ? 'Home' : 'Friend'}
                        </Badge>
                      </div>
                      {user.email && <div className="text-sm text-[#7f8ba0] truncate">{user.email}</div>}
                    </div>
                  </div>
                  {!user.isOwner && (
                    <IconButton icon={<Trash2 />} title={`Remove ${user.username}`} size="sm" variant="danger" onClick={() => setDeleteTarget(user)} />
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {scopedLibs.map((lib) => {
                    const enabled = user.isOwner || activeSet.has(String(lib.id));
                    return (
                      <button
                        key={`${lib.instanceId || ''}-${lib.id}`}
                        type="button"
                        disabled={user.isOwner}
                        onClick={() => void handleToggleLibrary(user, String(lib.id))}
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
                          enabled
                            ? 'bg-[#14b8a6]/16 border-[#14b8a6]/50 text-[#5eead4]'
                            : 'bg-[#0d1016] border-white/[0.07] text-[#7f8ba0] hover:text-white'
                        } ${user.isOwner ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
                      >
                        {libIcon(lib.type)}
                        <span>{lib.title}</span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="User"
        size="md"
        zIndexClass="z-[350]"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" onClick={() => setAddOpen(false)} />
            <IconButton icon={<Check />} title="Add Plex user" variant="primary" loading={submitting} onClick={() => void handleAddUser()} />
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <TextButton active={isHomeUser} onClick={() => setIsHomeUser(true)}>Home</TextButton>
            <TextButton active={!isHomeUser} onClick={() => setIsHomeUser(false)}>Friend</TextButton>
          </div>
          <TextField label="Name" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" />
          {!isHomeUser && (
            <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="user@example.com" />
          )}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#aeb8c9]">Libraries</span>
              <div className="flex gap-1.5">
                <TextButton size="sm" onClick={() => setSelectedLibs(libraries.map((l) => String(l.id)))}>All</TextButton>
                <TextButton size="sm" onClick={() => setSelectedLibs([])}>None</TextButton>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto">
              {libraries.map((lib) => {
                const on = selectedLibs.includes(String(lib.id));
                return (
                  <button
                    key={lib.id}
                    type="button"
                    onClick={() =>
                      setSelectedLibs((prev) =>
                        prev.includes(String(lib.id)) ? prev.filter((x) => x !== String(lib.id)) : [...prev, String(lib.id)]
                      )
                    }
                    className={`flex items-center gap-2 p-3 rounded-xl border text-sm font-medium cursor-pointer ${
                      on ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white' : 'bg-[#0d1016] border-white/[0.07] text-[#aeb8c9]'
                    }`}
                  >
                    {libIcon(lib.type)}
                    <span className="truncate">{lib.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteUser}
        title="Remove"
        message={deleteTarget?.username}
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}

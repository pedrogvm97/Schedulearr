'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Play,
  Film,
  Calendar,
  Activity,
  Download,
  BarChart3,
  Settings,
  Menu,
  X,
  Music,
} from 'lucide-react';
import { usePlayer } from '@/ui/player/PlayerContext';
import { Modal, IconButton, Badge } from '@/ui/primitives';
import { cn } from '@/ui/utils/format';

interface NavRoute {
  href: string;
  label: string;
  title: string;
  icon: React.ReactNode;
}

const ALL_ROUTES: NavRoute[] = [
  { href: '/theater', label: 'Theater', title: 'Theater — Movies, Shows, Live TV, Music, Audiobooks & Photos', icon: <Play /> },
  { href: '/discover', label: 'Media', title: 'Media — Library Management, Discovery, Audiobook Studio, Photos & Live DVR', icon: <Film /> },
  { href: '/', label: 'Schedule', title: 'Schedule — Release Calendar & Timeline', icon: <Calendar /> },
  { href: '/tasks', label: 'Tasks', title: 'Tasks — Server Pipelines, Queues & Logs', icon: <Activity /> },
  { href: '/downloads', label: 'Transfers', title: 'Transfers — Torrents, Local Downloads, Devices, Profiles, Indexers & Users', icon: <Download /> },
  { href: '/analytics', label: 'Analytics', title: 'Analytics — Streaming Telemetry & AI Quotas', icon: <BarChart3 /> },
  { href: '/settings', label: 'Settings', title: 'Settings — Instances, AI, Automation, Cleaners, Subtitles & System', icon: <Settings /> },
];

const MOBILE_PRIMARY = ALL_ROUTES.slice(0, 5);
const MOBILE_MORE = ALL_ROUTES.slice(5);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { playingAudio, openExpandedPlayer } = usePlayer();
  const [version, setVersion] = useState('0.7.0');
  const [downloadsCount, setDownloadsCount] = useState(0);
  const [tasksCount, setTasksCount] = useState(0);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    fetch('/api/system/version')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.currentVersion) setVersion(d.currentVersion);
      })
      .catch(() => {});

    const poll = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const [dRes, oRes] = await Promise.all([
          fetch('/api/downloads/count'),
          fetch('/api/system/ongoing'),
        ]);
        if (dRes.ok) {
          const dd = await dRes.json();
          setDownloadsCount(dd.totalActive || 0);
        }
        if (oRes.ok) {
          const od = await oRes.json();
          setTasksCount((od.items || []).length);
        }
      } catch {}
    };

    void poll();
    const id = setInterval(poll, 5000);
    return () => clearInterval(id);
  }, []);

  const currentRoute = ALL_ROUTES.find((r) => r.href === pathname) || ALL_ROUTES[2];
  const isMoreActive = MOBILE_MORE.some((r) => r.href === pathname);

  const badgeFor = (href: string): { count: number; tone: 'warn' | 'info' } | null => {
    if (href === '/tasks' && tasksCount > 0) return { count: tasksCount, tone: 'warn' };
    if (href === '/downloads' && downloadsCount > 0) return { count: downloadsCount, tone: 'info' };
    return null;
  };

  return (
    <div className="min-h-dvh w-full flex flex-col sm:flex-row bg-[#0b0d10] text-[#f4f6f9]">
      {/* ── Desktop & Tablet Fixed Left Icon Rail (>= 640px) ── */}
      <aside className="hidden sm:flex fixed inset-y-0 left-0 z-[150] w-[76px] flex-col items-center justify-between py-4 bg-[#0f1217] border-r border-[#232a36] select-none">
        <div className="flex flex-col items-center gap-4 w-full">
          <Link
            href="/"
            title={`Schedulearr v${version}`}
            className="w-12 h-12 rounded-xl bg-[#13171e] border border-[#2b3444] p-2 flex items-center justify-center hover:border-[#14b8a6] transition-colors"
          >
            <img src="/icon.png" alt="Schedulearr" className="w-full h-full object-contain" />
          </Link>

          <nav className="flex flex-col items-center gap-2 w-full px-2.5" aria-label="Primary navigation">
            {ALL_ROUTES.map((item) => {
              const active = pathname === item.href;
              const badge = badgeFor(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.title}
                  aria-label={item.title}
                  className={cn(
                    'relative w-full h-12 rounded-xl flex items-center justify-center border transition-colors [&>svg]:w-6 [&>svg]:h-6',
                    active
                      ? 'bg-[#14b8a6]/16 border-[#14b8a6]/50 text-[#5eead4]'
                      : 'bg-transparent border-transparent text-[#9aa6ba] hover:bg-[#1b212b] hover:text-white'
                  )}
                >
                  {active && (
                    <span className="absolute -left-2.5 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#14b8a6]" />
                  )}
                  {item.icon}
                  {badge && (
                    <span
                      className={cn(
                        'absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full text-xs font-bold tabular-nums flex items-center justify-center',
                        badge.tone === 'warn' ? 'bg-[#f59e0b] text-[#140e02]' : 'bg-[#38bdf8] text-[#06141d]'
                      )}
                    >
                      {badge.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-2">
          <span
            title={`Version ${version}`}
            className="text-xs font-mono font-semibold text-[#7f8ba0] px-1.5 py-0.5 rounded bg-[#13171e] border border-[#232a36]"
          >
            {version}
          </span>
        </div>
      </aside>

      {/* ── Phone Sticky Top Header (< 640px) ── */}
      <header className="sm:hidden sticky top-0 z-[150] h-14 px-3.5 bg-[#0f1217]/95 backdrop-blur-md border-b border-[#232a36] flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#13171e] border border-[#2b3444] p-1.5 flex items-center justify-center shrink-0">
            <img src="/icon.png" alt="Schedulearr" className="w-full h-full object-contain" />
          </div>
          <span className="text-lg font-semibold text-white truncate">{currentRoute.label}</span>
        </Link>
        <div className="flex items-center gap-2 shrink-0">
          {playingAudio && (
            <IconButton
              icon={<Music />}
              title="Open media player"
              size="sm"
              variant="active"
              onClick={openExpandedPlayer}
            />
          )}
          <Badge tone="neutral">v{version}</Badge>
        </div>
      </header>

      {/* ── Main Content Workspace ── */}
      <main
        className={cn(
          'flex-1 min-w-0 sm:pl-[76px] w-full',
          playingAudio ? 'pb-40 sm:pb-28' : 'pb-20 sm:pb-8'
        )}
      >
        <div className="w-full max-w-[2100px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
          {children}
        </div>
      </main>

      {/* ── Phone Docked Bottom Bar (< 640px) ── */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-[160] bg-[#0f1217]/98 backdrop-blur-md border-t border-[#232a36]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-6 h-16 px-1.5 items-center">
          {MOBILE_PRIMARY.map((item) => {
            const active = pathname === item.href;
            const badge = badgeFor(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.title}
                aria-label={item.title}
                className={cn(
                  'relative h-12 mx-0.5 rounded-xl flex items-center justify-center transition-colors [&>svg]:w-6 [&>svg]:h-6',
                  active ? 'bg-[#14b8a6]/16 text-[#5eead4]' : 'text-[#9aa6ba] active:bg-[#1b212b]'
                )}
              >
                {item.icon}
                {badge && (
                  <span
                    className={cn(
                      'absolute top-0.5 right-1 min-w-[20px] h-5 px-1 rounded-full text-xs font-bold tabular-nums flex items-center justify-center',
                      badge.tone === 'warn' ? 'bg-[#f59e0b] text-[#140e02]' : 'bg-[#38bdf8] text-[#06141d]'
                    )}
                  >
                    {badge.count}
                  </span>
                )}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            title="Analytics & Settings"
            aria-label="More navigation"
            className={cn(
              'h-12 mx-0.5 rounded-xl flex items-center justify-center transition-colors cursor-pointer [&>svg]:w-6 [&>svg]:h-6',
              isMoreActive ? 'bg-[#14b8a6]/16 text-[#5eead4]' : 'text-[#9aa6ba] active:bg-[#1b212b]'
            )}
          >
            <Menu />
          </button>
        </div>
      </nav>

      {/* ── Phone More Sheet ── */}
      <Modal
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title="Menu"
        size="sm"
        zIndexClass="z-[300]"
      >
        <div className="grid grid-cols-2 gap-3">
          {MOBILE_MORE.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.title}
                onClick={() => setMobileMoreOpen(false)}
                className={cn(
                  'flex flex-col items-center justify-center gap-2.5 p-5 rounded-2xl border transition-colors [&>svg]:w-7 [&>svg]:h-7',
                  active
                    ? 'bg-[#14b8a6]/16 border-[#14b8a6]/50 text-[#5eead4]'
                    : 'bg-[#0f1217] border-[#232a36] text-[#e5ebf3]'
                )}
              >
                {item.icon}
                <span className="text-base font-semibold">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}

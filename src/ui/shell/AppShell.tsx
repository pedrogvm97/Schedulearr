'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Play,
  Film,
  Tv,
  Radio,
  Music,
  BookOpen,
  Camera,
  Calendar,
  Activity,
  Download,
  HardDrive,
  Smartphone,
  Sliders,
  Globe,
  Users,
  BarChart3,
  Zap,
  Settings,
  Server,
  Sparkles,
  Clock,
  Trash2,
  Subtitles,
  Menu,
  ChevronRight,
  ChevronDown,
  PanelLeftOpen,
  PanelLeftClose,
} from 'lucide-react';
import { usePlayer } from '@/ui/player/PlayerContext';
import { Modal, IconButton } from '@/ui/primitives';
import { cn } from '@/ui/utils/format';

interface SubMenuItem {
  label: string;
  href: string;
  matchParam?: { key: string; values: string[]; isDefault?: boolean };
  icon: React.ReactNode;
}

interface NavSection {
  href: string;
  label: string;
  title: string;
  icon: React.ReactNode;
  children?: SubMenuItem[];
}

const NAV_TREE: NavSection[] = [
  {
    href: '/theater',
    label: 'Theater',
    title: 'Theater — Movies, Series, Live TV, Music, Books & Photos',
    icon: <Play />,
    children: [
      { label: 'Movies', href: '/theater?tab=movie', matchParam: { key: 'tab', values: ['movie'], isDefault: true }, icon: <Film /> },
      { label: 'Series', href: '/theater?tab=show', matchParam: { key: 'tab', values: ['show'] }, icon: <Tv /> },
      { label: 'Live', href: '/theater?tab=live', matchParam: { key: 'tab', values: ['live'] }, icon: <Radio /> },
      { label: 'Music', href: '/theater?tab=music', matchParam: { key: 'tab', values: ['music'] }, icon: <Music /> },
      { label: 'Books', href: '/theater?tab=audiobooks', matchParam: { key: 'tab', values: ['audiobooks'] }, icon: <BookOpen /> },
      { label: 'Photos', href: '/theater?tab=photos', matchParam: { key: 'tab', values: ['photos'] }, icon: <Camera /> },
    ],
  },
  {
    href: '/discover',
    label: 'Media',
    title: 'Media — Library Management, Discovery, Audiobook Studio, Photos & Live DVR',
    icon: <Film />,
    children: [
      { label: 'Movies', href: '/discover?tab=movie', matchParam: { key: 'tab', values: ['movie', 'movies'], isDefault: true }, icon: <Film /> },
      { label: 'Series', href: '/discover?tab=series', matchParam: { key: 'tab', values: ['series', 'tv', 'shows'] }, icon: <Tv /> },
      { label: 'Music', href: '/discover?tab=music', matchParam: { key: 'tab', values: ['music'] }, icon: <Music /> },
      { label: 'Books', href: '/discover?tab=audiobooks', matchParam: { key: 'tab', values: ['audiobooks', 'books'] }, icon: <BookOpen /> },
      { label: 'Photos', href: '/discover?tab=photos', matchParam: { key: 'tab', values: ['photos', 'immich'] }, icon: <Camera /> },
      { label: 'Live', href: '/discover?tab=iptv_dvr', matchParam: { key: 'tab', values: ['iptv_dvr', 'live', 'iptv', 'dvr'] }, icon: <Radio /> },
    ],
  },
  {
    href: '/',
    label: 'Schedule',
    title: 'Schedule — Release Calendar & Timeline',
    icon: <Calendar />,
  },
  {
    href: '/tasks',
    label: 'Tasks',
    title: 'Tasks — Server Pipelines, Queues & Logs',
    icon: <Activity />,
    children: [
      { label: 'Books', href: '/tasks?tab=audiobooks', matchParam: { key: 'tab', values: ['audiobooks'], isDefault: true }, icon: <BookOpen /> },
      { label: 'Video', href: '/tasks?tab=tv_movies', matchParam: { key: 'tab', values: ['tv_movies'] }, icon: <Tv /> },
      { label: 'Music', href: '/tasks?tab=music', matchParam: { key: 'tab', values: ['music'] }, icon: <Music /> },
      { label: 'Photos', href: '/tasks?tab=photos', matchParam: { key: 'tab', values: ['photos'] }, icon: <Camera /> },
      { label: 'System', href: '/tasks?tab=system', matchParam: { key: 'tab', values: ['system'] }, icon: <Server /> },
    ],
  },
  {
    href: '/downloads',
    label: 'Transfers',
    title: 'Transfers — Queue, Local, Devices, Profiles, Indexers & Users',
    icon: <Download />,
    children: [
      { label: 'Queue', href: '/downloads', matchParam: { key: 'tab', values: ['downloads', 'music', 'device_sync'], isDefault: true }, icon: <Download /> },
      { label: 'Local', href: '/downloads?tab=local', matchParam: { key: 'tab', values: ['local'] }, icon: <HardDrive /> },
      { label: 'Devices', href: '/downloads?tab=devices', matchParam: { key: 'tab', values: ['devices'] }, icon: <Smartphone /> },
      { label: 'Profiles', href: '/downloads?tab=profiles', matchParam: { key: 'tab', values: ['profiles'] }, icon: <Sliders /> },
      { label: 'Indexers', href: '/downloads?tab=indexers', matchParam: { key: 'tab', values: ['indexers'] }, icon: <Globe /> },
      { label: 'Users', href: '/downloads?tab=users', matchParam: { key: 'tab', values: ['users'] }, icon: <Users /> },
    ],
  },
  {
    href: '/analytics',
    label: 'Analytics',
    title: 'Analytics — Streams & AI Quotas',
    icon: <BarChart3 />,
    children: [
      { label: 'Streams', href: '/analytics?tab=streams', matchParam: { key: 'tab', values: ['streams', 'plex'], isDefault: true }, icon: <Activity /> },
      { label: 'Quotas', href: '/analytics?tab=apis', matchParam: { key: 'tab', values: ['apis', 'ai', 'quotas'] }, icon: <Zap /> },
    ],
  },
  {
    href: '/settings',
    label: 'Settings',
    title: 'Settings — Instances, AI, Automation, Cleaners, Subtitles & System',
    icon: <Settings />,
    children: [
      { label: 'Instances', href: '/settings', matchParam: { key: 'subtopic', values: ['instances'], isDefault: true }, icon: <Server /> },
      { label: 'AI', href: '/settings?subtopic=ai', matchParam: { key: 'subtopic', values: ['ai', 'ai_matrix', 'ai_studio'] }, icon: <Sparkles /> },
      { label: 'Automation', href: '/settings?subtopic=automation', matchParam: { key: 'subtopic', values: ['automation'] }, icon: <Clock /> },
      { label: 'Cleaners', href: '/settings?subtopic=cleaners', matchParam: { key: 'subtopic', values: ['cleaners'] }, icon: <Trash2 /> },
      { label: 'Subtitles', href: '/settings?subtopic=subtitles', matchParam: { key: 'subtopic', values: ['subtitles'] }, icon: <Subtitles /> },
      { label: 'System', href: '/settings?subtopic=system', matchParam: { key: 'subtopic', values: ['system'] }, icon: <HardDrive /> },
    ],
  },
];

const MOBILE_DOCK = NAV_TREE.slice(0, 5);
const LS_SIDEBAR_EXPANDED = 'schedulearr_nav_expanded_v7';

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { playingAudio, openExpandedPlayer } = usePlayer();

  const [version, setVersion] = useState('0.7.4');
  const [downloadCounts, setDownloadCounts] = useState({
    totalActive: 0,
    torrentsCount: 0,
    mediaJobsCount: 0,
    deviceSyncCount: 0,
  });
  const [taskCounts, setTaskCounts] = useState({
    total: 0,
    books: 0,
    video: 0,
    music: 0,
    photos: 0,
    system: 0,
  });
  const [expanded, setExpanded] = useState(false);
  const [flyout, setFlyout] = useState<{ href: string; top: number } | null>(null);
  const [openAccordion, setOpenAccordion] = useState<string>(pathname);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const flyoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setOpenAccordion(pathname);
    setFlyout(null);
  }, [pathname]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LS_SIDEBAR_EXPANDED);
      if (saved === 'true') setExpanded(true);
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--nav-width', expanded ? '232px' : '68px');
    }
  }, [expanded]);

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
          setDownloadCounts({
            totalActive: Number(dd.totalActive || 0),
            torrentsCount: Number(dd.torrentsCount || 0),
            mediaJobsCount: Number(dd.mediaJobsCount || 0),
            deviceSyncCount: Number(dd.deviceSyncCount || 0),
          });
        }
        if (oRes.ok) {
          const od = await oRes.json();
          const items: any[] = Array.isArray(od.items) ? od.items : [];
          let books = 0;
          let video = 0;
          let music = 0;
          let photos = 0;
          let system = 0;
          for (const it of items) {
            const cat = String(it?.category || '').toLowerCase();
            if (cat === 'audiobook' || cat === 'audiobooks' || cat === 'books') books += 1;
            else if (cat === 'video' || cat === 'subtitles' || cat === 'tv_movies' || cat === 'dvr' || cat === 'epg') video += 1;
            else if (cat === 'music' || cat === 'lyrics') music += 1;
            else if (cat === 'photo' || cat === 'photos' || cat === 'backup') photos += 1;
            else system += 1;
          }
          setTaskCounts({
            total: items.length,
            books,
            video,
            music,
            photos,
            system,
          });
        }
      } catch {}
    };

    void poll();
    const id = setInterval(poll, 6000);
    return () => clearInterval(id);
  }, []);

  const toggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LS_SIDEBAR_EXPANDED, String(next));
      } catch {}
      return next;
    });
    setFlyout(null);
  };

  const isSubActive = (section: NavSection, sub: SubMenuItem): boolean => {
    if (pathname !== section.href) return false;
    if (!sub.matchParam) return false;
    const raw = (searchParams.get(sub.matchParam.key) || searchParams.get('tab') || '').toLowerCase();
    if (!raw) return Boolean(sub.matchParam.isDefault);
    return sub.matchParam.values.includes(raw);
  };

  const currentSection = NAV_TREE.find((s) => s.href === pathname) || NAV_TREE[2];
  const currentSub = currentSection.children?.find((c) => isSubActive(currentSection, c));

  const badgeCount = (href: string): number => {
    if (href === '/tasks') return taskCounts.total;
    if (href === '/downloads') return downloadCounts.totalActive;
    return 0;
  };

  const subBadgeCount = (sectionHref: string, subHref: string): number => {
    if (sectionHref === '/downloads') {
      if (subHref === '/downloads') {
        return downloadCounts.torrentsCount + downloadCounts.mediaJobsCount;
      }
      if (subHref === '/downloads?tab=devices') {
        return downloadCounts.deviceSyncCount;
      }
    }
    if (sectionHref === '/tasks') {
      if (subHref === '/tasks?tab=audiobooks') return taskCounts.books;
      if (subHref === '/tasks?tab=tv_movies') return taskCounts.video;
      if (subHref === '/tasks?tab=music') return taskCounts.music;
      if (subHref === '/tasks?tab=photos') return taskCounts.photos;
      if (subHref === '/tasks?tab=system') return taskCounts.system;
    }
    return 0;
  };

  const openFlyout = (href: string, el?: HTMLElement | null) => {
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    setFlyout((prev) => {
      if (el) {
        const rect = el.getBoundingClientRect();
        const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
        const clampedTop = Math.max(12, Math.min(rect.top, vh - 300));
        return { href, top: clampedTop };
      }
      if (prev && prev.href === href) return prev;
      return { href, top: 72 };
    });
  };

  const scheduleCloseFlyout = () => {
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    flyoutTimerRef.current = setTimeout(() => setFlyout(null), 160);
  };

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip flex flex-col sm:flex-row bg-[#090a0d] text-[#f2f4f8]">
      {/* ── Desktop & Tablet Left Nested Navigation Rail / Sidebar (>= 640px) ── */}
      <aside
        className={cn(
          'hidden sm:flex fixed inset-y-0 left-0 z-[150] flex-col justify-between bg-[#0c0e12] border-r border-white/[0.06] select-none transition-[width] duration-200',
          expanded ? 'w-[232px]' : 'w-[68px]'
        )}
      >
        <div className="flex flex-col flex-1 min-h-0">
          {/* Brand Row */}
          <div className={cn('h-16 flex items-center border-b border-white/[0.06] shrink-0', expanded ? 'px-4 gap-3' : 'justify-center')}>
            <Link href="/" title={`Schedulearr v${version}`} className="w-9 h-9 rounded-lg overflow-hidden flex items-center justify-center shrink-0">
              <img src="/icon.png" alt="Schedulearr" className="w-8 h-8 object-contain" />
            </Link>
            {expanded && (
              <div className="min-w-0 flex items-baseline gap-2">
                <span className="text-base font-semibold tracking-tight text-white truncate">Schedulearr</span>
                <span className="text-xs font-mono text-[#657185]">{version}</span>
              </div>
            )}
          </div>

          {/* Primary Navigation Tree */}
          <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1" aria-label="Main navigation">
            {/* Sidebar Expand/Collapse Control */}
            <div className={cn('pb-2 mb-1 border-b border-white/[0.06] flex items-center', expanded ? 'justify-between px-2' : 'justify-center')}>
              {expanded && <span className="text-xs font-semibold uppercase tracking-wider text-[#657185]">Menu</span>}
              <IconButton
                icon={expanded ? <PanelLeftClose /> : <PanelLeftOpen />}
                title={expanded ? 'Collapse sidebar' : 'Expand sidebar with nested menu'}
                size="sm"
                variant="ghost"
                onClick={toggleExpanded}
              />
            </div>
            {NAV_TREE.map((section) => {
              const active = pathname === section.href;
              const hasKids = Boolean(section.children?.length);
              const isOpen = openAccordion === section.href;
              const count = badgeCount(section.href);

              return (
                <div
                  key={section.href}
                  className="relative"
                  onMouseEnter={(e) => {
                    if (!expanded && hasKids) openFlyout(section.href, e.currentTarget);
                  }}
                  onMouseLeave={() => {
                    if (!expanded && hasKids) scheduleCloseFlyout();
                  }}
                >
                  <div className="flex items-center">
                    <Link
                      href={section.href}
                      title={section.title}
                      aria-label={section.title}
                      onClick={() => {
                        if (expanded && hasKids) setOpenAccordion(section.href);
                        setFlyout(null);
                      }}
                      className={cn(
                        'relative flex items-center flex-1 h-11 rounded-lg transition-colors [&>svg]:w-[22px] [&>svg]:h-[22px] [&>svg]:shrink-0',
                        expanded ? 'px-3 gap-3 justify-between' : 'justify-center',
                        active
                          ? 'bg-white/[0.08] text-white'
                          : 'text-[#8794a8] hover:bg-white/[0.04] hover:text-[#e5ebf3]'
                      )}
                    >
                      {active && (
                        <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[#14b8a6]" />
                      )}
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={active ? 'text-[#14b8a6]' : ''}>{section.icon}</span>
                        {expanded && <span className="text-base font-medium truncate">{section.label}</span>}
                      </div>

                      {expanded && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {count > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#14b8a6]/20 text-[#5eead4] text-xs font-semibold tabular-nums inline-flex items-center justify-center">
                              {count}
                            </span>
                          )}
                          {hasKids && (
                            <button
                              type="button"
                              aria-label={`Toggle ${section.label} submenu`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setOpenAccordion(isOpen ? '' : section.href);
                              }}
                              className="p-1 text-[#657185] hover:text-white cursor-pointer"
                            >
                              {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                          )}
                        </div>
                      )}

                      {!expanded && count > 0 && (
                        <span className="absolute top-0.5 right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-[#14b8a6] text-[#061211] text-xs font-bold tabular-nums flex items-center justify-center">
                          {count}
                        </span>
                      )}
                    </Link>
                  </div>

                  {/* Expanded Mode: Clean Nested Sub-Menu Tree */}
                  {expanded && hasKids && isOpen && (
                    <div className="mt-1 ml-5 pl-3 border-l border-white/[0.08] space-y-0.5">
                      {section.children!.map((sub) => {
                        const subActive = isSubActive(section, sub);
                        const subCount = subBadgeCount(section.href, sub.href);
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            title={`${section.label} — ${sub.label}${subCount > 0 ? ` (${subCount} active)` : ''}`}
                            className={cn(
                              'flex items-center justify-between gap-2 h-9 px-2.5 rounded-lg text-sm font-medium transition-colors',
                              subActive
                                ? 'bg-[#14b8a6]/14 text-[#5eead4]'
                                : 'text-[#8794a8] hover:bg-white/[0.04] hover:text-white'
                            )}
                          >
                            <span className="flex items-center gap-2.5 min-w-0 [&>svg]:w-4 [&>svg]:h-4 [&>svg]:shrink-0">
                              {sub.icon}
                              <span className="truncate">{sub.label}</span>
                            </span>
                            {subCount > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#14b8a6]/22 text-[#5eead4] text-xs font-semibold tabular-nums inline-flex items-center justify-center shrink-0">
                                {subCount}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}

                  {/* Collapsed Mode: Sleek Floating Nested Flyout Menu */}
                  {!expanded && hasKids && flyout?.href === section.href && (
                    <div
                      onMouseEnter={() => openFlyout(section.href)}
                      onMouseLeave={scheduleCloseFlyout}
                      className="fixed left-[68px] z-[260] w-52 py-2 px-1.5 rounded-r-xl bg-[#11151d]/98 backdrop-blur-md border border-l-0 border-white/[0.1] shadow-[16px_16px_48px_rgba(0,0,0,0.65)] space-y-0.5"
                      style={{ top: flyout.top }}
                    >
                      <div className="px-2.5 py-1.5 text-xs font-semibold text-[#657185] uppercase tracking-wider">
                        {section.label}
                      </div>
                      {section.children!.map((sub) => {
                        const subActive = isSubActive(section, sub);
                        const subCount = subBadgeCount(section.href, sub.href);
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            onClick={() => setFlyout(null)}
                            className={cn(
                              'flex items-center justify-between gap-2 h-10 px-2.5 rounded-lg text-sm font-medium transition-colors',
                              subActive
                                ? 'bg-[#14b8a6]/15 text-[#5eead4]'
                                : 'text-[#aeb8c9] hover:bg-white/[0.06] hover:text-white'
                            )}
                          >
                            <span className="flex items-center gap-2.5 min-w-0 [&>svg]:w-[18px] [&>svg]:h-[18px] [&>svg]:shrink-0">
                              {sub.icon}
                              <span className="truncate">{sub.label}</span>
                            </span>
                            {subCount > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#14b8a6]/22 text-[#5eead4] text-xs font-semibold tabular-nums inline-flex items-center justify-center shrink-0">
                                {subCount}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Version Stamp */}
        <div className="py-3 px-2 border-t border-white/[0.06] flex items-center justify-center shrink-0">
          <span className="text-xs font-mono text-[#657185]">{expanded ? `v${version}` : version}</span>
        </div>
      </aside>

      {/* ── Phone Minimal Sticky Header (< 640px) ── */}
      <header className="sm:hidden sticky top-0 z-[150] h-14 px-3.5 bg-[#0c0e12]/95 backdrop-blur-md border-b border-white/[0.07] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href="/" className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
            <img src="/icon.png" alt="Schedulearr" className="w-7 h-7 object-contain" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
          >
            <span className="text-lg font-semibold text-white truncate">{currentSection.label}</span>
            {currentSub && <span className="text-sm text-[#7b879c] truncate">/ {currentSub.label}</span>}
            {currentSection.children && <ChevronDown className="w-4 h-4 text-[#7b879c] shrink-0" />}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {playingAudio && (
            <IconButton icon={<Music />} title="Open media player" size="sm" active onClick={openExpandedPlayer} />
          )}
          <IconButton icon={<Menu />} title="Open navigation menu" size="sm" variant="ghost" onClick={() => setMobileMenuOpen(true)} />
        </div>
      </header>

      {/* ── Main Content Canvas ── */}
      <main
        className={cn(
          'flex-1 min-w-0 w-full transition-[padding] duration-200',
          expanded ? 'sm:pl-[232px]' : 'sm:pl-[68px]',
          playingAudio ? 'pb-40 sm:pb-24' : 'pb-20 sm:pb-8'
        )}
      >
        <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          {children}
        </div>
      </main>

      {/* ── Phone Docked Bottom Bar (< 640px) ── */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-[160] bg-[#0c0e12]/98 backdrop-blur-md border-t border-white/[0.07]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-6 h-15 px-1 items-center">
          {MOBILE_DOCK.map((item) => {
            const active = pathname === item.href;
            const count = badgeCount(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.title}
                aria-label={item.title}
                className={cn(
                  'relative h-12 rounded-lg flex items-center justify-center transition-colors [&>svg]:w-[22px] [&>svg]:h-[22px]',
                  active ? 'text-[#14b8a6]' : 'text-[#8794a8]'
                )}
              >
                {item.icon}
                {count > 0 && (
                  <span className="absolute top-1.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#14b8a6] text-[#061211] text-xs font-bold tabular-nums flex items-center justify-center">
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            title="All sections & sub-menus"
            aria-label="Menu"
            className={cn(
              'h-12 rounded-lg flex items-center justify-center cursor-pointer [&>svg]:w-[22px] [&>svg]:h-[22px]',
              pathname === '/analytics' || pathname === '/settings' ? 'text-[#14b8a6]' : 'text-[#8794a8]'
            )}
          >
            <Menu />
          </button>
        </div>
      </nav>

      {/* ── Phone Full Nested Navigation Drawer ── */}
      <Modal
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="Navigation"
        size="sm"
        zIndexClass="z-[310]"
      >
        <div className="space-y-1.5">
          {NAV_TREE.map((section) => {
            const active = pathname === section.href;
            const hasKids = Boolean(section.children?.length);
            const isOpen = openAccordion === section.href;
            return (
              <div key={section.href} className="space-y-1">
                <div className="flex items-center gap-1">
                  <Link
                    href={section.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center gap-3 flex-1 h-12 px-3 rounded-xl text-base font-medium transition-colors [&>svg]:w-5 [&>svg]:h-5',
                      active ? 'bg-white/[0.08] text-white' : 'text-[#aeb8c9]'
                    )}
                  >
                    <span className={active ? 'text-[#14b8a6]' : ''}>{section.icon}</span>
                    <span>{section.label}</span>
                  </Link>
                  {hasKids && (
                    <IconButton
                      icon={isOpen ? <ChevronDown /> : <ChevronRight />}
                      title={`Expand ${section.label}`}
                      size="sm"
                      onClick={() => setOpenAccordion(isOpen ? '' : section.href)}
                    />
                  )}
                </div>

                {hasKids && isOpen && (
                  <div className="ml-6 pl-3 border-l border-white/[0.08] grid grid-cols-2 gap-1.5 py-1">
                    {section.children!.map((sub) => {
                      const subActive = isSubActive(section, sub);
                      const subCount = subBadgeCount(section.href, sub.href);
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            'flex items-center justify-between gap-2 h-10 px-3 rounded-lg text-sm font-medium',
                            subActive ? 'bg-[#14b8a6]/16 text-[#5eead4]' : 'bg-white/[0.03] text-[#aeb8c9]'
                          )}
                        >
                          <span className="flex items-center gap-2 min-w-0 [&>svg]:w-4 [&>svg]:h-4 [&>svg]:shrink-0">
                            {sub.icon}
                            <span className="truncate">{sub.label}</span>
                          </span>
                          {subCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#14b8a6]/25 text-[#5eead4] text-xs font-semibold tabular-nums inline-flex items-center justify-center shrink-0">
                              {subCount}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          <div className="pt-3 border-t border-white/[0.07] text-center text-xs font-mono text-[#657185]">
            Schedulearr v{version}
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#090a0d]">{children}</div>}>
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}

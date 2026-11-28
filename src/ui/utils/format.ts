import { formatDistanceToNow } from 'date-fns';

export function formatBytes(bytes: number | undefined | null, decimals = 1): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(k)));
  const val = n / Math.pow(k, i);
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(decimals)} ${units[i]}`;
}

export function formatSpeed(bytesPerSec: number | undefined | null): string {
  const n = Number(bytesPerSec || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B/s';
  return `${formatBytes(n)}/s`;
}

export function formatClock(seconds: number | undefined | null): string {
  const s = Math.max(0, Math.floor(Number(seconds || 0)));
  if (!Number.isFinite(s)) return '0:00';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationHuman(seconds: number | undefined | null): string {
  const s = Math.max(0, Math.floor(Number(seconds || 0)));
  if (!Number.isFinite(s) || s <= 0) return '0m';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  if (mins > 0) return `${mins}m`;
  return `${secs}s`;
}

export function formatHoursFromMs(ms: number | undefined | null): string {
  const h = Number(ms || 0) / 3_600_000;
  if (!Number.isFinite(h) || h <= 0) return '0.0h';
  return h >= 100 ? `${Math.round(h)}h` : `${h.toFixed(1)}h`;
}

export function safeDate(input: string | number | Date | undefined | null): Date | null {
  if (!input) return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  if (typeof input === 'number') {
    const ms = input < 1e12 ? input * 1000 : input;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(input).trim();
  if (!s) return null;
  // XMLTV YYYYMMDDHHmmss +ZZZZ
  const xmltv = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-]\d{4}))?/);
  if (xmltv) {
    const [, y, mo, da, h, mi, se, tz] = xmltv;
    const tzIso = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
    const d = new Date(`${y}-${mo}-${da}T${h}:${mi}:${se}${tzIso}`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatRelative(input: string | number | Date | undefined | null): string {
  const d = safeDate(input);
  if (!d) return '';
  try {
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return '';
  }
}

export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function semverCompare(a: string | undefined | null, b: string | undefined | null): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

export function proxyImageUrl(url: string | undefined | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return `/api/proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function escapeHtml(str: string | undefined | null): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for HTTP LAN/Tailscale origins
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

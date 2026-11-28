import type { Metadata, Viewport } from 'next';
import './globals.css';
import '@/lib/scheduler';
import { Toaster } from 'sonner';
import { PlayerProvider } from '@/ui/player/PlayerContext';
import { AppShell } from '@/ui/shell/AppShell';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#090a0d',
};

export const metadata: Metadata = {
  title: 'Schedulearr',
  description: 'Media scheduling, theater, and library suite',
  icons: {
    icon: [{ url: '/icon.png', href: '/icon.png', type: 'image/png' }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script src="https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1" async />
      </head>
      <body className="min-h-dvh bg-[#090a0d] text-[#f2f4f8] font-sans selection:bg-[#14b8a6]/30">
        <PlayerProvider>
          <AppShell>{children}</AppShell>
        </PlayerProvider>
        <Toaster
          position="top-right"
          theme="dark"
          closeButton
          richColors
          toastOptions={{
            style: {
              background: '#11141a',
              border: '1px solid rgba(255,255,255,0.1)',
              color: '#f2f4f8',
              fontSize: '0.95rem',
            },
          }}
        />
      </body>
    </html>
  );
}

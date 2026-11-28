import type { Metadata } from 'next';
import './globals.css';
import '@/lib/scheduler';
import { Toaster } from 'sonner';
import { PlayerProvider } from '@/ui/player/PlayerContext';
import { AppShell } from '@/ui/shell/AppShell';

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
      <body className="min-h-dvh bg-[#0b0d10] text-[#f4f6f9] font-sans selection:bg-[#14b8a6]/30">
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
              background: '#13171e',
              border: '1px solid #2b3444',
              color: '#f4f6f9',
              fontSize: '0.95rem',
            },
          }}
        />
      </body>
    </html>
  );
}

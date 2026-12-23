import type { Metadata, Viewport } from 'next';
import { PwaRegistrar } from '@/components/PwaRegistrar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Meridian Library | My Ebook Reader',
  description: 'Curated digital library for reading and AI audiobook listening.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'My Ebook Reader',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0f172a',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans selection:bg-amber-200 selection:text-slate-900">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}

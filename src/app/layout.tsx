import { Analytics } from '@vercel/analytics/next';
import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { MotionProvider } from '@/components/MotionProvider';
import { PwaRegistrar } from '@/components/PwaRegistrar';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://jamfree.vercel.app'),
  title: 'JamFree — Live Kampala Traffic Map, Jam Alerts & Clear Bypass Routes',
  description:
    'Check live Kampala traffic jams, clear bypass roads, and real-time travel times across Entebbe Rd, Jinja Rd, Northern Bypass, Bombo Rd, and Rubaga. Install JamFree on Android & iPhone.',
  keywords: [
    'JamFree',
    'Kampala traffic',
    'live traffic Kampala',
    'Uganda traffic map',
    'Kampala bypass routes',
    'Entebbe road traffic',
    'Northern bypass traffic',
  ],
  alternates: {
    canonical: 'https://jamfree.vercel.app',
  },
  openGraph: {
    title: 'JamFree — Live Kampala Traffic Map & Clear Bypass Routes',
    description:
      'Check live Kampala traffic jams, clear bypass roads, and travel times before you move.',
    url: 'https://jamfree.vercel.app/',
    siteName: 'JamFree',
    type: 'website',
    images: [
      {
        url: 'https://jamfree.vercel.app/logo.png',
        width: 512,
        height: 512,
        alt: 'JamFree Kampala Live Traffic',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'JamFree — Live Kampala Traffic Map',
    description:
      'Check live Kampala traffic jams & clear bypass routes before you move.',
    images: ['https://jamfree.vercel.app/logo.png'],
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'JamFree',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/icons/icon-192x192.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0A0F1C',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      style={{ backgroundColor: '#0A0F1C' }}
      className={`${geistSans.variable} ${geistMono.variable} dark h-full bg-[#0A0F1C] antialiased`}
    >
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <link
          rel="preconnect"
          href="https://tiles.openfreemap.org"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://tiles.openfreemap.org" />
      </head>
      <body
        style={{ backgroundColor: '#0A0F1C' }}
        className="h-full min-h-[100dvh] overflow-hidden bg-[#0A0F1C] text-[#f3f4f6]"
      >
        <MotionProvider>
          <PwaRegistrar />
          {children}
        </MotionProvider>
        <Analytics />
      </body>
    </html>
  );
}

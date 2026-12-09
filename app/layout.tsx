import type { Metadata, Viewport } from 'next';
import { fontHosts, fontStylesheet } from './fonts';
import './index.css';

export const metadata: Metadata = {
  title: 'SplitSmart P2P — Live Euro & USD Receipt Splitter',
  description: 'Split a shared receipt in real time with friends.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4f46e5',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href={fontHosts.stylesheet} />
        <link rel="preconnect" href={fontHosts.files} crossOrigin="anonymous" />
        {/* The root layout wraps every route, so the font loads on all pages. The rule targets the Pages Router. */}
        {/* oxlint-disable-next-line nextjs/no-page-custom-font */}
        <link href={fontStylesheet} rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}

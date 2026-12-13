import type { Metadata, Viewport } from 'next';
import { fontHosts, fontStylesheet } from './fonts';
import './index.css';

export const metadata: Metadata = {
  title: 'SplitSmart — split the bill at the table',
  description: 'Split a shared receipt in real time with friends.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4f46e5',
  // The on-screen keyboard shrinks the page rather than covering it, where the browser lets it,
  // such as Chrome on Android. A sheet as tall as the screen then ends above the keyboard, so the
  // field being typed in stays in sight.
  interactiveWidget: 'resizes-content',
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

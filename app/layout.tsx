import type { Metadata, Viewport } from 'next';

import './packagedFonts';

import './index.css';

export const metadata: Metadata = {
  title: 'SplitSmart — split the bill at the table',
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
      <body>{children}</body>
    </html>
  );
}

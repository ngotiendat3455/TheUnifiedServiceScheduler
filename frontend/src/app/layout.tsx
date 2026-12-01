import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { GlobalPersonaTopBar } from '@/components/layout/GlobalPersonaTopBar';
import { I18nProvider } from '@/context/i18n';
import { serverBackendFetch } from '@/lib/server-api';
import { UserProfile } from '@/types/scheduler';

export const dynamic = 'force-dynamic';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Keyloop Unified Service Scheduler',
  description:
    'Deterministic Automotive Service Scheduling & Conversational AI Operations Console',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const meResult = await serverBackendFetch<UserProfile>('/auth/me', {
    requireAuth: true,
  });
  const currentUser = meResult.success ? meResult.data : null;

  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} min-h-screen bg-background text-foreground antialiased`}
      >
        <I18nProvider>
          <GlobalPersonaTopBar currentUser={currentUser} />
          <main className="mx-auto max-w-[1440px] px-4 py-5">{children}</main>
        </I18nProvider>
      </body>
    </html>
  );
}

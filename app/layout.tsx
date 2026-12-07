import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';
import BottomNav from '../components/BottomNav';
import QupiyaHeader from '../components/QupiyaLogo';
import FestiveDecor from '../components/FestiveDecor';
import { LanguageProvider } from '../components/LanguageProvider';

const manrope = Manrope({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  title: 'Qupiya Santa — Құпия Санта • Secret Santa',
  description: 'Уютный Тайный Санта для онлайн-игр и офлайн-круга',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body className={`${manrope.className} festive-bg text-stone-900 antialiased pb-24 relative min-h-screen`}>
        <LanguageProvider>
          <FestiveDecor />
          <QupiyaHeader />
          <div className="relative z-10">{children}</div>
          <BottomNav />
        </LanguageProvider>
      </body>
    </html>
  );
}
'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gift, MessageCircle, ListChecks, Lightbulb, User } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import { TranslationKey } from '../lib/i18n';

const NAV_ITEMS: { href: string; labelKey: TranslationKey; icon: any }[] = [
  { href: '/', labelKey: 'navGames', icon: Gift },
  { href: '/chats', labelKey: 'navChats', icon: MessageCircle },
  { href: '/wishlist', labelKey: 'navWishlist', icon: ListChecks },
  { href: '/tips', labelKey: 'navTips', icon: Lightbulb },
  { href: '/profile', labelKey: 'navProfile', icon: User },
];

export default function BottomNav() {
  const pathname = usePathname();
  const { t } = useLanguage();

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 px-3 md:px-6 pb-[max(0.65rem,env(safe-area-inset-bottom))] md:pb-4 pt-1.5 pointer-events-none">
      <div className="max-w-md md:max-w-2xl mx-auto pointer-events-auto bg-white/92 backdrop-blur-md border border-amber-900/10 shadow-[0_8px_30px_rgba(28,25,23,0.1)] rounded-3xl grid grid-cols-5 p-1.5 gap-1">
        {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => {
          const isActive =
            href === '/'
              ? pathname === '/' || pathname.startsWith('/room/')
              : pathname === href || pathname.startsWith(`${href}/`);

          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col md:flex-row items-center justify-center py-2 md:py-2.5 px-1 md:px-3 rounded-2xl text-[10px] md:text-xs font-bold transition-all gap-0.5 md:gap-2 ${
                isActive
                  ? 'bg-gradient-to-b from-[#D93829] to-[#B92B1E] text-white shadow-sm shadow-red-900/20'
                  : 'text-stone-500 hover:text-stone-900 hover:bg-stone-100/80'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-amber-100' : 'text-stone-500'
                }`}
              />
              <span className="truncate max-w-full">{t(labelKey)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
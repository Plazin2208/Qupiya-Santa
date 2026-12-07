'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gift, MessageCircle, ListChecks, Lightbulb, User } from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Игры', icon: Gift },
  { href: '/chats', label: 'Чаты', icon: MessageCircle },
  { href: '/wishlist', label: 'Вишлист', icon: ListChecks },
  { href: '/tips', label: 'Лайфхаки', icon: Lightbulb },
  { href: '/profile', label: 'Профиль', icon: User },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-1.5 pointer-events-none">
      <div className="max-w-md mx-auto pointer-events-auto bg-white/90 backdrop-blur-md border border-amber-900/10 shadow-[0_8px_30px_rgba(28,25,23,0.08)] rounded-3xl grid grid-cols-5 p-1.5">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === '/'
              ? pathname === '/' || pathname.startsWith('/room/')
              : pathname === href || pathname.startsWith(`${href}/`);

          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center justify-center py-2 px-1 rounded-2xl text-[10px] font-bold transition-all ${
                isActive
                  ? 'bg-gradient-to-b from-[#D93829] to-[#B92B1E] text-white shadow-sm shadow-red-900/20'
                  : 'text-stone-500 hover:text-stone-900 hover:bg-stone-100/70'
              }`}
            >
              <Icon className={`w-4 h-4 mb-0.5 ${isActive ? 'text-amber-100' : 'text-stone-500'}`} />
              <span className="truncate max-w-full">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
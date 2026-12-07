'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage, LanguageSwitcher } from './LanguageProvider';

export default function QupiyaHeader() {
  const { t } = useLanguage();

  return (
    <header className="sticky top-0 z-30 bg-[#FAF6F0]/90 backdrop-blur-md border-b border-amber-900/10">
      <div className="max-w-md mx-auto px-4 py-2.5 flex items-center justify-between gap-2 relative">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="relative w-10 h-10 rounded-2xl overflow-hidden border border-amber-900/15 shadow-sm bg-[#F5E8D3] shrink-0 flex items-center justify-center">
            <img
              src="/logo.jpg"
              alt=""
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="w-full h-full object-cover object-top scale-[1.35]"
            />
          </div>

          <div className="leading-none">
            <div className="flex items-center gap-1">
              <span className="font-extrabold text-base tracking-tight text-stone-900">
                Qupiya
              </span>
              <span className="font-extrabold text-base tracking-tight text-[#B92B1E]">
                Santa
              </span>
            </div>
            <p className="text-[11px] font-semibold text-[#154734] mt-0.5">
              {t('brandSub')} 🎄
            </p>
          </div>
        </Link>

        <LanguageSwitcher />
      </div>
    </header>
  );
}
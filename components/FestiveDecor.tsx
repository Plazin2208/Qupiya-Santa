'use client';

import React from 'react';

export default function FestiveDecor() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-20 select-none"
    >
      {/* Падающий снег */}
      <span className="animate-snow-1 absolute left-[8%] top-0 text-amber-500/40 text-sm">❄</span>
      <span className="animate-snow-2 absolute left-[28%] top-0 text-sky-600/25 text-xs">❅</span>
      <span className="animate-snow-3 absolute left-[52%] top-0 text-emerald-700/25 text-xs">✦</span>
      <span className="animate-snow-1 absolute left-[74%] top-0 text-red-500/25 text-sm">❄</span>
      <span className="animate-snow-2 absolute left-[91%] top-0 text-amber-500/35 text-xs">❅</span>

      {/* Леденец */}
      <img
        src="/candy-cane.png"
        alt=""
        style={{ width: 44, height: 44 }}
        className="animate-sway-slow fixed top-[60px] left-1 md:top-20 md:left-6 md:w-20 md:h-20 object-contain drop-shadow-sm"
      />

      {/* Носок */}
      <img
        src="/sock-right.png"
        alt=""
        style={{ width: 44, height: 44 }}
        className="animate-sway-reverse fixed top-[60px] right-1 md:top-20 md:right-6 md:w-20 md:h-20 object-contain drop-shadow-sm"
      />

      {/* Имбирное печенье */}
      <img
        src="/cookie.png"
        alt=""
        style={{ width: 48, height: 48 }}
        className="fixed top-[52%] right-1 md:top-auto md:bottom-24 md:right-8 md:w-24 md:h-24 object-contain -rotate-12 drop-shadow-sm"
      />

      {/* Снеговик */}
      <img
        src="/snowman.png"
        alt=""
        style={{ width: 48, height: 48 }}
        className="fixed bottom-[86px] left-1 md:bottom-24 md:left-8 md:w-24 md:h-24 object-contain drop-shadow-sm"
      />
    </div>
  );
}
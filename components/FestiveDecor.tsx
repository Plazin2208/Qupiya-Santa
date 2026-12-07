'use client';

import React, { useEffect, useState } from 'react';

function useCleanSticker(src: string) {
  const [cleanUrl, setCleanUrl] = useState<string | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const isNeutralGrayOrWhite =
            Math.abs(r - g) < 12 &&
            Math.abs(g - b) < 12 &&
            Math.abs(r - b) < 12 &&
            r > 185;

          if (isNeutralGrayOrWhite) {
            data[i + 3] = 0;
          }
        }

        ctx.putImageData(imageData, 0, 0);
        setCleanUrl(canvas.toDataURL('image/png'));
      } catch {
        setCleanUrl(src);
      }
    };
  }, [src]);

  return cleanUrl;
}

export default function FestiveDecor() {
  const candy = useCleanSticker('/candy-cane.png');
  const sock = useCleanSticker('/sock-right.png');
  const cookie = useCleanSticker('/cookie.png');
  const snowman = useCleanSticker('/snowman.png');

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

      {/* Верхний левый край: Леденец */}
      {candy && (
        <img
          src={candy}
          alt=""
          className="animate-sway-slow fixed top-[58px] -left-1.5 md:top-20 md:left-6 w-9 h-9 md:w-20 md:h-20 object-contain drop-shadow-sm"
        />
      )}

      {/* Верхний правый край: Носок */}
      {sock && (
        <img
          src={sock}
          alt=""
          className="animate-sway-reverse fixed top-[58px] -right-1.5 md:top-20 md:right-6 w-9 h-9 md:w-20 md:h-20 object-contain drop-shadow-sm"
        />
      )}

      {/* Правый край: Имбирное печенье */}
      {cookie && (
        <img
          src={cookie}
          alt=""
          className="fixed top-[52%] -right-2 md:top-auto md:bottom-24 md:right-8 w-10 h-10 md:w-24 md:h-24 object-contain -rotate-12 drop-shadow-sm"
        />
      )}

      {/* Нижний левый край: Снеговик */}
      {snowman && (
        <img
          src={snowman}
          alt=""
          className="fixed bottom-[86px] -left-1.5 md:bottom-24 md:left-8 w-10 h-10 md:w-24 md:h-24 object-contain drop-shadow-sm"
        />
      )}
    </div>
  );
}
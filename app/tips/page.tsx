'use client';

import React, { useState } from 'react';
import { Gift, Sparkles, Package, PartyPopper } from 'lucide-react';

interface TipCard {
  id: string;
  category: 'wrapping' | 'ideas' | 'delivery';
  title: string;
  badge: string;
  description: string;
}

const TIPS: TipCard[] = [
  {
    id: 'wrap-1',
    category: 'wrapping',
    title: 'Коробка-маскировка',
    badge: 'Упаковка',
    description:
      'Положи подарок в коробку от крупы, чая или бытовой мелочи, аккуратно заклей и оберни. Интрига с первой секунды.',
  },
  {
    id: 'wrap-2',
    category: 'wrapping',
    title: 'Крафт + бечёвка + ветка или открытка',
    badge: 'Упаковка',
    description:
      'Плотная крафт-бумага, натуральный шпагат или лента и короткая записка с намёком выглядят уютно и дорого без лишних затрат.',
  },
  {
    id: 'wrap-3',
    category: 'wrapping',
    title: 'Вещи без формы (плед, худи, носки)',
    badge: 'Упаковка',
    description:
      'Сверни плотным рулоном или «конвертом», перевяжи лентой и вложи внутрь небольшой сюрприз-дополнение.',
  },
  {
    id: 'idea-1',
    category: 'ideas',
    title: 'Набор «Уютный вечер»',
    badge: 'Идеи',
    description:
      'Хороший чай или какао, любимые сладости подопечного и пара тёплых носков — универсальный вариант, который легко собрать под любой бюджет.',
  },
  {
    id: 'idea-2',
    category: 'ideas',
    title: 'Мини-квест по вишлисту',
    badge: 'Идеи',
    description:
      'Если в вишлисте несколько идей, собери микро-набор из двух небольших вещей вместо одной случайной.',
  },
  {
    id: 'deliv-1',
    category: 'delivery',
    title: 'Подсказка перед вручением',
    badge: 'Вручение',
    description:
      'Напиши в анонимном чате короткую загадку о подарке за пару часов до встречи, чтобы подогреть интерес.',
  },
  {
    id: 'deliv-2',
    category: 'delivery',
    title: 'Карточка с «правилами» подарка',
    badge: 'Вручение',
    description:
      'Приклей к подарку мини-стикер: «Открывать только дома», «С музыкальным сопровождением» или «Угадать до распаковки».',
  },
];

export default function TipsPage() {
  const [filter, setFilter] = useState<'all' | 'wrapping' | 'ideas' | 'delivery'>('all');

  const visibleTips = filter === 'all' ? TIPS : TIPS.filter((t) => t.category === filter);

  return (
    <main className="min-h-screen bg-[#F8F7F4] text-neutral-900 pb-24">
      <div className="max-w-md mx-auto px-4 pt-8 space-y-5">
        <header className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D93829] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Шпаргалка Санты</span>
          </div>
          <h1 className="text-2xl font-bold">Лайфхаки для подарков</h1>
          <p className="text-xs text-neutral-500">
            Как красиво завернуть подарок, подобрать идею и необычно вручить.
          </p>
        </header>

        <div className="grid grid-cols-4 gap-1 bg-white border border-neutral-200/80 p-1 rounded-2xl shadow-sm">
          {[
            { id: 'all', label: 'Все', icon: Gift },
            { id: 'wrapping', label: 'Упаковка', icon: Package },
            { id: 'ideas', label: 'Идеи', icon: Sparkles },
            { id: 'delivery', label: 'Вручение', icon: PartyPopper },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id as any)}
              className={`py-2 px-1 rounded-xl text-[11px] font-semibold flex flex-col items-center gap-1 transition ${
                filter === id
                  ? 'bg-[#D93829] text-white'
                  : 'text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {visibleTips.map((tip) => (
            <article
              key={tip.id}
              className="bg-white border border-neutral-200/80 rounded-2xl p-4 shadow-sm space-y-1.5"
            >
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-600">
                {tip.badge}
              </span>
              <h2 className="font-bold text-base">{tip.title}</h2>
              <p className="text-xs text-neutral-600 leading-relaxed">{tip.description}</p>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
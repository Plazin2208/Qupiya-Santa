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
    <main className="min-h-screen text-stone-900 pb-10">
      <div className="max-w-md md:max-w-4xl lg:max-w-5xl mx-auto px-4 md:px-6 pt-6 md:pt-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <header className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#D93829] uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Шпаргалка Санты</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold">Лайфхаки для подарков</h1>
            <p className="text-xs md:text-sm text-stone-500">
              Как красиво завернуть подарок, подобрать идею и необычно вручить.
            </p>
          </header>

          <div className="grid grid-cols-4 gap-1 bg-white/90 border border-amber-900/10 p-1 rounded-2xl shadow-sm md:w-[400px] shrink-0">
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
                className={`py-2 px-1.5 rounded-xl text-[11px] md:text-xs font-bold flex flex-col md:flex-row items-center justify-center gap-1 md:gap-1.5 transition ${
                  filter === id
                    ? 'bg-[#D93829] text-white shadow-sm'
                    : 'text-stone-600 hover:bg-stone-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTips.map((tip) => (
            <article
              key={tip.id}
              className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm hover:shadow-md transition space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200/70">
                  {tip.badge}
                </span>
                <h2 className="font-extrabold text-base md:text-lg text-stone-900">
                  {tip.title}
                </h2>
                <p className="text-xs md:text-sm text-stone-600 leading-relaxed">
                  {tip.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
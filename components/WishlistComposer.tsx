'use client';

import React, { useState } from 'react';
import { Plus, Sparkles, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface WishlistComposerProps {
  participantId: string;
  budgetKzt?: number | null;
  onAdded?: () => void;
}

export default function WishlistComposer({
  participantId,
  budgetKzt,
  onAdded,
}: WishlistComposerProps) {
  const [category, setCategory] = useState<'link' | 'manual' | 'tag'>('link');
  const [shareOrUrlInput, setShareOrUrlInput] = useState('');
  const [cleanUrl, setCleanUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [priceKzt, setPriceKzt] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [marketplace, setMarketplace] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [blockedNotice, setBlockedNotice] = useState(false);
  const [fromCacheNotice, setFromCacheNotice] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleParseShareOrLink(rawValue: string) {
    const trimmed = rawValue.trim();
    if (!trimmed) return;

    setParsing(true);
    setBlockedNotice(false);
    setFromCacheNotice(false);

    try {
      const res = await fetch('/api/parse-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: trimmed }),
      });

      if (!res.ok) {
        setBlockedNotice(true);
        return;
      }

      const data = await res.json();
      if (data.clean_url) setCleanUrl(data.clean_url);
      if (data.marketplace) setMarketplace(data.marketplace);
      if (data.image_url) setImageUrl(data.image_url);
      if (data.cached) setFromCacheNotice(true);

      if (data.title && !title.trim()) {
        setTitle(data.title);
      }
      if (typeof data.price_kzt === 'number' && data.price_kzt > 0 && !priceKzt) {
        setPriceKzt(String(data.price_kzt));
      }

      if (data.clean_url && !data.parsed) {
        setBlockedNotice(true);
      }
    } catch {
      setBlockedNotice(true);
    } finally {
      setParsing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    setSaving(true);
    try {
      const numericPrice = category !== 'tag' && priceKzt ? parseInt(priceKzt, 10) : null;
      const finalUrl = category === 'link' ? cleanUrl || shareOrUrlInput.trim() || null : null;

      const { error } = await supabase.from('wishlist_items').insert({
        participant_id: participantId,
        item_type: category,
        title: title.trim(),
        url: finalUrl,
        image_url: category === 'link' ? imageUrl : null,
        price_kzt: numericPrice,
        marketplace: category === 'link' ? marketplace : null,
      });

      if (error) throw error;

      setShareOrUrlInput('');
      setCleanUrl(null);
      setTitle('');
      setPriceKzt('');
      setImageUrl(null);
      setMarketplace(null);
      setBlockedNotice(false);
      setFromCacheNotice(false);
      onAdded?.();
    } catch (err: any) {
      alert('Ошибка добавления желания: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  const parsedPriceNum = priceKzt ? parseInt(priceKzt, 10) : 0;
  const isOverBudget =
    Boolean(budgetKzt) && category !== 'tag' && parsedPriceNum > (budgetKzt as number);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="grid grid-cols-3 gap-1.5 bg-stone-100 p-1 rounded-2xl flex-1">
          {[
            { id: 'link', label: 'Ссылка / «Поделиться»' },
            { id: 'manual', label: 'Вручную в ₸' },
            { id: 'tag', label: 'Тег / интерес' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id as any)}
              className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition ${
                category === tab.id
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {parsing && (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#154734] bg-emerald-50 border border-emerald-200/70 px-3 py-2 rounded-2xl">
          <Sparkles className="w-3.5 h-3.5 animate-spin" />
          <span>Читаем карточку товара для Казахстана...</span>
        </div>
      )}

      {!parsing && fromCacheNotice && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#154734] bg-emerald-50/70 px-3 py-1.5 rounded-xl">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Данные подтянуты из кэша ({marketplace || 'КЗ'})</span>
        </div>
      )}

      {!parsing && blockedNotice && (
        <div className="flex items-start gap-2 text-xs text-amber-950 bg-amber-50 border border-amber-300/80 px-3.5 py-2.5 rounded-2xl">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Маркетплейс закрыл автоматический запрос — ссылка сохранена, просто впиши название и
            цену в тенге (₸) вручную.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2.5">
        {category === 'link' && (
          <textarea
            rows={2}
            placeholder="Вставь ссылку или весь текст из «Поделиться» (Kaspi.kz, Wildberries.kz, Ozon.kz)..."
            value={shareOrUrlInput}
            onChange={(e) => setShareOrUrlInput(e.target.value)}
            onBlur={(e) => handleParseShareOrLink(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm resize-none"
          />
        )}

        <input
          type="text"
          required
          placeholder={
            category === 'tag'
              ? 'Например: термокружка, книги, настолки, уход'
              : 'Название подарка (например: Беспроводные наушники)'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
        />

        <div className="flex gap-2">
          {category !== 'tag' && (
            <input
              type="number"
              min={0}
              step={50}
              placeholder="Цена в ₸"
              value={priceKzt}
              onChange={(e) => setPriceKzt(e.target.value)}
              className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
            />
          )}
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="bg-[#154734] hover:bg-[#103829] disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Сохраняем...' : 'Добавить'}</span>
          </button>
        </div>

        {isOverBudget && budgetKzt && (
          <p className="text-[11px] font-bold text-amber-800 flex items-center gap-1 px-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Цена выше лимита комнаты ({budgetKzt.toLocaleString('ru-RU')} ₸) — Санта увидит
              пометку.
            </span>
          </p>
        )}
      </form>
    </div>
  );
}
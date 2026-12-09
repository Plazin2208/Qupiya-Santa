'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ListChecks,
  Plus,
  Trash2,
  Sparkles,
  Tag,
  X,
  ExternalLink,
  Send,
  Check,
  ArrowUpRight,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../../lib/supabase';

interface RoomBrief {
  id: string;
  invite_code: string;
  title: string;
  participantId: string;
}

interface GlobalWishItem {
  id: string;
  participant_id: string;
  room_id: string;
  room_title: string;
  invite_code: string;
  item_type?: 'link' | 'manual' | 'tag';
  title: string;
  url: string | null;
  image_url: string | null;
  price_kzt: number | null;
  marketplace: string | null;
}

export default function GlobalWishlistPage() {
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<RoomBrief[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [items, setItems] = useState<GlobalWishItem[]>([]);
  const [roomFilter, setRoomFilter] = useState<string>('all');

  const [wishCategory, setWishCategory] = useState<'link' | 'manual' | 'tag'>('link');
  const [wishUrl, setWishUrl] = useState('');
  const [wishTitle, setWishTitle] = useState('');
  const [wishPrice, setWishPrice] = useState('');
  const [wishImage, setWishImage] = useState<string | null>(null);
  const [wishMarketplace, setWishMarketplace] = useState<string | null>(null);
  const [parsingLink, setParsingLink] = useState(false);
  const [adding, setAdding] = useState(false);

  const [copyTargetRoomId, setCopyTargetRoomId] = useState<string>('');
  const [copiedWishId, setCopiedWishId] = useState<string | null>(null);

  const loadWishlistData = useCallback(async () => {
    setLoading(true);
    const deviceToken = getOrCreateDeviceToken();

    const { data: user } = await supabase
      .from('users')
      .select('id')
      .eq('device_token', deviceToken)
      .maybeSingle();

    if (!user) {
      setRooms([]);
      setItems([]);
      setLoading(false);
      return;
    }

    const { data: myParts } = await supabase
      .from('participants')
      .select('id, room_id')
      .eq('user_id', user.id);

    if (!myParts || myParts.length === 0) {
      setRooms([]);
      setItems([]);
      setLoading(false);
      return;
    }

    const roomIds = Array.from(new Set(myParts.map((p) => p.room_id)));
    const partIds = myParts.map((p) => p.id);

    const [{ data: roomsData }, { data: wishData }] = await Promise.all([
      supabase.from('rooms').select('id, invite_code, title').in('id', roomIds),
      supabase
        .from('wishlist_items')
        .select('*')
        .in('participant_id', partIds)
        .order('created_at', { ascending: false }),
    ]);

    const roomById = new Map<string, { id: string; invite_code: string; title: string }>();
    for (const r of roomsData || []) {
      roomById.set(r.id, r);
    }

    const partToRoom = new Map<string, string>();
    for (const p of myParts) {
      partToRoom.set(p.id, p.room_id);
    }

    const briefs: RoomBrief[] = [];
    for (const p of myParts) {
      const r = roomById.get(p.room_id);
      if (r) {
        briefs.push({
          id: r.id,
          invite_code: r.invite_code,
          title: r.title,
          participantId: p.id,
        });
      }
    }

    setRooms(briefs);
    setSelectedRoomId((prev) => prev || briefs[0]?.id || '');
    setCopyTargetRoomId((prev) => prev || briefs[0]?.id || '');

    const enriched: GlobalWishItem[] = (wishData || []).map((w: any) => {
      const rId = partToRoom.get(w.participant_id) || '';
      const rInfo = roomById.get(rId);
      return {
        ...w,
        room_id: rId,
        room_title: rInfo?.title || 'Комната',
        invite_code: rInfo?.invite_code || '',
      };
    });

    setItems(enriched);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadWishlistData();
  }, [loadWishlistData]);

  async function handleUrlBlurOrParse(urlValue: string) {
    const trimmed = urlValue.trim();
    if (!trimmed || !trimmed.startsWith('http')) return;
    setParsingLink(true);
    try {
      const res = await fetch('/api/parse-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.title && !wishTitle.trim()) setWishTitle(data.title);
        if (data.price_kzt && !wishPrice) setWishPrice(String(data.price_kzt));
        if (data.image_url) setWishImage(data.image_url);
        if (data.marketplace) setWishMarketplace(data.marketplace);
      }
    } catch {
      // Игнорируем ошибку парсинга
    } finally {
      setParsingLink(false);
    }
  }

  async function handleAddWish(e: React.FormEvent) {
    e.preventDefault();
    if (!wishTitle.trim() || !selectedRoomId) return;
    const roomBrief = rooms.find((r) => r.id === selectedRoomId);
    if (!roomBrief) return;

    setAdding(true);
    try {
      const itemType = wishCategory === 'link' && wishUrl.trim() ? 'link' : wishCategory;
      const { error } = await supabase.from('wishlist_items').insert({
        participant_id: roomBrief.participantId,
        item_type: itemType,
        title: wishTitle.trim(),
        url: wishCategory === 'link' ? wishUrl.trim() || null : null,
        image_url: wishCategory === 'link' ? wishImage : null,
        price_kzt: wishCategory !== 'tag' && wishPrice ? parseInt(wishPrice, 10) : null,
        marketplace: wishCategory === 'link' ? wishMarketplace : null,
      });

      if (error) throw error;
      setWishTitle('');
      setWishPrice('');
      setWishUrl('');
      setWishImage(null);
      setWishMarketplace(null);
      await loadWishlistData();
    } catch (err: any) {
      alert('Ошибка добавления: ' + err.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteWish(id: string) {
    await supabase.from('wishlist_items').delete().eq('id', id);
    await loadWishlistData();
  }

  async function handleCopyToRoom(item: GlobalWishItem) {
    const targetBrief = rooms.find((r) => r.id === copyTargetRoomId);
    if (!targetBrief) return;

    const { error } = await supabase.from('wishlist_items').insert({
      participant_id: targetBrief.participantId,
      item_type: item.item_type || (item.url ? 'link' : 'manual'),
      title: item.title,
      url: item.url,
      image_url: item.image_url,
      price_kzt: item.price_kzt,
      marketplace: item.marketplace,
    });

    if (!error) {
      setCopiedWishId(item.id);
      setTimeout(() => setCopiedWishId(null), 1800);
      await loadWishlistData();
    }
  }

  const visibleItems =
    roomFilter === 'all' ? items : items.filter((i) => i.room_id === roomFilter);

  const linkItems = visibleItems.filter((i) => i.item_type === 'link' || (!i.item_type && i.url));
  const tagItems = visibleItems.filter((i) => i.item_type === 'tag');
  const manualItems = visibleItems.filter(
    (i) => i.item_type === 'manual' || (!i.item_type && !i.url)
  );

  return (
    <main className="min-h-screen px-4 md:px-6 pt-6 md:pt-8 pb-10">
      <div className="max-w-md md:max-w-4xl lg:max-w-6xl mx-auto space-y-5">
        <header className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#D93829] uppercase tracking-wider">
            <ListChecks className="w-3.5 h-3.5" />
            <span>Мои желания</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-stone-900">Вишлист</h1>
          <p className="text-xs md:text-sm text-stone-500">
            Управляй подарками во всех комнатах и подтягивай идеи с Kaspi, WB и Ozon.
          </p>
        </header>

        {loading ? (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-10 text-center text-xs md:text-sm text-stone-400">
            Загружаем вишлист...
          </div>
        ) : rooms.length === 0 ? (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-8 md:p-12 text-center space-y-3 shadow-sm">
            <p className="font-bold text-base text-stone-800">Пока нет комнат для вишлиста</p>
            <p className="text-xs md:text-sm text-stone-500 max-w-md mx-auto">
              Создай комнату или войди по ссылке приглашения, чтобы добавить желания.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs md:text-sm font-bold text-[#D93829] hover:underline"
            >
              <span>Перейти к играм</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
            {/* Левая колонка: форма добавления + фильтры */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
              <section className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-extrabold text-base md:text-lg">Добавить желание</h2>
                  {parsingLink && (
                    <span className="text-[11px] font-semibold text-[#D93829] flex items-center gap-1">
                      <Sparkles className="w-3 h-3 animate-spin" />
                      <span>Читаем ссылку...</span>
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                    В какую комнату добавить
                  </label>
                  <select
                    value={selectedRoomId}
                    onChange={(e) => setSelectedRoomId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-xs bg-stone-50/60 font-bold"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} ({r.invite_code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-1.5 bg-stone-100 p-1 rounded-2xl">
                  {[
                    { id: 'link', label: 'Ссылка / товар' },
                    { id: 'manual', label: 'Идея вручную' },
                    { id: 'tag', label: 'Тег / интерес' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setWishCategory(cat.id as any)}
                      className={`py-1.5 px-2 rounded-xl text-xs font-bold transition ${
                        wishCategory === cat.id
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAddWish} className="space-y-2.5">
                  {wishCategory === 'link' && (
                    <input
                      type="url"
                      placeholder="Ссылка с Kaspi / WB / Ozon"
                      value={wishUrl}
                      onChange={(e) => setWishUrl(e.target.value)}
                      onBlur={(e) => handleUrlBlurOrParse(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                    />
                  )}

                  <input
                    type="text"
                    required
                    placeholder={
                      wishCategory === 'tag'
                        ? 'Например: сладкое, книги, киберспорт'
                        : 'Название подарка'
                    }
                    value={wishTitle}
                    onChange={(e) => setWishTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                  />

                  <div className="flex gap-2">
                    {wishCategory !== 'tag' && (
                      <input
                        type="number"
                        placeholder="Цена в ₸"
                        value={wishPrice}
                        onChange={(e) => setWishPrice(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={adding}
                      className="bg-[#154734] hover:bg-[#103829] text-white font-bold px-4 py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{adding ? 'Сохраняем...' : 'Добавить'}</span>
                    </button>
                  </div>
                </form>
              </section>

              <section className="bg-white border border-amber-900/10 rounded-3xl p-4 md:p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-700">Показать желания:</span>
                  <select
                    value={roomFilter}
                    onChange={(e) => setRoomFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-stone-200 text-xs bg-stone-50 font-bold"
                  >
                    <option value="all">Все комнаты ({items.length})</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>

                {rooms.length > 1 && items.length > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 text-xs">
                    <span className="text-stone-500">Копировать в комнату:</span>
                    <select
                      value={copyTargetRoomId}
                      onChange={(e) => setCopyTargetRoomId(e.target.value)}
                      className="px-2.5 py-1 rounded-xl border border-stone-200 text-xs bg-white font-bold"
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </section>
            </div>

            {/* Правая колонка: список желаний */}
            <div className="lg:col-span-7">
              {visibleItems.length === 0 ? (
                <div className="bg-white border border-amber-900/10 rounded-3xl p-8 text-center text-xs md:text-sm text-stone-400">
                  В выбранной комнате пока нет желаний.
                </div>
              ) : (
                <section className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-5">
                  {linkItems.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Ссылки и маркетплейсы
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {linkItems.map((item) => (
                          <div
                            key={item.id}
                            className="p-3.5 rounded-2xl bg-stone-50/80 border border-stone-200/80 space-y-2 flex flex-col justify-between"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {item.image_url && (
                                  <img
                                    src={item.image_url}
                                    alt={item.title}
                                    className="w-11 h-11 rounded-xl object-cover bg-white border border-stone-200 shrink-0"
                                  />
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-extrabold text-stone-900 truncate">
                                    {item.title}
                                  </p>
                                  <p className="text-[11px] text-stone-500 mt-0.5">
                                    <span className="font-bold text-[#154734]">
                                      {item.room_title}
                                    </span>
                                    {item.marketplace ? ` • ${item.marketplace}` : ''}
                                    {item.price_kzt
                                      ? ` • ${item.price_kzt.toLocaleString('ru-RU')} ₸`
                                      : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {item.url && (
                                  <a
                                    href={item.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-1.5 text-stone-500 hover:text-[#D93829]"
                                    title="Открыть ссылку"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteWish(item.id)}
                                  className="p-1.5 text-stone-400 hover:text-red-600"
                                  title="Удалить"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {rooms.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleCopyToRoom(item)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#154734] hover:underline pt-1"
                              >
                                {copiedWishId === item.id ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Скопировано</span>
                                  </>
                                ) : (
                                  <>
                                    <Send className="w-3 h-3" />
                                    <span>Скопировать в выбранную комнату</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {manualItems.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Идеи подарков
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {manualItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-xs bg-stone-50 px-3.5 py-3 rounded-2xl border border-stone-200/80"
                          >
                            <div className="min-w-0">
                              <p className="font-bold truncate">{item.title}</p>
                              <p className="text-[11px] text-stone-500">
                                {item.room_title}
                                {item.price_kzt
                                  ? ` • ${item.price_kzt.toLocaleString('ru-RU')} ₸`
                                  : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteWish(item.id)}
                              className="text-stone-400 hover:text-red-600 p-1 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {tagItems.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Теги и интересы
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {tagItems.map((item) => (
                          <span
                            key={item.id}
                            className="inline-flex items-center gap-1 text-xs bg-amber-50 text-amber-900 border border-amber-200/70 px-3 py-1 rounded-full font-bold"
                          >
                            <Tag className="w-3 h-3 text-amber-600" />
                            <span>{item.title}</span>
                            <span className="text-[10px] text-amber-700/70">
                              ({item.room_title})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteWish(item.id)}
                              className="text-amber-500 hover:text-red-600 ml-0.5"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
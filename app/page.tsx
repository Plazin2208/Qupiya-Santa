'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Gift,
  Plus,
  Users,
  Smartphone,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  FileCheck2,
  Trash2,
  ListPlus,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../lib/supabase';
import { syncAuthSessionWithUserProfile } from '../lib/authSync';

interface RoomItem {
  id: string;
  invite_code: string;
  title: string;
  budget_kzt: number | null;
  mode: string;
  custom_pairs_source?: 'organizer' | 'self_pick' | null;
  status: string;
}

type GameMode = 'offline_hybrid' | 'online' | 'custom_pairs';
type CustomPairsSource = 'organizer' | 'self_pick';

function extractInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/room\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) return match[1];
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
}

export default function HomePage() {
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [inviteInput, setInviteInput] = useState('');

  // Базовые поля формы создания
  const [title, setTitle] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [budget, setBudget] = useState('5000');
  const [mode, setMode] = useState<GameMode>('offline_hybrid');
  const [transitionToOnline, setTransitionToOnline] = useState(true);
  const [requirePin, setRequirePin] = useState(false);

  // Поля для режима «Пары из жизни» (custom_pairs)
  const [customSource, setCustomSource] = useState<CustomPairsSource>('organizer');
  const [organizerParticipates, setOrganizerParticipates] = useState(true);
  const [customParticipants, setCustomParticipants] = useState<string[]>([]);
  const [singleNameInput, setSingleNameInput] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  // Карта связок для Варианта А: giverName -> receiverName
  const [pairMap, setPairMap] = useState<Record<string, string>>({});

  const [creating, setCreating] = useState(false);

  const loadMyGames = useCallback(async () => {
    setLoading(true);
    try {
      const syncedUser = await syncAuthSessionWithUserProfile().catch(() => null);
      const deviceToken = getOrCreateDeviceToken();

      let user = syncedUser;
      if (!user) {
        const { data: byDevice } = await supabase
          .from('users')
          .select('id, display_name')
          .eq('device_token', deviceToken)
          .maybeSingle();
        user = byDevice || null;
      }

      if (user) {
        setOrganizerName((prev) => prev || user.display_name || '');
        const { data: participations } = await supabase
          .from('participants')
          .select('room_id, rooms(*)')
          .eq('user_id', user.id);

        const userRooms = (participations || [])
          .map((p: any) => p.rooms)
          .filter(Boolean) as RoomItem[];
        setRooms(userRooms);
      } else {
        setRooms([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMyGames();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      loadMyGames();
    });
    return () => subscription.unsubscribe();
  }, [loadMyGames]);

  // Итоговый список имён для режима «Пары из жизни»
  const effectiveCustomNames = React.useMemo(() => {
    const cleanOrg = organizerName.trim();
    const list = [...customParticipants];
    if (organizerParticipates && cleanOrg && !list.includes(cleanOrg)) {
      return [cleanOrg, ...list];
    }
    return list;
  }, [customParticipants, organizerParticipates, organizerName]);

  function handleAddSingleCustomName() {
    const clean = singleNameInput.trim();
    if (!clean) return;
    if (effectiveCustomNames.includes(clean)) {
      alert('Такое имя уже есть в списке.');
      return;
    }
    setCustomParticipants((prev) => [...prev, clean]);
    setSingleNameInput('');
  }

  function handleAddBulkCustomNames() {
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const merged = [...customParticipants];
    const cleanOrg = organizerName.trim();
    for (const name of lines) {
      if (name === cleanOrg && organizerParticipates) continue;
      if (!merged.includes(name)) {
        merged.push(name);
      }
    }
    setCustomParticipants(merged);
    setBulkText('');
    setBulkMode(false);
  }

  function handleRemoveCustomName(nameToRemove: string) {
    setCustomParticipants((prev) => prev.filter((n) => n !== nameToRemove));
    setPairMap((prev) => {
      const next: Record<string, string> = {};
      for (const [giver, receiver] of Object.entries(prev)) {
        if (giver !== nameToRemove && receiver !== nameToRemove) {
          next[giver] = receiver;
        }
      }
      return next;
    });
  }

  function handleQuickJoin(e: React.FormEvent) {
    e.preventDefault();
    const code = extractInviteCode(inviteInput);
    if (!code) return;
    router.push(`/room/${code}`);
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !organizerName.trim()) return;

    // Валидация для режима «Пары из жизни»
    if (mode === 'custom_pairs') {
      if (effectiveCustomNames.length < 3) {
        alert('Добавьте минимум 3 участников для игры.');
        return;
      }
      if (customSource === 'organizer') {
        const allAssigned = effectiveCustomNames.every(
          (giver) => Boolean(pairMap[giver]) && pairMap[giver] !== giver
        );
        const uniqueReceivers = new Set(Object.values(pairMap).filter(Boolean));
        if (!allAssigned || uniqueReceivers.size !== effectiveCustomNames.length) {
          alert('Укажите для каждого участника уникального получателя подарка.');
          return;
        }
      }
    }

    setCreating(true);
    try {
      const syncedUser = await syncAuthSessionWithUserProfile(organizerName.trim()).catch(
        () => null
      );
      const deviceToken = getOrCreateDeviceToken();

      let user = syncedUser;
      if (!user) {
        const { data: existingUser } = await supabase
          .from('users')
          .select('*')
          .eq('device_token', deviceToken)
          .maybeSingle();
        user = existingUser || null;
      }

      if (!user) {
        const { data: newUser, error: userErr } = await supabase
          .from('users')
          .insert({
            device_token: deviceToken,
            display_name: organizerName.trim(),
          })
          .select()
          .single();
        if (userErr) throw userErr;
        user = newUser;
      }

      const inviteCode = Math.random().toString(36).substring(2, 8);
      const isCustom = mode === 'custom_pairs';

      // 1. Создаём комнату (для «Пар из жизни» статус сразу 'drawn')
      const { data: room, error: roomErr } = await supabase
        .from('rooms')
        .insert({
          invite_code: inviteCode,
          title: title.trim(),
          budget_kzt: budget ? parseInt(budget, 10) : null,
          mode,
          custom_pairs_source: isCustom ? customSource : null,
          transition_to_online: mode === 'offline_hybrid' ? transitionToOnline : true,
          require_pin: isCustom ? false : requirePin,
          status: isCustom ? 'drawn' : 'lobby',
          organizer_user_id: user.id,
        })
        .select()
        .single();

      if (roomErr) throw roomErr;

      if (!isCustom) {
        // Стандартный вход для Онлайн / Офлайн-круга
        const { error: partErr } = await supabase.from('participants').insert({
          room_id: room.id,
          user_id: user.id,
          name: organizerName.trim(),
          is_claimed: true,
          claimed_at: new Date().toISOString(),
        });
        if (partErr) throw partErr;
      } else {
        // Вставляем всех участников из списка «Пар из жизни»
        const cleanOrg = organizerName.trim();
        const rowsToInsert = effectiveCustomNames.map((name) => {
          const isOrgSelf = organizerParticipates && name === cleanOrg;
          return {
            room_id: room.id,
            user_id: isOrgSelf ? user.id : null,
            name,
            is_claimed: isOrgSelf,
            claimed_at: isOrgSelf ? new Date().toISOString() : null,
          };
        });

        const { data: insertedParts, error: partsErr } = await supabase
          .from('participants')
          .insert(rowsToInsert)
          .select();

        if (partsErr || !insertedParts) throw partsErr;

        // Если Вариант А (пары ввёл организатор) — сразу проставляем target_participant_id
        if (customSource === 'organizer') {
          const idByName = new Map<string, string>();
          for (const p of insertedParts) {
            idByName.set(p.name, p.id);
          }

          for (const giverName of effectiveCustomNames) {
            const giverId = idByName.get(giverName);
            const receiverId = idByName.get(pairMap[giverName]);
            if (giverId && receiverId) {
              const { error: updErr } = await supabase
                .from('participants')
                .update({ target_participant_id: receiverId })
                .eq('id', giverId);
              if (updErr) throw updErr;
            }
          }
        }
      }

      setShowCreate(false);
      setTitle('');
      setCustomParticipants([]);
      setPairMap({});
      router.push(`/room/${room.invite_code}`);
    } catch (err: any) {
      alert('Ошибка при создании: ' + err.message);
    } finally {
      setCreating(false);
    }
  }

  function formatModeLabel(r: RoomItem) {
    if (r.mode === 'custom_pairs') return 'Пары из жизни';
    if (r.mode === 'offline_hybrid') return 'Офлайн → Онлайн';
    return 'Онлайн';
  }

  // Занятые получатели в Варианте А (чтобы не выбрать одного человека дважды)
  const usedReceivers = new Set(Object.values(pairMap).filter(Boolean));

  return (
    <main className="min-h-screen bg-[#F8F7F4] text-neutral-900 pb-24">
      <div className="max-w-md mx-auto px-4 pt-8 space-y-6">
        {/* Шапка */}
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#D93829] flex items-center justify-center text-white shadow-sm shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight truncate">Qupiya Santa</h1>
              <p className="text-xs text-neutral-500 truncate">Тайный Санта онлайн и вживую</p>
            </div>
          </div>

          <button
            onClick={() => setShowCreate(!showCreate)}
            className="flex items-center gap-1.5 bg-[#D93829] hover:bg-[#c02f21] text-white text-sm font-medium px-4 py-2.5 rounded-xl transition shadow-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Создать</span>
          </button>
        </header>

        {/* Быстрый вход по коду или ссылке */}
        <form
          onSubmit={handleQuickJoin}
          className="bg-white border border-neutral-200/80 rounded-2xl p-3 shadow-sm flex gap-2"
        >
          <input
            type="text"
            placeholder="Код комнаты или ссылка-приглашение..."
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl bg-neutral-50 border border-neutral-200 text-xs focus:outline-none focus:border-[#D93829]"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition shrink-0"
          >
            Войти
          </button>
        </form>

        {/* Форма создания комнаты */}
        {showCreate && (
          <form
            onSubmit={handleCreateRoom}
            className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <h2 className="font-bold text-lg">Новая игра</h2>

            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Название группы или класса
              </label>
              <input
                type="text"
                required
                placeholder="Например: 9 А класс или Коллеги"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#D93829] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Твоё имя
                </label>
                <input
                  type="text"
                  required
                  placeholder="Алишер"
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#D93829] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Бюджет (₸)
                </label>
                <input
                  type="number"
                  placeholder="5000"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#D93829] text-sm"
                />
              </div>
            </div>

            {/* Выбор формата игры */}
            <div className="space-y-2 pt-1">
              <label className="block text-xs font-medium text-neutral-600">
                Как будем проводить жеребьёвку?
              </label>

              <button
                type="button"
                onClick={() => setMode('offline_hybrid')}
                className={`w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3 ${
                  mode === 'offline_hybrid'
                    ? 'border-[#D93829] bg-[#D93829]/5'
                    : 'border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <Smartphone className="w-5 h-5 text-[#D93829] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-sm">Офлайн-круг → Онлайн</div>
                  <div className="text-xs text-neutral-500 mt-0.5">
                    Передаём один телефон по кругу, а потом все заходят со своих телефонов
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('online')}
                className={`w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3 ${
                  mode === 'online'
                    ? 'border-[#D93829] bg-[#D93829]/5'
                    : 'border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <Users className="w-5 h-5 text-[#1E6F50] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-sm">Сразу онлайн по ссылке</div>
                  <div className="text-xs text-neutral-500 mt-0.5">
                    Кидаешь ссылку в чат — каждый сам заходит и записывает себя
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('custom_pairs')}
                className={`w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3 ${
                  mode === 'custom_pairs'
                    ? 'border-[#D93829] bg-[#D93829]/5'
                    : 'border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <FileCheck2 className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-sm">Пары из жизни (уже вытянули)</div>
                  <div className="text-xs text-neutral-500 mt-0.5">
                    Жеребьёвка уже прошла на бумажках — переносим пары для чата и вишлистов
                  </div>
                </div>
              </button>
            </div>

            {/* Настройки для офлайн-круга */}
            {mode === 'offline_hybrid' && (
              <div className="bg-neutral-50 p-3.5 rounded-xl space-y-2.5 border border-neutral-200/70">
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-medium text-neutral-700">
                    Перевести группу в онлайн после круга
                  </span>
                  <input
                    type="checkbox"
                    checked={transitionToOnline}
                    onChange={(e) => setTransitionToOnline(e.target.checked)}
                    className="accent-[#D93829] w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-medium text-neutral-700 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1E6F50]" />
                    Защита 4-значным ПИН-кодом при входе
                  </span>
                  <input
                    type="checkbox"
                    checked={requirePin}
                    onChange={(e) => setRequirePin(e.target.checked)}
                    className="accent-[#D93829] w-4 h-4"
                  />
                </label>
              </div>
            )}

            {/* Настройки для режима «Пары из жизни» */}
            {mode === 'custom_pairs' && (
              <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3.5 space-y-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-neutral-700">
                    Кто знает выпавшие пары?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomSource('organizer')}
                      className={`p-2.5 rounded-xl border text-left text-xs transition ${
                        customSource === 'organizer'
                          ? 'border-[#D93829] bg-white font-semibold text-neutral-900 shadow-xs'
                          : 'border-neutral-200 bg-white/60 text-neutral-600'
                      }`}
                    >
                      <div>Вариант А</div>
                      <div className="text-[11px] font-normal text-neutral-500 mt-0.5">
                        Я сам соединю кто кому дарит
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCustomSource('self_pick')}
                      className={`p-2.5 rounded-xl border text-left text-xs transition ${
                        customSource === 'self_pick'
                          ? 'border-[#D93829] bg-white font-semibold text-neutral-900 shadow-xs'
                          : 'border-neutral-200 bg-white/60 text-neutral-600'
                      }`}
                    >
                      <div>Вариант Б</div>
                      <div className="text-[11px] font-normal text-neutral-500 mt-0.5">
                        Каждый сам выберет свою бумажку
                      </div>
                    </button>
                  </div>
                </div>

                {/* Участвует ли сам организатор */}
                <label className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-xl border border-neutral-200/80 cursor-pointer">
                  <span className="font-medium text-neutral-700">
                    Я тоже участвую в обмене подарками
                  </span>
                  <input
                    type="checkbox"
                    checked={organizerParticipates}
                    onChange={(e) => setOrganizerParticipates(e.target.checked)}
                    className="accent-[#D93829] w-4 h-4"
                  />
                </label>

                {/* Добавление списка участников */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-700">
                      Участники ({effectiveCustomNames.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setBulkMode(!bulkMode)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D93829] hover:underline"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      <span>{bulkMode ? 'По одному' : 'Вставить списком'}</span>
                    </button>
                  </div>

                  {!bulkMode ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Имя участника..."
                        value={singleNameInput}
                        onChange={(e) => setSingleNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSingleCustomName();
                          }
                        }}
                        className="flex-1 px-3 py-2 rounded-xl bg-white border border-neutral-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddSingleCustomName}
                        className="bg-neutral-900 text-white text-xs font-semibold px-3 py-2 rounded-xl shrink-0"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <textarea
                        rows={4}
                        placeholder={'Вставь имена с новой строки:\nАмина\nДанияр\nАружан'}
                        value={bulkText}
                        onChange={(e) => setBulkText(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-neutral-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddBulkCustomNames}
                        className="w-full bg-neutral-900 text-white text-xs font-semibold py-2 rounded-xl"
                      >
                        Добавить всех из списка
                      </button>
                    </div>
                  )}

                  {/* Чипы добавленных участников */}
                  {effectiveCustomNames.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {effectiveCustomNames.map((name) => {
                        const isOrgRow =
                          organizerParticipates && name === organizerName.trim();
                        return (
                          <span
                            key={name}
                            className="inline-flex items-center gap-1 bg-white border border-neutral-200 px-2.5 py-1 rounded-lg text-xs"
                          >
                            <span className="font-medium">{name}</span>
                            {isOrgRow ? (
                              <span className="text-[10px] text-neutral-400">(ты)</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomName(name)}
                                className="text-neutral-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Конструктор связок «Кто → Кому» для Варианта А */}
                {customSource === 'organizer' && effectiveCustomNames.length >= 2 && (
                  <div className="space-y-2 pt-2 border-t border-amber-200/80">
                    <p className="text-xs font-semibold text-neutral-800">
                      Свяжи пары (Кто дарит → Кому дарит):
                    </p>
                    <div className="space-y-1.5">
                      {effectiveCustomNames.map((giver) => {
                        const currentTarget = pairMap[giver] || '';
                        return (
                          <div
                            key={giver}
                            className="flex items-center gap-2 bg-white p-2 rounded-xl border border-neutral-200/80 text-xs"
                          >
                            <span className="font-semibold truncate w-24 shrink-0">
                              {giver}
                            </span>
                            <span className="text-neutral-400">→</span>
                            <select
                              value={currentTarget}
                              onChange={(e) =>
                                setPairMap((prev) => ({
                                  ...prev,
                                  [giver]: e.target.value,
                                }))
                              }
                              className="flex-1 bg-neutral-50 border border-neutral-200 rounded-lg px-2 py-1.5 text-xs"
                            >
                              <option value="">Выбрать получателя...</option>
                              {effectiveCustomNames
                                .filter(
                                  (candidate) =>
                                    candidate !== giver &&
                                    (!usedReceivers.has(candidate) ||
                                      candidate === currentTarget)
                                )
                                .map((candidate) => (
                                  <option key={candidate} value={candidate}>
                                    {candidate}
                                  </option>
                                ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full bg-[#D93829] hover:bg-[#c02f21] text-white font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 text-sm"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {creating
                  ? 'Создаём...'
                  : mode === 'custom_pairs'
                  ? 'Создать комнату и перейти'
                  : 'Создать комнату'}
              </span>
            </button>
          </form>
        )}

        {/* Список активных игр пользователя */}
        <section>
          <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider mb-3">
            Мои игры ({rooms.length})
          </h2>

          {loading ? (
            <div className="text-center py-10 text-sm text-neutral-400">
              Загружаем комнаты...
            </div>
          ) : rooms.length === 0 ? (
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-8 text-center">
              <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center mx-auto mb-3 text-neutral-400">
                <Gift className="w-6 h-6" />
              </div>
              <p className="font-medium text-sm text-neutral-800">Пока нет активных игр</p>
              <p className="text-xs text-neutral-500 mt-1 mb-4">
                Создай свою комнату или открой ссылку-приглашение от друзей
              </p>
              <button
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D93829] hover:underline"
              >
                <span>+ Создать первую игру</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {rooms.map((room) => (
                <a
                  key={room.id}
                  href={`/room/${room.invite_code}`}
                  className="block bg-white border border-neutral-200/80 hover:border-[#D93829]/50 rounded-2xl p-4 transition shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-base">{room.title}</h3>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-medium">
                          {formatModeLabel(room)}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500 mt-1">
                        {room.budget_kzt
                          ? `Бюджет до ${room.budget_kzt.toLocaleString('ru-RU')} ₸`
                          : 'Без лимита бюджета'}{' '}
                        • Код: {room.invite_code}
                      </p>
                    </div>
                    <ArrowRight className="w-5 h-5 text-neutral-400" />
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
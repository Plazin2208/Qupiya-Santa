'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  User,
  Check,
  Copy,
  Smartphone,
  Gift,
  ListChecks,
  KeyRound,
  ArrowUpRight,
  Send,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../../lib/supabase';
import { syncAuthSessionWithUserProfile } from '../../lib/authSync';
import AuthCard from '../../components/AuthCard';

interface RoomSummary {
  id: string;
  invite_code: string;
  title: string;
  status: string;
  gift_status: string;
  has_target: boolean;
}

interface ParticipantRow {
  id: string;
  room_id: string;
  gift_status: string;
  target_participant_id: string | null;
}

interface RoomRow {
  id: string;
  invite_code: string;
  title: string;
  status: string;
}

interface TelegramUserData {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [savedName, setSavedName] = useState(false);
  const [savingName, setSavingName] = useState(false);

  const [deviceToken, setDeviceToken] = useState('');
  const [restoreTokenInput, setRestoreTokenInput] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);

  const [tgUser, setTgUser] = useState<TelegramUserData | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [totalWishes, setTotalWishes] = useState(0);

  const loadProfile = useCallback(async () => {
    setLoading(true);

    let detectedTgUser: TelegramUserData | null = null;
    if (typeof window !== 'undefined') {
      const tg = (window as any)?.Telegram?.WebApp;
      if (tg) {
        tg.ready?.();
        const u = tg.initDataUnsafe?.user;
        if (u?.id) {
          detectedTgUser = u as TelegramUserData;
          setTgUser(u as TelegramUserData);
        }
      }
    }

    const syncedUser = await syncAuthSessionWithUserProfile().catch(() => null);
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    setAuthEmail(authUser?.email ?? syncedUser?.email ?? null);

    const token = getOrCreateDeviceToken();
    setDeviceToken(token);

    let user = syncedUser;

    if (!user) {
      const { data: byDevice } = await supabase
        .from('users')
        .select('*')
        .eq('device_token', token)
        .maybeSingle();
      user = byDevice || null;
    }

    if (!user && detectedTgUser) {
      const { data: byTg } = await supabase
        .from('users')
        .select('*')
        .eq('telegram_id', String(detectedTgUser.id))
        .maybeSingle();
      user = byTg || null;
    }

    const fallbackName = detectedTgUser
      ? [detectedTgUser.first_name, detectedTgUser.last_name].filter(Boolean).join(' ')
      : '';

    if (user) {
      setUserId(user.id);
      setDisplayName(user.display_name || fallbackName);

      if (detectedTgUser && !user.telegram_id) {
        await supabase
          .from('users')
          .update({ telegram_id: String(detectedTgUser.id) })
          .eq('id', user.id);
      }

      const { data: myParts } = await supabase
        .from('participants')
        .select('id, room_id, gift_status, target_participant_id')
        .eq('user_id', user.id);

      const parts = (myParts as ParticipantRow[]) || [];
      if (parts.length > 0) {
        const roomIds = Array.from(new Set(parts.map((p: ParticipantRow) => p.room_id)));
        const partIds = parts.map((p: ParticipantRow) => p.id);

        const [{ data: roomsData }, { data: wishesData }] = await Promise.all([
          supabase.from('rooms').select('id, invite_code, title, status').in('id', roomIds),
          supabase.from('wishlist_items').select('id').in('participant_id', partIds),
        ]);

        const roomMap = new Map<string, RoomRow>();
        for (const r of (roomsData as RoomRow[]) || []) {
          roomMap.set(r.id, r);
        }

        const summaries: RoomSummary[] = [];
        for (const p of parts) {
          const r = roomMap.get(p.room_id);
          if (r) {
            summaries.push({
              id: r.id,
              invite_code: r.invite_code,
              title: r.title,
              status: r.status,
              gift_status: p.gift_status,
              has_target: Boolean(p.target_participant_id),
            });
          }
        }

        setRooms(summaries);
        setTotalWishes((wishesData || []).length);
      } else {
        setRooms([]);
        setTotalWishes(0);
      }
    } else {
      setUserId(null);
      setDisplayName(fallbackName);
      setRooms([]);
      setTotalWishes(0);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadProfile();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      loadProfile();
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) return;
    setSavingName(true);

    try {
      const token = deviceToken || getOrCreateDeviceToken();
      const tgIdStr = tgUser ? String(tgUser.id) : null;

      if (userId) {
        const { error } = await supabase
          .from('users')
          .update({
            display_name: cleanName,
            ...(tgIdStr ? { telegram_id: tgIdStr } : {}),
          })
          .eq('id', userId);
        if (error) throw error;
      } else {
        const { data: created, error } = await supabase
          .from('users')
          .insert({
            device_token: token,
            display_name: cleanName,
            telegram_id: tgIdStr,
          })
          .select()
          .single();
        if (error) throw error;
        setUserId(created.id);
      }

      setSavedName(true);
      setTimeout(() => setSavedName(false), 2000);
      await loadProfile();
    } catch (err: any) {
      alert('Ошибка сохранения имени: ' + err.message);
    } finally {
      setSavingName(false);
    }
  }

  function handleCopyToken() {
    if (!deviceToken || typeof window === 'undefined') return;
    navigator.clipboard.writeText(deviceToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  }

  async function handleRestoreToken(e: React.FormEvent) {
    e.preventDefault();
    const cleanToken = restoreTokenInput.trim();
    if (!cleanToken || typeof window === 'undefined') return;

    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('device_token', cleanToken)
      .maybeSingle();

    if (!existingUser) {
      alert('Профиль с таким кодом устройства не найден.');
      return;
    }

    localStorage.setItem('qupiya_device_token', cleanToken);
    setRestoreTokenInput('');
    await loadProfile();
  }

  function formatGiftStatus(status: string): string {
    switch (status) {
      case 'bought':
        return 'Купил';
      case 'wrapped':
        return 'Упаковал';
      case 'delivered':
        return 'Вручил';
      default:
        return 'Выбираю';
    }
  }

  return (
    <main className="min-h-screen text-stone-900 pb-10">
      <div className="max-w-md md:max-w-4xl lg:max-w-5xl mx-auto px-4 md:px-6 pt-6 md:pt-8 space-y-5">
        <header className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#D93829] uppercase tracking-wider">
            <User className="w-3.5 h-3.5" />
            <span>Аккаунт игрока</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold">Профиль</h1>
          <p className="text-xs md:text-sm text-stone-500">
            Вход и регистрация, имя по умолчанию, участие в комнатах и перенос доступа.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-6 items-start">
          {/* Левая колонка: авторизация и имя */}
          <div className="md:col-span-6 space-y-4">
            <AuthCard
              currentEmail={authEmail}
              currentDisplayName={displayName}
              onAuthChanged={loadProfile}
            />

            <section className="bg-white border border-amber-900/10 rounded-3xl p-4 md:p-5 shadow-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#154734]/10 text-[#154734] flex items-center justify-center shrink-0">
                  <Send className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-stone-900">
                    {tgUser ? 'Подключено через Telegram Mini App' : 'Веб-сессия в браузере'}
                  </p>
                  <p className="text-[11px] text-stone-500 truncate">
                    {tgUser
                      ? `@${tgUser.username || tgUser.id} • Telegram ID привязан`
                      : 'Работает через токен устройства — готово к запуску в Telegram'}
                  </p>
                </div>
              </div>
            </section>

            <section className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-3">
              <h2 className="font-extrabold text-base md:text-lg">Имя отображения</h2>
              <p className="text-xs text-stone-500">
                Подставляется при создании новых комнат и входе в игры.
              </p>

              <form onSubmit={handleSaveName} className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="Например: Алишер"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingName || !displayName.trim()}
                  className="bg-[#D93829] hover:bg-[#c02f21] disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-2xl text-xs flex items-center gap-1.5 shrink-0"
                >
                  {savedName ? <Check className="w-3.5 h-3.5" /> : null}
                  <span>{savedName ? 'Сохранено' : savingName ? '...' : 'Сохранить'}</span>
                </button>
              </form>
            </section>
          </div>

          {/* Правая колонка: статистика комнат и токен устройства */}
          <div className="md:col-span-6 space-y-4">
            <section className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 mb-1">
                    <Gift className="w-3.5 h-3.5 text-[#D93829]" />
                    <span>Комнат</span>
                  </div>
                  <p className="text-2xl font-extrabold">{loading ? '—' : rooms.length}</p>
                </div>

                <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 mb-1">
                    <ListChecks className="w-3.5 h-3.5 text-[#154734]" />
                    <span>Желаний</span>
                  </div>
                  <p className="text-2xl font-extrabold">{loading ? '—' : totalWishes}</p>
                </div>
              </div>

              {rooms.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-bold text-stone-600">Мои участия</p>
                  {rooms.map((r) => (
                    <Link
                      key={r.id}
                      href={`/room/${r.invite_code}`}
                      className="flex items-center justify-between p-3.5 rounded-2xl bg-stone-50 hover:bg-amber-50/60 border border-stone-200/70 transition"
                    >
                      <div>
                        <p className="text-xs md:text-sm font-bold">{r.title}</p>
                        <p className="text-[11px] text-stone-500">
                          {r.status === 'drawn'
                            ? `Статус подарка: ${formatGiftStatus(r.gift_status)}`
                            : 'Ожидание жеребьёвки'}
                        </p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-stone-400" />
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 font-extrabold text-base md:text-lg">
                <Smartphone className="w-4 h-4 text-stone-600" />
                <span>Доступ с другого устройства</span>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-stone-500">
                  Код текущего устройства (сохрани, чтобы не потерять игры)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={deviceToken}
                    className="flex-1 px-3 py-2.5 rounded-2xl border border-stone-200 bg-stone-50 text-xs text-stone-600 font-mono truncate"
                  />
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 hover:bg-stone-50 text-xs font-bold shrink-0"
                  >
                    {copiedToken ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#154734]" />
                        <span>Скопирован</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Копировать</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleRestoreToken}
                className="space-y-2 pt-3 border-t border-stone-100"
              >
                <label className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
                  <KeyRound className="w-3 h-3" />
                  <span>Восстановить профиль по сохранённому коду</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Вставь код устройства..."
                    value={restoreTokenInput}
                    onChange={(e) => setRestoreTokenInput(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={!restoreTokenInput.trim()}
                    className="bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-2xl text-xs shrink-0"
                  >
                    Войти
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
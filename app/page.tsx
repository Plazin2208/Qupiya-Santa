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
  LogIn,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../lib/supabase';
import { syncAuthSessionWithUserProfile } from '../lib/authSync';
import { useLanguage } from '../components/LanguageProvider';

interface RoomItem {
  id: string;
  invite_code: string;
  title: string;
  budget_kzt: number | null;
  mode: string;
  status: string;
}

function extractInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/room\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) return match[1];
  const parts = trimmed.split('/').filter(Boolean);
  return parts[parts.length - 1] || trimmed;
}

export default function HomePage() {
  const { t } = useLanguage();
  const router = useRouter();

  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  // Быстрый вход по коду или ссылке
  const [inviteInput, setInviteInput] = useState('');

  // Поля формы создания комнаты
  const [title, setTitle] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [budget, setBudget] = useState('5000');
  const [mode, setMode] = useState<'online' | 'offline_hybrid'>('offline_hybrid');
  const [transitionToOnline, setTransitionToOnline] = useState(true);
  const [requirePin, setRequirePin] = useState(false);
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

    return () => {
      subscription.unsubscribe();
    };
  }, [loadMyGames]);

  function handleQuickJoin(e: React.FormEvent) {
    e.preventDefault();
    const code = extractInviteCode(inviteInput);
    if (!code) return;
    router.push(`/room/${code}`);
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !organizerName.trim()) return;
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

      const { data: room, error: roomErr } = await supabase
        .from('rooms')
        .insert({
          invite_code: inviteCode,
          title: title.trim(),
          budget_kzt: budget ? parseInt(budget, 10) : null,
          mode,
          transition_to_online: mode === 'offline_hybrid' ? transitionToOnline : true,
          require_pin: requirePin,
          organizer_user_id: user.id,
        })
        .select()
        .single();

      if (roomErr) throw roomErr;

      const { error: partErr } = await supabase.from('participants').insert({
        room_id: room.id,
        user_id: user.id,
        name: organizerName.trim(),
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      });

      if (partErr) throw partErr;

      setShowCreate(false);
      setTitle('');
      router.push(`/room/${room.invite_code}`);
    } catch (err: any) {
      alert('Ошибка при создании: ' + err.message);
    } finally {
      setCreating(false);
    }
  }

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
              <p className="text-xs text-neutral-500 truncate">{t('brandSub')}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="flex items-center gap-1.5 bg-[#D93829] hover:bg-[#c02f21] text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition shadow-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreate ? t('createBtnClose') : t('createBtnOpen')}</span>
          </button>
        </header>

        {/* Вход по коду или ссылке */}
        <form
          onSubmit={handleQuickJoin}
          className="bg-white border border-neutral-200/80 rounded-2xl p-3 shadow-sm flex gap-2"
        >
          <input
            type="text"
            placeholder={t('invitePlaceholder')}
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 text-xs"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="bg-[#154734] hover:bg-[#103829] disabled:opacity-50 text-white font-bold px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t('joinBtn')}</span>
          </button>
        </form>

        {/* Форма создания комнаты */}
        {showCreate && (
          <form
            onSubmit={handleCreateRoom}
            className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div>
              <h2 className="font-bold text-lg">{t('newRoomTitle')}</h2>
              <p className="text-xs text-neutral-500">{t('newRoomSub')}</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                {t('roomNameLabel')}
              </label>
              <input
                type="text"
                required
                placeholder={t('roomNamePlaceholder')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#D93829] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  {t('yourNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t('yourNamePlaceholder')}
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#D93829] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  {t('budgetLabel')}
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

            <div className="space-y-2 pt-1">
              <label className="block text-xs font-medium text-neutral-600">
                {t('formatLabel')}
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
                  <div className="font-semibold text-sm">{t('modeOffline')}</div>
                  <div className="text-xs text-neutral-500 mt-0.5">{t('modeOfflineDesc')}</div>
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
                  <div className="font-semibold text-sm">{t('modeOnline')}</div>
                  <div className="text-xs text-neutral-500 mt-0.5">{t('modeOnlineDesc')}</div>
                </div>
              </button>
            </div>

            {mode === 'offline_hybrid' && (
              <div className="bg-neutral-50 p-3.5 rounded-xl space-y-2.5 border border-neutral-200/70">
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-medium text-neutral-700">{t('modeOfflineDesc')}</span>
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
                    {t('pinProtect')}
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

            <button
              type="submit"
              disabled={creating}
              className="w-full bg-[#D93829] hover:bg-[#c02f21] text-white font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 text-sm"
            >
              <Sparkles className="w-4 h-4" />
              <span>{creating ? t('creating') : t('createSubmit')}</span>
            </button>
          </form>
        )}

        {/* Список активных игр пользователя */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider">
              {t('myGamesTitle')} ({rooms.length})
            </h2>
          </div>

          {loading ? (
            <div className="text-center py-10 text-sm text-neutral-400">{t('loadingRooms')}</div>
          ) : rooms.length === 0 ? (
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-8 text-center">
              <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center mx-auto mb-3 text-neutral-400">
                <Gift className="w-6 h-6" />
              </div>
              <p className="font-medium text-sm text-neutral-800">{t('noGamesTitle')}</p>
              <p className="text-xs text-neutral-500 mt-1 mb-4">{t('noGamesDesc')}</p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D93829] hover:underline"
              >
                <span>+ {t('createBtnOpen')}</span>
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
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-base truncate">{room.title}</h3>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-medium">
                          {room.mode === 'offline_hybrid' ? t('modeOffline') : t('modeOnline')}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500 mt-1">
                        {room.budget_kzt
                          ? `${t('budgetLabel')}: ${room.budget_kzt.toLocaleString('ru-RU')} ₸`
                          : t('noBudget')}{' '}
                        • {room.invite_code}
                      </p>
                    </div>
                    <ArrowRight className="w-5 h-5 text-neutral-400 shrink-0" />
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
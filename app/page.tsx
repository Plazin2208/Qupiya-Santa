'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Gift,
  Sparkles,
  Users,
  Smartphone,
  Plus,
  ChevronRight,
  Ticket,
  Snowflake,
  ShieldCheck,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../lib/supabase';
import { useLanguage } from '../components/LanguageProvider';

interface MyRoomCard {
  id: string;
  invite_code: string;
  title: string;
  budget_kzt: number | null;
  mode: string;
  status: string;
  gift_status: string | null;
  is_organizer: boolean;
}

export default function HomePage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [myRooms, setMyRooms] = useState<MyRoomCard[]>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [organizerName, setOrganizerName] = useState('');
  const [roomTitle, setRoomTitle] = useState('');
  const [budgetKzt, setBudgetKzt] = useState('5000');
  const [mode, setMode] = useState<'online' | 'offline_hybrid'>('online');
  const [requirePin, setRequirePin] = useState(false);
  const [creating, setCreating] = useState(false);

  const [inviteInput, setInviteInput] = useState('');

  const loadHome = useCallback(async () => {
    setLoading(true);
    const token = getOrCreateDeviceToken();

    const { data: user } = await supabase
      .from('users')
      .select('id, display_name')
      .eq('device_token', token)
      .maybeSingle();

    if (!user) {
      setMyRooms([]);
      setLoading(false);
      return;
    }

    setOrganizerName((prev) => prev || user.display_name || '');

    const [{ data: myParts }, { data: orgRooms }] = await Promise.all([
      supabase.from('participants').select('room_id, gift_status').eq('user_id', user.id),
      supabase.from('rooms').select('*').eq('organizer_user_id', user.id),
    ]);

    const partByRoom = new Map<string, string>();
    for (const p of myParts || []) {
      partByRoom.set(p.room_id, p.gift_status);
    }

    const allRoomIds = Array.from(
      new Set([...(myParts || []).map((p) => p.room_id), ...(orgRooms || []).map((r) => r.id)])
    );

    if (allRoomIds.length === 0) {
      setMyRooms([]);
      setLoading(false);
      return;
    }

    const { data: roomsData } = await supabase
      .from('rooms')
      .select('*')
      .in('id', allRoomIds)
      .order('created_at', { ascending: false });

    const cards: MyRoomCard[] = (roomsData || []).map((r: any) => ({
      id: r.id,
      invite_code: r.invite_code,
      title: r.title,
      budget_kzt: r.budget_kzt,
      mode: r.mode,
      status: r.status,
      gift_status: partByRoom.get(r.id) || null,
      is_organizer: r.organizer_user_id === user.id,
    }));

    setMyRooms(cards);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  function generateCode() {
    return Math.random().toString(36).substring(2, 8);
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomTitle.trim() || !organizerName.trim()) return;
    setCreating(true);

    try {
      const token = getOrCreateDeviceToken();
      let { data: user } = await supabase
        .from('users')
        .select('*')
        .eq('device_token', token)
        .maybeSingle();

      if (!user) {
        const { data: createdUser, error: userErr } = await supabase
          .from('users')
          .insert({
            device_token: token,
            display_name: organizerName.trim(),
          })
          .select()
          .single();
        if (userErr) throw userErr;
        user = createdUser;
      }

      const inviteCode = generateCode();
      const { data: newRoom, error: roomErr } = await supabase
        .from('rooms')
        .insert({
          invite_code: inviteCode,
          title: roomTitle.trim(),
          budget_kzt: budgetKzt ? parseInt(budgetKzt, 10) : null,
          mode,
          transition_to_online: true,
          require_pin: mode === 'offline_hybrid' ? requirePin : false,
          status: 'lobby',
          organizer_user_id: user.id,
        })
        .select()
        .single();

      if (roomErr) throw roomErr;

      await supabase.from('participants').insert({
        room_id: newRoom.id,
        user_id: user.id,
        name: organizerName.trim(),
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      });

      router.push(`/room/${inviteCode}`);
    } catch (err: any) {
      alert('Error: ' + err.message);
      setCreating(false);
    }
  }

  function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    const clean = inviteInput.trim().split('/').pop()?.trim();
    if (!clean) return;
    router.push(`/room/${clean}`);
  }

  return (
    <main className="min-h-screen px-4 pt-5 pb-10">
      <div className="max-w-md mx-auto space-y-5">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#154734] via-[#1B5840] to-[#113829] text-white p-6 shadow-lg shadow-emerald-950/15">
          <div className="absolute -right-6 -top-6 w-28 h-28 rounded-full bg-amber-300/10 blur-xl pointer-events-none" />
          <div className="absolute right-4 top-4 text-amber-300/30 pointer-events-none">
            <Snowflake className="w-10 h-10" />
          </div>

          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 bg-white/10 px-3 py-1 rounded-full mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('heroBadge')}</span>
          </div>

          <h1 className="text-2xl font-extrabold leading-tight">{t('heroTitle')}</h1>
          <p className="text-xs text-emerald-100/85 mt-1.5 leading-relaxed">{t('heroDesc')}</p>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="mt-4 w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 text-white font-bold py-3.5 px-4 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-md shadow-red-950/30 transition"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreate ? t('createBtnClose') : t('createBtnOpen')}</span>
          </button>
        </section>

        {showCreate && (
          <form
            onSubmit={handleCreateRoom}
            className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-red-50 text-[#D93829] flex items-center justify-center">
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-base">{t('newRoomTitle')}</h2>
                <p className="text-[11px] text-stone-500">{t('newRoomSub')}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {t('roomNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t('roomNamePlaceholder')}
                  value={roomTitle}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:border-[#154734] outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {t('yourNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t('yourNamePlaceholder')}
                    value={organizerName}
                    onChange={(e) => setOrganizerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 bg-stone-50/60 focus:bg-white outline-none text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {t('budgetLabel')}
                  </label>
                  <input
                    type="number"
                    placeholder="5000"
                    value={budgetKzt}
                    onChange={(e) => setBudgetKzt(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 bg-stone-50/60 focus:bg-white outline-none text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700">
                  {t('formatLabel')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('online')}
                    className={`p-3 rounded-2xl border text-left transition ${
                      mode === 'online'
                        ? 'border-[#154734] bg-[#154734]/5'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <Users
                      className={`w-4 h-4 mb-1 ${
                        mode === 'online' ? 'text-[#154734]' : 'text-stone-400'
                      }`}
                    />
                    <p className="text-xs font-bold">{t('modeOnline')}</p>
                    <p className="text-[10px] text-stone-500 mt-0.5 leading-snug">
                      {t('modeOnlineDesc')}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('offline_hybrid')}
                    className={`p-3 rounded-2xl border text-left transition ${
                      mode === 'offline_hybrid'
                        ? 'border-[#154734] bg-[#154734]/5'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <Smartphone
                      className={`w-4 h-4 mb-1 ${
                        mode === 'offline_hybrid' ? 'text-[#154734]' : 'text-stone-400'
                      }`}
                    />
                    <p className="text-xs font-bold">{t('modeOffline')}</p>
                    <p className="text-[10px] text-stone-500 mt-0.5 leading-snug">
                      {t('modeOfflineDesc')}
                    </p>
                  </button>
                </div>
              </div>

              {mode === 'offline_hybrid' && (
                <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-amber-50/80 border border-amber-200/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requirePin}
                    onChange={(e) => setRequirePin(e.target.checked)}
                    className="rounded text-[#154734]"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-stone-800 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                      <span>{t('pinProtect')}</span>
                    </span>
                    <span className="text-[11px] text-stone-500">{t('pinProtectDesc')}</span>
                  </div>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full bg-[#154734] hover:bg-[#103829] text-white font-bold py-3 rounded-2xl text-sm shadow-sm transition"
            >
              {creating ? t('creating') : t('createSubmit')}
            </button>
          </form>
        )}

        <form
          onSubmit={handleJoinByCode}
          className="bg-white border border-amber-900/10 rounded-3xl p-4 shadow-sm flex items-center gap-2"
        >
          <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Ticket className="w-4 h-4" />
          </div>
          <input
            type="text"
            placeholder={t('invitePlaceholder')}
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-stone-400"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition shrink-0"
          >
            {t('joinBtn')}
          </button>
        </form>

        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-extrabold text-base text-stone-900">{t('myGamesTitle')}</h2>
            <span className="text-xs font-semibold text-stone-400">
              {myRooms.length} {t('roomsCount')}
            </span>
          </div>

          {loading ? (
            <div className="bg-white border border-amber-900/10 rounded-3xl p-8 text-center text-xs text-stone-400">
              {t('loadingRooms')}
            </div>
          ) : myRooms.length === 0 ? (
            <div className="bg-white border border-amber-900/10 rounded-3xl p-7 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-[#D93829] flex items-center justify-center mx-auto">
                <Gift className="w-6 h-6" />
              </div>
              <p className="font-bold text-sm text-stone-800">{t('noGamesTitle')}</p>
              <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
                {t('noGamesDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myRooms.map((r) => (
                <Link
                  key={r.id}
                  href={`/room/${r.invite_code}`}
                  className="block bg-white border border-amber-900/10 hover:border-[#D93829]/40 rounded-3xl p-4 shadow-sm transition group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          r.status === 'drawn'
                            ? 'bg-emerald-50 text-[#154734]'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        <Gift className="w-5 h-5" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-extrabold text-sm text-stone-900 truncate">
                            {r.title}
                          </h3>
                          {r.is_organizer && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100/80 text-amber-800 shrink-0">
                              {t('organizerBadge')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 mt-1">
                          <span
                            className={`font-semibold ${
                              r.status === 'drawn' ? 'text-[#154734]' : 'text-amber-700'
                            }`}
                          >
                            {r.status === 'drawn' ? t('statusDrawn') : t('statusLobby')}
                          </span>
                          <span>•</span>
                          <span>
                            {r.budget_kzt
                              ? `${r.budget_kzt.toLocaleString('ru-RU')} ₸`
                              : t('noBudget')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-[#D93829] group-hover:translate-x-0.5 transition shrink-0" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
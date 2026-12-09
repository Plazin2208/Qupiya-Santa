'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { MessageCircle, Send, ArrowUpRight, Gift, Sparkles, Eye, EyeOff } from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../../lib/supabase';

interface RoomInfo {
  id: string;
  invite_code: string;
  title: string;
  status: string;
}

interface ParticipantInfo {
  id: string;
  room_id: string;
  user_id: string | null;
  name: string;
  target_participant_id: string | null;
}

interface ChatMessage {
  id: string;
  room_id: string;
  sender_participant_id: string;
  recipient_participant_id: string;
  channel: 'santa_to_target' | 'target_to_santa';
  body: string;
  created_at: string;
}

interface ThreadItem {
  key: string;
  room: RoomInfo;
  me: ParticipantInfo;
  role: 'as_santa' | 'as_target';
  counterpartParticipantId: string;
  targetName: string | null;
  title: string;
  hint: string;
  subtitle: string;
  messages: ChatMessage[];
}

export default function GlobalChatsPage() {
  const [loading, setLoading] = useState(true);
  const [threads, setThreads] = useState<ThreadItem[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | 'as_santa' | 'as_target'>('all');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  // Показ скрытого имени подопечного по нажатию
  const [revealedTargetKeys, setRevealedTargetKeys] = useState<Record<string, boolean>>({});

  function toggleRevealTarget(threadKey: string, e?: React.MouseEvent) {
    if (e) e.stopPropagation();
    setRevealedTargetKeys((prev) => ({
      ...prev,
      [threadKey]: !prev[threadKey],
    }));
  }

  const loadAllChats = useCallback(async () => {
    setLoading(true);
    const deviceToken = getOrCreateDeviceToken();

    const { data: user } = await supabase
      .from('users')
      .select('id')
      .eq('device_token', deviceToken)
      .maybeSingle();

    if (!user) {
      setThreads([]);
      setLoading(false);
      return;
    }

    const { data: myParts } = await supabase
      .from('participants')
      .select('*')
      .eq('user_id', user.id);

    if (!myParts || myParts.length === 0) {
      setThreads([]);
      setLoading(false);
      return;
    }

    const roomIds = Array.from(new Set(myParts.map((p) => p.room_id)));

    const [{ data: roomsData }, { data: allRoomParts }, { data: msgsData }] =
      await Promise.all([
        supabase.from('rooms').select('id, invite_code, title, status').in('id', roomIds),
        supabase.from('participants').select('*').in('room_id', roomIds),
        supabase
          .from('anonymous_messages')
          .select('*')
          .in('room_id', roomIds)
          .order('created_at', { ascending: true }),
      ]);

    const roomsMap = new Map<string, RoomInfo>();
    for (const r of roomsData || []) {
      roomsMap.set(r.id, r as RoomInfo);
    }

    const partsByRoom = new Map<string, ParticipantInfo[]>();
    for (const p of (allRoomParts as ParticipantInfo[]) || []) {
      const arr = partsByRoom.get(p.room_id) || [];
      arr.push(p);
      partsByRoom.set(p.room_id, arr);
    }

    const allMsgs = (msgsData as ChatMessage[]) || [];
    const builtThreads: ThreadItem[] = [];

    for (const me of myParts as ParticipantInfo[]) {
      const room = roomsMap.get(me.room_id);
      if (!room || room.status !== 'drawn') continue;

      const roomParts = partsByRoom.get(room.id) || [];
      const targetPart = me.target_participant_id
        ? roomParts.find((p) => p.id === me.target_participant_id) || null
        : null;
      const santaPart = roomParts.find((p) => p.target_participant_id === me.id) || null;

      if (targetPart) {
        const santaMsgs = allMsgs.filter(
          (m) =>
            m.room_id === room.id &&
            ((m.channel === 'santa_to_target' && m.sender_participant_id === me.id) ||
              (m.channel === 'target_to_santa' && m.recipient_participant_id === me.id))
        );

        builtThreads.push({
          key: `${room.id}:as_santa`,
          room,
          me,
          role: 'as_santa',
          counterpartParticipantId: targetPart.id,
          targetName: targetPart.name,
          title: 'Чат с подопечным',
          hint: `Группа «${room.title}»`,
          subtitle: `Подсказка: группа «${room.title}» • Имя скрыто`,
          messages: santaMsgs,
        });
      }

      if (santaPart) {
        const targetMsgs = allMsgs.filter(
          (m) =>
            m.room_id === room.id &&
            ((m.channel === 'target_to_santa' && m.sender_participant_id === me.id) ||
              (m.channel === 'santa_to_target' && m.recipient_participant_id === me.id))
        );

        builtThreads.push({
          key: `${room.id}:as_target`,
          room,
          me,
          role: 'as_target',
          counterpartParticipantId: santaPart.id,
          targetName: null,
          title: 'Мой Тайный Санта',
          hint: `Группа «${room.title}»`,
          subtitle: `Подсказка: группа «${room.title}» • Анонимно`,
          messages: targetMsgs,
        });
      }
    }

    setThreads(builtThreads);
    setSelectedKey((prev) => {
      if (prev && builtThreads.some((t) => t.key === prev)) return prev;
      return builtThreads[0]?.key || null;
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllChats();
  }, [loadAllChats]);

  useEffect(() => {
    const interval = setInterval(() => {
      loadAllChats();
    }, 6000);
    return () => clearInterval(interval);
  }, [loadAllChats]);

  const filteredThreads =
    roleFilter === 'all' ? threads : threads.filter((t) => t.role === roleFilter);

  const activeThread =
    filteredThreads.find((t) => t.key === selectedKey) || filteredThreads[0] || null;

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);

    try {
      const channel =
        activeThread.role === 'as_santa' ? 'santa_to_target' : 'target_to_santa';

      const { error } = await supabase.from('anonymous_messages').insert({
        room_id: activeThread.room.id,
        sender_participant_id: activeThread.me.id,
        recipient_participant_id: activeThread.counterpartParticipantId,
        channel,
        body: replyText.trim(),
      });

      if (error) throw error;
      setReplyText('');
      await loadAllChats();
    } catch (err: any) {
      alert('Ошибка отправки: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="min-h-screen text-stone-900 pb-10">
      <div className="max-w-md md:max-w-4xl lg:max-w-6xl mx-auto px-4 md:px-6 pt-6 md:pt-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <header className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#D93829] uppercase tracking-wider">
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Все игры</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold">Анонимные чаты</h1>
            <p className="text-xs md:text-sm text-stone-500">
              Переписки с подопечными и твоими Тайными Сантами из всех комнат.
            </p>
          </header>

          <div className="grid grid-cols-3 gap-1.5 bg-white/90 border border-amber-900/10 p-1 rounded-2xl shadow-sm md:w-96 shrink-0">
            {[
              { id: 'all', label: 'Все чаты' },
              { id: 'as_santa', label: 'Подопечным' },
              { id: 'as_target', label: 'От Санты' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id as any)}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold transition ${
                  roleFilter === tab.id
                    ? 'bg-[#D93829] text-white shadow-sm'
                    : 'text-stone-600 hover:bg-stone-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-10 text-center text-xs md:text-sm text-stone-400">
            Загружаем сообщения...
          </div>
        ) : filteredThreads.length === 0 ? (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-8 md:p-12 text-center space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center mx-auto text-[#D93829]">
              <Gift className="w-6 h-6" />
            </div>
            <p className="font-bold text-base text-stone-800">Пока нет активных чатов</p>
            <p className="text-xs md:text-sm text-stone-500 max-w-md mx-auto">
              Анонимные чаты появятся, как только в твоих комнатах пройдёт жеребьёвка.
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
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* Список диалогов */}
            <div className="md:col-span-5 lg:col-span-4 space-y-2.5 md:max-h-[600px] md:overflow-y-auto md:pr-1">
              {filteredThreads.map((t) => {
                const lastMsg = t.messages[t.messages.length - 1];
                const isSelected = activeThread?.key === t.key;
                const isRevealed = Boolean(revealedTargetKeys[t.key]);
                const displayTitle =
                  t.role === 'as_santa' && isRevealed && t.targetName
                    ? `Подопечный: ${t.targetName}`
                    : t.title;

                return (
                  <div
                    key={t.key}
                    onClick={() => setSelectedKey(t.key)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedKey(t.key);
                      }
                    }}
                    className={`w-full text-left p-4 rounded-3xl border transition shadow-sm cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#D93829] ring-2 ring-[#D93829]/15'
                        : 'bg-white/85 border-amber-900/10 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm truncate">{displayTitle}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {t.role === 'as_santa' && t.targetName && (
                          <button
                            type="button"
                            onClick={(e) => toggleRevealTarget(t.key, e)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700"
                            title={isRevealed ? 'Скрыть имя' : 'Показать имя'}
                          >
                            {isRevealed ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>Скрыть</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3 text-[#D93829]" />
                                <span>Имя</span>
                              </>
                            )}
                          </button>
                        )}
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200/70">
                          {t.hint}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-stone-400 mt-0.5">{t.subtitle}</p>
                    <p className="text-xs text-stone-600 mt-1.5 truncate">
                      {lastMsg ? lastMsg.body : 'Сообщений пока нет — начни диалог'}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Окно активной переписки */}
            {activeThread && (
              <section className="md:col-span-7 lg:col-span-8 bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-extrabold text-base md:text-lg flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#D93829]" />
                        <span>
                          {activeThread.role === 'as_santa' &&
                          revealedTargetKeys[activeThread.key] &&
                          activeThread.targetName
                            ? `Подопечный: ${activeThread.targetName}`
                            : activeThread.title}
                        </span>
                      </h2>
                      {activeThread.role === 'as_santa' && activeThread.targetName && (
                        <button
                          type="button"
                          onClick={() => toggleRevealTarget(activeThread.key)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700"
                        >
                          {revealedTargetKeys[activeThread.key] ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>Скрыть</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3 text-[#D93829]" />
                              <span>Открыть</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 mt-0.5">{activeThread.subtitle}</p>
                  </div>

                  <Link
                    href={`/room/${activeThread.room.invite_code}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#154734] bg-[#154734]/10 hover:bg-[#154734]/15 px-3 py-2 rounded-2xl shrink-0 transition"
                  >
                    <span>Комната</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-4 max-h-64 md:h-[420px] md:max-h-none overflow-y-auto space-y-3">
                  {activeThread.messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center py-10">
                      <p className="text-xs md:text-sm text-stone-400 text-center">
                        Здесь пока пусто — отправь первое анонимное сообщение.
                      </p>
                    </div>
                  ) : (
                    activeThread.messages.map((msg) => {
                      const isMine = msg.sender_participant_id === activeThread.me.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <span className="text-[10px] font-semibold text-stone-400 mb-0.5 px-1">
                            {isMine
                              ? 'Ты'
                              : activeThread.role === 'as_santa'
                              ? 'Подопечный'
                              : 'Твой Тайный Санта'}
                          </span>
                          <div
                            className={`px-3.5 py-2.5 rounded-2xl text-xs md:text-sm max-w-[80%] leading-relaxed ${
                              isMine
                                ? 'bg-gradient-to-r from-[#D93829] to-[#E54637] text-white rounded-br-sm shadow-sm'
                                : 'bg-white border border-stone-200 text-stone-800 rounded-bl-sm'
                            }`}
                          >
                            {msg.body}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Написать анонимно..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="flex-1 px-4 py-2.5 rounded-2xl border border-stone-200 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="bg-[#D93829] hover:bg-[#c02f21] disabled:opacity-50 text-white px-4 py-2.5 rounded-2xl flex items-center justify-center shadow-sm transition"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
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
    <main className="min-h-screen bg-[#F8F7F4] text-neutral-900 pb-24">
      <div className="max-w-md mx-auto px-4 pt-8 space-y-5">
        <header className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D93829] uppercase tracking-wider">
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Все игры</span>
          </div>
          <h1 className="text-2xl font-bold">Анонимные чаты</h1>
          <p className="text-xs text-neutral-500">
            Переписки с подопечными и твоими Тайными Сантами из всех комнат.
          </p>
        </header>

        <div className="grid grid-cols-3 gap-1.5 bg-white border border-neutral-200/80 p-1 rounded-2xl shadow-sm">
          {[
            { id: 'all', label: 'Все чаты' },
            { id: 'as_santa', label: 'Подопечным' },
            { id: 'as_target', label: 'От Санты' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id as any)}
              className={`py-2 px-2 rounded-xl text-xs font-semibold transition ${
                roleFilter === tab.id
                  ? 'bg-[#D93829] text-white'
                  : 'text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-8 text-center text-xs text-neutral-400">
            Загружаем сообщения...
          </div>
        ) : filteredThreads.length === 0 ? (
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-8 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-neutral-100 flex items-center justify-center mx-auto text-neutral-400">
              <Gift className="w-5 h-5" />
            </div>
            <p className="font-semibold text-sm text-neutral-800">Пока нет активных чатов</p>
            <p className="text-xs text-neutral-500">
              Анонимные чаты появятся, как только в твоих комнатах пройдёт жеребьёвка.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#D93829] hover:underline"
            >
              <span>Перейти к играм</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <>
            <div className="space-y-2">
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
                    className={`w-full text-left p-3.5 rounded-2xl border transition shadow-sm cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#D93829]'
                        : 'bg-white/80 border-neutral-200/80 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{displayTitle}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {t.role === 'as_santa' && t.targetName && (
                          <button
                            type="button"
                            onClick={(e) => toggleRevealTarget(t.key, e)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-700"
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
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600">
                          {t.hint}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-0.5">{t.subtitle}</p>
                    <p className="text-xs text-neutral-600 mt-1.5 truncate">
                      {lastMsg ? lastMsg.body : 'Сообщений пока нет — начни диалог'}
                    </p>
                  </div>
                );
              })}
            </div>

            {activeThread && (
              <section className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-base flex items-center gap-1.5">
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
                          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700"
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
                    <p className="text-xs text-neutral-500 mt-0.5">{activeThread.subtitle}</p>
                  </div>

                  <Link
                    href={`/room/${activeThread.room.invite_code}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E6F50] bg-[#1E6F50]/10 px-2.5 py-1.5 rounded-xl shrink-0"
                  >
                    <span>Комната</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <div className="bg-neutral-50 border border-neutral-200/70 rounded-xl p-3 max-h-60 overflow-y-auto space-y-2">
                  {activeThread.messages.length === 0 ? (
                    <p className="text-xs text-neutral-400 text-center py-6">
                      Здесь пока пусто — отправь первое анонимное сообщение.
                    </p>
                  ) : (
                    activeThread.messages.map((msg) => {
                      const isMine = msg.sender_participant_id === activeThread.me.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <span className="text-[10px] text-neutral-400 mb-0.5 px-1">
                            {isMine
                              ? 'Ты'
                              : activeThread.role === 'as_santa'
                              ? 'Подопечный'
                              : 'Твой Тайный Санта'}
                          </span>
                          <div
                            className={`px-3 py-2 rounded-2xl text-xs max-w-[82%] ${
                              isMine
                                ? 'bg-[#D93829] text-white rounded-br-sm'
                                : 'bg-white border border-neutral-200 text-neutral-800 rounded-bl-sm'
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
                    className="flex-1 px-3.5 py-2 rounded-xl border border-neutral-200 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="bg-[#D93829] hover:bg-[#c02f21] disabled:opacity-50 text-white px-3.5 py-2 rounded-xl flex items-center justify-center"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
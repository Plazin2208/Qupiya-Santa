'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { MessageCircle, Send, Sparkles, Shield, Lock, Unlock } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface GroupParticipant {
  id: string;
  name: string;
}

interface GroupMessage {
  id: string;
  room_id: string;
  sender_participant_id: string;
  recipient_participant_id: string;
  channel: string;
  body: string;
  created_at: string;
}

interface GroupAnonChatProps {
  roomId: string;
  roomTitle: string;
  inviteCode: string;
  roomStatus: string;
  allowAfterDraw: boolean;
  isOrganizer: boolean;
  participants: GroupParticipant[];
  myParticipantId: string | null;
  onToggleAfterDraw?: (nextValue: boolean) => Promise<void> | void;
}

const QUICK_PROMPTS = [
  'Какой бюджет комфортен?',
  'Кто уже заполнил вишлист?',
  'Какие идеи подарков нравятся?',
  'Когда планируем вручение?',
];

export default function GroupAnonChat({
  roomId,
  roomTitle,
  inviteCode,
  roomStatus,
  allowAfterDraw,
  isOrganizer,
  participants,
  myParticipantId,
  onToggleAfterDraw,
}: GroupAnonChatProps) {
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingLock, setUpdatingLock] = useState(false);

  const isLobby = roomStatus === 'lobby';
  const isChatOpen = isLobby || allowAfterDraw;

  const loadGroupMessages = useCallback(async () => {
    const { data } = await supabase
      .from('anonymous_messages')
      .select('*')
      .eq('room_id', roomId)
      .eq('channel', 'group_lobby')
      .order('created_at', { ascending: true });

    setMessages((data as GroupMessage[]) || []);
  }, [roomId]);

  useEffect(() => {
    loadGroupMessages();
    const timer = setInterval(loadGroupMessages, 4000);
    return () => clearInterval(timer);
  }, [loadGroupMessages]);

  function getAnonLabel(senderId: string): string {
    const idx = participants.findIndex((p) => p.id === senderId);
    const num = idx >= 0 ? idx + 1 : 1;
    return `Аноним #${num}`;
  }

  async function handleToggleLock() {
    if (!isOrganizer || !onToggleAfterDraw) return;
    setUpdatingLock(true);
    try {
      await onToggleAfterDraw(!allowAfterDraw);
    } finally {
      setUpdatingLock(false);
    }
  }

  async function sendMessage(bodyText: string) {
    const clean = bodyText.trim();
    if (!clean || !myParticipantId || !isChatOpen) return;
    setSending(true);
    try {
      const { error } = await supabase.from('anonymous_messages').insert({
        room_id: roomId,
        sender_participant_id: myParticipantId,
        recipient_participant_id: myParticipantId,
        channel: 'group_lobby',
        body: clean,
      });
      if (error) throw error;
      setText('');
      await loadGroupMessages();
    } catch (err: any) {
      alert('Ошибка отправки: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await sendMessage(text);
  }

  return (
    <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#D93829]" />
            <h3 className="font-extrabold text-base text-stone-900">
              Общий анонимный чат группы
            </h3>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            {isLobby
              ? 'Этап сбора: анонимные маски без раскрытия имён и стиля речи.'
              : isChatOpen
              ? 'Открыт по решению организатора — избегайте намёков на пары.'
              : 'Закрыт после жеребьёвки, чтобы не было случайных спойлеров.'}
          </p>
        </div>

        <span className="text-[11px] font-bold bg-amber-50 text-stone-700 border border-amber-900/10 px-2.5 py-1 rounded-full shrink-0">
          {roomTitle} • {inviteCode}
        </span>
      </div>

      {!isLobby && isOrganizer && (
        <div className="flex items-center justify-between gap-2 bg-stone-50 border border-stone-200/80 rounded-2xl px-3.5 py-2.5">
          <span className="text-xs font-semibold text-stone-700">
            Групповой чат после жеребьёвки
          </span>
          <button
            type="button"
            disabled={updatingLock}
            onClick={handleToggleLock}
            className="text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-100 inline-flex items-center gap-1.5 transition"
          >
            {allowAfterDraw ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-[#154734]" />
                <span>Открыт (закрыть)</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-[#D93829]" />
                <span>Закрыт (открыть)</span>
              </>
            )}
          </button>
        </div>
      )}

      {isChatOpen && (
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={!myParticipantId || sending}
              onClick={() => sendMessage(q)}
              className="text-[11px] font-semibold bg-stone-50 hover:bg-amber-50 text-stone-700 border border-stone-200/80 px-2.5 py-1.5 rounded-full inline-flex items-center gap-1 transition disabled:opacity-50"
            >
              <Sparkles className="w-3 h-3 text-[#D93829]" />
              <span>{q}</span>
            </button>
          ))}
        </div>
      )}

      <div className="bg-[#FAF8F4] border border-amber-900/10 rounded-2xl p-3 max-h-72 overflow-y-auto space-y-2.5">
        {messages.length === 0 ? (
          <p className="text-xs text-stone-400 text-center py-6">
            Сообщений пока нет — начните обсуждение!
          </p>
        ) : (
          messages.map((m) => {
            const isMine = myParticipantId === m.sender_participant_id;
            return (
              <div
                key={m.id}
                className={`rounded-2xl p-3 text-xs space-y-1 ${
                  isMine
                    ? 'bg-[#D93829]/10 border border-[#D93829]/20 ml-4'
                    : 'bg-white border border-stone-200/70 mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-stone-600">
                  <span className="inline-flex items-center gap-1">
                    <Shield className="w-3 h-3 text-[#154734]" />
                    {getAnonLabel(m.sender_participant_id)}
                    {isMine ? ' (ты)' : ''}
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {roomTitle} • {inviteCode}
                  </span>
                </div>
                <p className="text-stone-800 leading-relaxed break-words">{m.body}</p>
              </div>
            );
          })
        )}
      </div>

      {!isChatOpen ? (
        <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200/70 rounded-2xl p-3 text-center">
          Жеребьёвка уже прошла — переписывайтесь в личных анонимных чатах («Мой подопечный» и «Мой Тайный Санта»).
        </p>
      ) : myParticipantId ? (
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Написать анонимно всей группе..."
            className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-xs focus:outline-none focus:border-[#D93829]"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="bg-[#D93829] hover:bg-[#c02f21] disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-2xl text-xs inline-flex items-center gap-1.5 shrink-0 transition"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Отправить</span>
          </button>
        </form>
      ) : (
        <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200/70 rounded-2xl p-3 text-center">
          Войдите или запишитесь в комнату, чтобы писать в анонимный групповой чат.
        </p>
      )}
    </div>
  );
}
'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Gift,
  Users,
  Shuffle,
  Eye,
  EyeOff,
  QrCode,
  Plus,
  Copy,
  Check,
  ArrowLeft,
  Lock,
  Trash2,
  MessageCircle,
  Send,
  Smartphone,
  Sparkles,
  ExternalLink,
  X,
  Tag,
  ListChecks,
  CheckCircle2,
  Circle,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../../../lib/supabase';

interface Room {
  id: string;
  invite_code: string;
  title: string;
  budget_kzt: number | null;
  mode: string;
  transition_to_online: boolean;
  require_pin: boolean;
  status: string;
  organizer_user_id: string | null;
}

interface Participant {
  id: string;
  room_id: string;
  user_id: string | null;
  name: string;
  pin_code: string | null;
  is_claimed: boolean;
  excluded_participant_ids: string[];
  target_participant_id: string | null;
  gift_status: string;
  clue_text: string | null;
}

interface WishlistItem {
  id: string;
  participant_id: string;
  item_type?: 'link' | 'manual' | 'tag';
  title: string;
  url: string | null;
  image_url: string | null;
  price_kzt: number | null;
  marketplace: string | null;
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

type SectionCategory = 'target' | 'chat' | 'wishlist' | 'participants';

const GIFT_STEPS = [
  { id: 'thinking', step: 1, label: 'Выбираю', hint: 'Изучи вишлист и идеи подопечного' },
  { id: 'bought', step: 2, label: 'Купил', hint: 'Отлично! Осталось красиво упаковать' },
  { id: 'wrapped', step: 3, label: 'Упаковал 🎁', hint: 'Подарок готов ко дню вручения!' },
];

export default function RoomClient({ code }: { code: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [me, setMe] = useState<Participant | null>(null);
  const [target, setTarget] = useState<Participant | null>(null);
  const [mySanta, setMySanta] = useState<Participant | null>(null);
  const [targetWishlist, setTargetWishlist] = useState<WishlistItem[]>([]);
  const [myWishlist, setMyWishlist] = useState<WishlistItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const [activeSection, setActiveSection] = useState<SectionCategory>('target');
  const [targetRevealed, setTargetRevealed] = useState(false);

  // Вход в комнату
  const [joinName, setJoinName] = useState('');
  const [joinPin, setJoinPin] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [joining, setJoining] = useState(false);

  // Добавление участника организатором
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPin, setNewMemberPin] = useState('');

  // Офлайн-круг организатора
  const [offlineCircleOpen, setOfflineCircleOpen] = useState(false);
  const [passIndex, setPassIndex] = useState(0);
  const [revealedInPass, setRevealedInPass] = useState(false);
  const [passPinInput, setPassPinInput] = useState('');
  const [showQrForCurrent, setShowQrForCurrent] = useState(false);

  // Вишлист
  const [wishCategory, setWishCategory] = useState<'link' | 'manual' | 'tag'>('link');
  const [wishTitle, setWishTitle] = useState('');
  const [wishPrice, setWishPrice] = useState('');
  const [wishUrl, setWishUrl] = useState('');
  const [wishImage, setWishImage] = useState<string | null>(null);
  const [wishMarketplace, setWishMarketplace] = useState<string | null>(null);
  const [parsingLink, setParsingLink] = useState(false);

  // Анти-пары
  const [exclFrom, setExclFrom] = useState('');
  const [exclTo, setExclTo] = useState('');

  // Анонимный чат
  const [chatTab, setChatTab] = useState<'to_target' | 'to_santa'>('to_target');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadMessages = useCallback(async (roomId: string, myPartId: string) => {
    const { data } = await supabase
      .from('anonymous_messages')
      .select('*')
      .eq('room_id', roomId)
      .or(`sender_participant_id.eq.${myPartId},recipient_participant_id.eq.${myPartId}`)
      .order('created_at', { ascending: true });
    setMessages((data as ChatMessage[]) || []);
  }, []);

  const loadRoomData = useCallback(async () => {
    if (!code) return;
    setLoading(true);

    const deviceToken = getOrCreateDeviceToken();
    const { data: user } = await supabase
      .from('users')
      .select('id, display_name')
      .eq('device_token', deviceToken)
      .maybeSingle();

    if (user) {
      setCurrentUserId(user.id);
      setJoinName((prev) => prev || user.display_name);
    }

    const { data: roomData } = await supabase
      .from('rooms')
      .select('*')
      .eq('invite_code', code)
      .maybeSingle();

    if (!roomData) {
      setRoom(null);
      setLoading(false);
      return;
    }

    setRoom(roomData);

    const { data: parts } = await supabase
      .from('participants')
      .select('*')
      .eq('room_id', roomData.id)
      .order('created_at', { ascending: true });

    const list = parts || [];
    setParticipants(list);

    const myPart = user ? list.find((p) => p.user_id === user.id) || null : null;
    setMe(myPart);

    if (roomData.status === 'lobby') {
      setActiveSection('participants');
    } else if (myPart && !myPart.target_participant_id) {
      setActiveSection('wishlist');
    }

    if (myPart) {
      const { data: mineWish } = await supabase
        .from('wishlist_items')
        .select('*')
        .eq('participant_id', myPart.id)
        .order('created_at', { ascending: false });
      setMyWishlist((mineWish as WishlistItem[]) || []);

      const santaPart = list.find((p) => p.target_participant_id === myPart.id) || null;
      setMySanta(santaPart);

      if (myPart.target_participant_id) {
        const targetPart = list.find((p) => p.id === myPart.target_participant_id) || null;
        setTarget(targetPart);
        if (targetPart) {
          const { data: tWish } = await supabase
            .from('wishlist_items')
            .select('*')
            .eq('participant_id', targetPart.id)
            .order('created_at', { ascending: false });
          setTargetWishlist((tWish as WishlistItem[]) || []);
        }
      } else {
        setTarget(null);
        setTargetWishlist([]);
      }

      await loadMessages(roomData.id, myPart.id);
    }

    setLoading(false);
  }, [code, loadMessages]);

  useEffect(() => {
    loadRoomData();
  }, [loadRoomData]);

  useEffect(() => {
    if (!room || !me || room.status !== 'drawn') return;
    const interval = setInterval(() => {
      loadMessages(room.id, me.id);
    }, 5000);
    return () => clearInterval(interval);
  }, [room, me, loadMessages]);

  async function ensureUser(name: string) {
    const deviceToken = getOrCreateDeviceToken();
    let { data: user } = await supabase
      .from('users')
      .select('*')
      .eq('device_token', deviceToken)
      .maybeSingle();

    if (!user) {
      const { data: created, error } = await supabase
        .from('users')
        .insert({ device_token: deviceToken, display_name: name.trim() })
        .select()
        .single();
      if (error) throw error;
      user = created;
    }
    setCurrentUserId(user.id);
    return user;
  }

  async function handleSelfJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!room || !joinName.trim()) return;
    setJoining(true);
    try {
      const user = await ensureUser(joinName.trim());
      const { error } = await supabase.from('participants').insert({
        room_id: room.id,
        user_id: user.id,
        name: joinName.trim(),
        pin_code: joinPin.trim() ? joinPin.trim() : null,
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      });
      if (error) throw error;
      await loadRoomData();
    } catch (err: any) {
      alert('Ошибка входа: ' + err.message);
    } finally {
      setJoining(false);
    }
  }

  async function handleClaimExisting(e: React.FormEvent) {
    e.preventDefault();
    if (!room || !selectedExistingId) return;
    const candidate = participants.find((p) => p.id === selectedExistingId);
    if (!candidate) return;

    if (candidate.pin_code && candidate.pin_code !== joinPin.trim()) {
      alert('Неверный 4-значный ПИН-код!');
      return;
    }

    setJoining(true);
    try {
      const user = await ensureUser(candidate.name);
      const { error } = await supabase
        .from('participants')
        .update({
          user_id: user.id,
          is_claimed: true,
          claimed_at: new Date().toISOString(),
        })
        .eq('id', candidate.id);
      if (error) throw error;
      await loadRoomData();
    } catch (err: any) {
      alert('Ошибка привязки профиля: ' + err.message);
    } finally {
      setJoining(false);
    }
  }

  async function handleAddParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!room || !newMemberName.trim()) return;
    const { error } = await supabase.from('participants').insert({
      room_id: room.id,
      name: newMemberName.trim(),
      pin_code: room.require_pin && newMemberPin.trim() ? newMemberPin.trim() : null,
    });
    if (error) {
      alert('Ошибка добавления: ' + error.message);
      return;
    }
    setNewMemberName('');
    setNewMemberPin('');
    await loadRoomData();
  }

  async function handleRemoveParticipant(id: string) {
    await supabase.from('participants').delete().eq('id', id);
    await loadRoomData();
  }

  async function handleAddExclusion() {
    if (!exclFrom || !exclTo || exclFrom === exclTo) return;
    const person = participants.find((p) => p.id === exclFrom);
    if (!person) return;
    const updated = Array.from(new Set([...(person.excluded_participant_ids || []), exclTo]));
    await supabase
      .from('participants')
      .update({ excluded_participant_ids: updated })
      .eq('id', exclFrom);
    setExclFrom('');
    setExclTo('');
    await loadRoomData();
  }

  async function handleDrawNames() {
    if (!room) return;
    if (participants.length < 3) {
      alert('Для жеребьёвки нужно минимум 3 участника.');
      return;
    }

    const n = participants.length;
    const ids = participants.map((p) => p.id);
    const exclMap = new Map<string, Set<string>>();
    for (const p of participants) {
      exclMap.set(p.id, new Set(p.excluded_participant_ids || []));
    }

    let cycle: string[] | null = null;
    for (let attempt = 0; attempt < 500; attempt++) {
      const shuffled = [...ids];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      let valid = true;
      for (let i = 0; i < n; i++) {
        const giver = shuffled[i];
        const receiver = shuffled[(i + 1) % n];
        if (giver === receiver || exclMap.get(giver)?.has(receiver)) {
          valid = false;
          break;
        }
      }

      if (valid) {
        cycle = shuffled;
        break;
      }
    }

    if (!cycle) {
      alert('Не удалось подобрать пары с такими исключениями — сними часть запретов.');
      return;
    }

    for (let i = 0; i < n; i++) {
      const giver = cycle[i];
      const receiver = cycle[(i + 1) % n];
      await supabase
        .from('participants')
        .update({ target_participant_id: receiver })
        .eq('id', giver);
    }

    await supabase.from('rooms').update({ status: 'drawn' }).eq('id', room.id);
    setPassIndex(0);
    setRevealedInPass(false);
    setTargetRevealed(false);
    setActiveSection('target');
    await loadRoomData();

    if (room.mode === 'offline_hybrid') {
      setOfflineCircleOpen(true);
    }
  }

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
    if (!me || !wishTitle.trim()) return;
    const itemType = wishCategory === 'link' && wishUrl.trim() ? 'link' : wishCategory;
    const { error } = await supabase.from('wishlist_items').insert({
      participant_id: me.id,
      item_type: itemType,
      title: wishTitle.trim(),
      url: wishCategory === 'link' ? wishUrl.trim() || null : null,
      image_url: wishCategory === 'link' ? wishImage : null,
      price_kzt: wishCategory !== 'tag' && wishPrice ? parseInt(wishPrice, 10) : null,
      marketplace: wishCategory === 'link' ? wishMarketplace : null,
    });
    if (error) {
      alert('Ошибка сохранения желания: ' + error.message);
      return;
    }
    setWishTitle('');
    setWishPrice('');
    setWishUrl('');
    setWishImage(null);
    setWishMarketplace(null);
    await loadRoomData();
  }

  async function handleDeleteWish(id: string) {
    await supabase.from('wishlist_items').delete().eq('id', id);
    await loadRoomData();
  }

  async function handleUpdateGiftStatus(status: string) {
    if (!me) return;
    await supabase.from('participants').update({ gift_status: status }).eq('id', me.id);
    await loadRoomData();
  }

  async function handleSendMessage(textToSend?: string) {
    const body = (textToSend ?? chatInput).trim();
    if (!room || !me || !body) return;

    const recipient = chatTab === 'to_target' ? target : mySanta;
    const channel = chatTab === 'to_target' ? 'santa_to_target' : 'target_to_santa';
    if (!recipient) return;

    setSendingMsg(true);
    try {
      const { error } = await supabase.from('anonymous_messages').insert({
        room_id: room.id,
        sender_participant_id: me.id,
        recipient_participant_id: recipient.id,
        channel,
        body,
      });
      if (error) throw error;
      if (!textToSend) setChatInput('');
      await loadMessages(room.id, me.id);
    } catch (err: any) {
      alert('Ошибка отправки сообщения: ' + err.message);
    } finally {
      setSendingMsg(false);
    }
  }

  function copyInviteLink() {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/room/${code}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center text-xs font-semibold text-stone-500">
        Открываем праздничную комнату...
      </main>
    );
  }

  if (!room) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <p className="font-extrabold text-lg mb-2">Комната не найдена</p>
        <a href="/" className="text-sm font-semibold text-[#D93829] underline">
          Вернуться на главный экран
        </a>
      </main>
    );
  }

  const isOrganizer = Boolean(currentUserId && room.organizer_user_id === currentUserId);
  const passPerson = participants[passIndex] || null;
  const passTarget = passPerson?.target_participant_id
    ? participants.find((p) => p.id === passPerson.target_participant_id) || null
    : null;
  const unclaimedParticipants = participants.filter((p) => !p.is_claimed);
  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/room/${code}` : '';

  // Изолированный экран офлайн-круга только для организатора[cite: 11]
  if (isOrganizer && offlineCircleOpen && room.status === 'drawn' && passPerson) {
    return (
      <main className="min-h-screen flex flex-col justify-between p-4">
        <div className="max-w-md w-full mx-auto pt-4 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900 bg-amber-200/80 px-3.5 py-1.5 rounded-full">
              Офлайн-круг • {passIndex + 1} из {participants.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setRevealedInPass(false);
                setShowQrForCurrent(false);
                setOfflineCircleOpen(false);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-stone-700 bg-white border border-stone-200 px-3 py-1.5 rounded-2xl shadow-sm"
            >
              <X className="w-3.5 h-3.5" />
              <span>Завершить</span>
            </button>
          </div>

          <div className="bg-gradient-to-b from-[#154734] to-[#0F3325] text-white rounded-3xl p-6 shadow-xl space-y-6 border border-amber-300/20">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowQrForCurrent(!showQrForCurrent)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200 bg-white/10 hover:bg-white/15 px-3 py-1.5 rounded-xl"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{showQrForCurrent ? 'Скрыть QR' : 'QR для своего телефона'}</span>
              </button>
            </div>

            {showQrForCurrent && (
              <div className="bg-white text-stone-900 rounded-2xl p-4 text-center space-y-2">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(shareUrl)}`}
                  alt="QR-код комнаты"
                  className="w-40 h-40 mx-auto rounded-xl"
                />
                <p className="text-xs text-stone-500">
                  Отсканируй камерой, чтобы продолжить игру у себя[cite: 6]
                </p>
              </div>
            )}

            <div className="text-center py-4">
              <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300/80 mb-2">
                Передай телефон участнику
              </p>
              <p className="text-3xl font-extrabold">{passPerson.name}</p>
            </div>

            {!revealedInPass ? (
              <div className="space-y-3">
                {passPerson.pin_code && (
                  <input
                    type="password"
                    maxLength={4}
                    placeholder="Введи свой 4-значный ПИН"
                    value={passPinInput}
                    onChange={(e) => setPassPinInput(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-white/10 border border-white/20 text-white placeholder:text-white/50 text-sm text-center"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (passPerson.pin_code && passPerson.pin_code !== passPinInput.trim()) {
                      alert('Неверный ПИН-код');
                      return;
                    }
                    setPassPinInput('');
                    setRevealedInPass(true);
                  }}
                  className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] text-white font-bold py-3.5 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg"
                >
                  <Eye className="w-4 h-4" />
                  <span>Я {passPerson.name} — распечатать конверт</span>
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="bg-amber-50 text-stone-900 border-2 border-amber-300 rounded-2xl p-5 text-center">
                  <p className="text-xs font-semibold text-stone-500">Ты даришь подарок:</p>
                  <p className="text-2xl font-extrabold text-[#D93829] mt-1">
                    {passTarget ? passTarget.name : '—'}
                  </p>
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRevealedInPass(false)}
                    className="flex-1 bg-white/15 hover:bg-white/20 text-white font-bold py-3 rounded-2xl text-xs flex items-center justify-center gap-1.5"
                  >
                    <EyeOff className="w-4 h-4" />
                    <span>Скрыть</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRevealedInPass(false);
                      setShowQrForCurrent(false);
                      if (passIndex + 1 >= participants.length) {
                        setOfflineCircleOpen(false);
                      } else {
                        setPassIndex((prev) => prev + 1);
                      }
                    }}
                    className="flex-1 bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold py-3 rounded-2xl text-xs"
                  >
                    {passIndex + 1 >= participants.length
                      ? 'Завершить круг ✓'
                      : 'Передать дальше →'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  const activeChannelMessages = messages.filter((m) => {
    if (!me) return false;
    if (chatTab === 'to_target') {
      return (
        (m.channel === 'santa_to_target' && m.sender_participant_id === me.id) ||
        (m.channel === 'target_to_santa' && m.recipient_participant_id === me.id)
      );
    } else {
      return (
        (m.channel === 'target_to_santa' && m.sender_participant_id === me.id) ||
        (m.channel === 'santa_to_target' && m.recipient_participant_id === me.id)
      );
    }
  });

  const linkItems = myWishlist.filter((i) => i.item_type === 'link' || (!i.item_type && i.url));
  const tagItems = myWishlist.filter((i) => i.item_type === 'tag');
  const manualItems = myWishlist.filter(
    (i) => i.item_type === 'manual' || (!i.item_type && !i.url)
  );

  const currentGiftStepObj =
    GIFT_STEPS.find((s) => s.id === (me?.gift_status || 'thinking')) || GIFT_STEPS[0];

  return (
    <main className="min-h-screen pb-10">
      <div className="max-w-md mx-auto px-4 pt-5 space-y-4">
        {/* Верхняя навигация */}
        <div className="flex items-center justify-between">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900 bg-white/80 px-3 py-1.5 rounded-xl border border-amber-900/10"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Все игры</span>
          </a>

          <button
            onClick={copyInviteLink}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-white border border-amber-900/15 px-3 py-1.5 rounded-xl shadow-sm hover:bg-amber-50/60 transition"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#154734]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#D93829]" />
            )}
            <span>{copied ? 'Ссылка скопирована!' : `Код: ${room.invite_code}`}</span>
          </button>
        </div>

        {/* Шапка комнаты в стиле праздничного билета (Gift Pass) */}
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#154734] to-[#1E5D45] text-white p-5 shadow-md">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
            <span>{room.mode === 'offline_hybrid' ? 'Офлайн-круг → Онлайн' : 'Онлайн-комната'}</span>
            <span className="bg-white/15 text-white px-2.5 py-0.5 rounded-full">
              {room.status === 'drawn' ? 'Идёт игра 🎄' : 'Сбор игроков'}
            </span>
          </div>

          <h1 className="text-xl font-extrabold">{room.title}</h1>

          <div className="flex items-center gap-3 text-xs text-emerald-100/90 mt-2 pt-2.5 border-t border-white/15">
            <span className="font-semibold text-amber-200">
              {room.budget_kzt
                ? `Бюджет: ${room.budget_kzt.toLocaleString('ru-RU')} ₸`
                : 'Без лимита бюджета'}
            </span>
            <span>•</span>
            <span>Участников: {participants.length}</span>
          </div>
        </header>

        {/* Вход в комнату */}
        {!me && (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
            {room.mode === 'online' ? (
              <form onSubmit={handleSelfJoin} className="space-y-3">
                <h2 className="font-extrabold text-base">Запишись в игру</h2>
                <p className="text-xs text-stone-500">
                  Укажи имя, под которым тебя узнают друзья или одноклассники.
                </p>
                <input
                  type="text"
                  required
                  placeholder="Твоё имя (например: Амина)"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 bg-stone-50/60 text-sm"
                />
                <button
                  type="submit"
                  disabled={joining}
                  className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] text-white font-bold py-3 rounded-2xl text-sm shadow-sm"
                >
                  {joining ? 'Входим...' : 'Войти в комнату 🎄'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleClaimExisting} className="space-y-3">
                <h2 className="font-extrabold text-base">Найди себя в списке</h2>
                <p className="text-xs text-stone-500">
                  Выбери своё имя после офлайн-круга, чтобы закрепить профиль за телефоном[cite: 6].
                </p>
                <select
                  value={selectedExistingId}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm bg-white"
                >
                  <option value="">— Выбери своё имя —</option>
                  {unclaimedParticipants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {room.require_pin && (
                  <input
                    type="password"
                    maxLength={4}
                    placeholder="4-значный ПИН-код (если задавал)"
                    value={joinPin}
                    onChange={(e) => setJoinPin(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                  />
                )}
                <button
                  type="submit"
                  disabled={joining || !selectedExistingId}
                  className="w-full bg-[#154734] hover:bg-[#103829] disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-sm"
                >
                  {joining ? 'Привязываем...' : 'Забрать мой профиль'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ВНУТРЕННИЕ ВКЛАДКИ КОМНАТЫ */}
        {me && (
          <div className="grid grid-cols-4 gap-1.5 bg-white border border-amber-900/10 p-1.5 rounded-2xl shadow-sm">
            {room.status === 'drawn' && target && (
              <button
                type="button"
                onClick={() => setActiveSection('target')}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition ${
                  activeSection === 'target'
                    ? 'bg-[#D93829] text-white shadow-sm'
                    : 'text-stone-600 hover:bg-stone-50'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Подопечный</span>
              </button>
            )}

            {room.status === 'drawn' && (
              <button
                type="button"
                onClick={() => setActiveSection('chat')}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition ${
                  activeSection === 'chat'
                    ? 'bg-[#D93829] text-white shadow-sm'
                    : 'text-stone-600 hover:bg-stone-50'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Чат</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveSection('wishlist')}
              className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition ${
                activeSection === 'wishlist'
                  ? 'bg-[#D93829] text-white shadow-sm'
                  : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Вишлист</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('participants')}
              className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition ${
                activeSection === 'participants'
                  ? 'bg-[#D93829] text-white shadow-sm'
                  : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Участники</span>
            </button>
          </div>
        )}

        {/* 1. ПОДОПЕЧНЫЙ: СЕКРЕТНЫЙ КОНВЕРТ САНТЫ + ПРОГРЕСС ПОДАРКА + ВИШЛИСТ */}
        {me && room.status === 'drawn' && target && activeSection === 'target' && (
          <div className="space-y-4">
            {/* Секретный конверт с золотой сургучной печатью */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#154734] via-[#1B5840] to-[#113829] text-white p-5 shadow-lg border border-amber-300/25 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300 uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  <span>Секретный конверт Санты</span>
                </div>

                {targetRevealed && (
                  <button
                    type="button"
                    onClick={() => setTargetRevealed(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white transition"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Спрятать</span>
                  </button>
                )}
              </div>

              {targetRevealed ? (
                <div className="bg-amber-50 text-stone-900 rounded-2xl p-4 border-2 border-amber-300 shadow-inner">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Ты готовишь подарок для:
                  </p>
                  <p className="text-2xl font-extrabold text-[#D93829] mt-0.5">{target.name}</p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setTargetRevealed(true)}
                  className="w-full py-5 px-4 rounded-2xl border border-amber-300/35 bg-white/8 hover:bg-white/15 flex flex-col items-center justify-center gap-2.5 transition group"
                >
                  <span className="animate-seal-pulse w-11 h-11 rounded-full bg-gradient-to-br from-[#D93829] to-[#A62216] border-2 border-amber-300 flex items-center justify-center shadow-md">
                    <Gift className="w-5 h-5 text-amber-200" />
                  </span>
                  <span className="text-xs font-extrabold text-amber-100">
                    Нажми на печать, чтобы открыть имя подопечного
                  </span>
                </button>
              )}

              {/* Пошаговый трекер прогресса подарка */}
              <div className="bg-black/20 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-amber-200">Прогресс подарка</span>
                  <span className="text-emerald-100/80">{currentGiftStepObj.hint}</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {GIFT_STEPS.map((st) => {
                    const isActive = (me.gift_status || 'thinking') === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleUpdateGiftStatus(st.id)}
                        className={`py-2 px-2 rounded-xl text-xs font-bold transition ${
                          isActive
                            ? 'bg-amber-400 text-stone-950 shadow-sm'
                            : 'bg-white/10 text-white/80 hover:bg-white/15'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Вишлист подопечного */}
            <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-base text-stone-900">
                  Вишлист подопечного
                </h2>
                <span className="text-xs font-bold text-stone-400">
                  {targetWishlist.length} идей
                </span>
              </div>

              {targetWishlist.length === 0 ? (
                <div className="bg-amber-50/70 border border-amber-200/70 rounded-2xl p-4 text-xs text-stone-600 space-y-2">
                  <p className="font-semibold">Подопечный пока не заполнил вишлист.</p>
                  <button
                    type="button"
                    onClick={() => setActiveSection('chat')}
                    className="inline-flex items-center gap-1 font-bold text-[#D93829] hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Спросить анонимно в чате →</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {targetWishlist.map((item) => {
                    const overBudget =
                      room.budget_kzt && item.price_kzt && item.price_kzt > room.budget_kzt;

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-2xl bg-stone-50/80 border border-stone-200/80 flex items-center gap-3"
                      >
                        {item.image_url && (
                          <img
                            src={item.image_url}
                            alt={item.title}
                            className="w-12 h-12 rounded-xl object-cover bg-white border border-stone-200 shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-stone-900 truncate">{item.title}</p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-0.5">
                            {item.marketplace && (
                              <span className="font-bold text-[#154734]">{item.marketplace}</span>
                            )}
                            {item.price_kzt && (
                              <span className={overBudget ? 'text-amber-700 font-semibold' : ''}>
                                {item.price_kzt.toLocaleString('ru-RU')} ₸
                              </span>
                            )}
                          </div>
                        </div>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-white bg-[#D93829] px-3 py-1.5 rounded-xl inline-flex items-center gap-1 shrink-0"
                          >
                            <span>Смотреть</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. АНОНИМНЫЙ ЧАТ */}
        {me && room.status === 'drawn' && activeSection === 'chat' && (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 font-extrabold text-base">
              <MessageCircle className="w-4 h-4 text-[#D93829]" />
              <span>Анонимный чат</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setChatTab('to_target')}
                className={`py-2 px-2 rounded-xl text-xs font-bold transition ${
                  chatTab === 'to_target'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Мой подопечный
              </button>
              <button
                type="button"
                onClick={() => setChatTab('to_santa')}
                className={`py-2 px-2 rounded-xl text-xs font-bold transition ${
                  chatTab === 'to_santa'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Мой Тайный Санта
              </button>
            </div>

            <p className="text-[11px] text-stone-500 bg-amber-50/70 px-3 py-2 rounded-xl">
              {chatTab === 'to_target'
                ? 'Пишешь подопечному инкогнито — он видит тебя как «Тайный Санта».'
                : 'Отвечаешь своему Тайному Санте анонимно[cite: 11].'}
            </p>

            {chatTab === 'to_target' && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Какой у тебя размер одежды?',
                  'Какие сладости любишь?',
                  'Есть аллергия на что-то?',
                  'Какой цвет больше нравится?',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSendMessage(q)}
                    className="text-[11px] font-semibold bg-stone-100 hover:bg-amber-100/70 text-stone-700 px-2.5 py-1 rounded-full transition"
                  >
                    + {q}
                  </button>
                ))}
              </div>
            )}

            <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-3 max-h-64 overflow-y-auto space-y-2.5">
              {activeChannelMessages.length === 0 ? (
                <p className="text-xs text-stone-400 text-center py-6">
                  Сообщений пока нет — напиши первым!
                </p>
              ) : (
                activeChannelMessages.map((msg) => {
                  const isMine = msg.sender_participant_id === me.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <span className="text-[10px] font-semibold text-stone-400 mb-0.5 px-1">
                        {isMine
                          ? 'Ты'
                          : chatTab === 'to_target'
                          ? 'Подопечный'
                          : 'Твой Тайный Санта'}
                      </span>
                      <div
                        className={`px-3.5 py-2 rounded-2xl text-xs max-w-[82%] leading-relaxed ${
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                placeholder="Написать сообщение..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
              />
              <button
                type="submit"
                disabled={sendingMsg || !chatInput.trim()}
                className="bg-[#D93829] hover:bg-[#c02f21] disabled:opacity-50 text-white px-4 py-2.5 rounded-2xl flex items-center justify-center shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* 3. МОЙ ВИШЛИСТ */}
        {me && activeSection === 'wishlist' && (
          <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-base">Мой вишлист</h2>
              {parsingLink && (
                <span className="text-[11px] font-semibold text-[#D93829] flex items-center gap-1">
                  <Sparkles className="w-3 h-3 animate-spin" />
                  <span>Загружаем карточку...</span>
                </span>
              )}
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
                  placeholder="Вставь ссылку с Kaspi / WB / Ozon"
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
                    ? 'Например: сладкое, книги, аниме, спорт'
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
                  className="bg-[#154734] hover:bg-[#103829] text-white font-bold px-4 py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить</span>
                </button>
              </div>
            </form>

            {myWishlist.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-stone-100">
                {linkItems.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Ссылки и маркетплейсы
                    </p>
                    {linkItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-xs bg-stone-50 px-3 py-2.5 rounded-2xl border border-stone-200/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.image_url && (
                            <img
                              src={item.image_url}
                              alt={item.title}
                              className="w-9 h-9 rounded-xl object-cover bg-white border border-stone-200 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold truncate">{item.title}</p>
                            <p className="text-[11px] text-stone-500">
                              {item.marketplace ? `${item.marketplace} • ` : ''}
                              {item.price_kzt ? `${item.price_kzt.toLocaleString('ru-RU')} ₸` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteWish(item.id)}
                          className="text-stone-400 hover:text-red-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {manualItems.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Идеи подарков
                    </p>
                    {manualItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-xs bg-stone-50 px-3 py-2.5 rounded-2xl border border-stone-200/70"
                      >
                        <div>
                          <span className="font-bold">{item.title}</span>
                          {item.price_kzt && (
                            <span className="text-stone-500 ml-2">
                              {item.price_kzt.toLocaleString('ru-RU')} ₸
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteWish(item.id)}
                          className="text-stone-400 hover:text-red-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {tagItems.length > 0 && (
                  <div className="space-y-1.5">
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
              </div>
            )}
          </div>
        )}

        {/* 4. УЧАСТНИКИ И ЖЕРЕБЬЁВКА */}
        {(!me || activeSection === 'participants') && (
          <div className="space-y-4">
            {/* Понятный чек-лист подготовки в лобби */}
            {room.status === 'lobby' && (
              <div className="bg-amber-50/90 border border-amber-200/80 rounded-3xl p-4 space-y-2">
                <p className="text-xs font-extrabold text-amber-950">
                  Чек-лист перед стартом игры:
                </p>
                <div className="space-y-1.5 text-xs text-stone-700">
                  <div className="flex items-center gap-2">
                    {participants.length >= 3 ? (
                      <CheckCircle2 className="w-4 h-4 text-[#154734] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <span>Собрать минимум 3 участников (сейчас: {participants.length})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {myWishlist.length > 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-[#154734] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <span>Заполнить свой вишлист (добавлено: {myWishlist.length})</span>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#154734]" />
                  <span>Участники ({participants.length})</span>
                </h2>
              </div>

              {isOrganizer && room.mode === 'offline_hybrid' && room.status === 'drawn' && (
                <button
                  type="button"
                  onClick={() => {
                    setPassIndex(0);
                    setRevealedInPass(false);
                    setOfflineCircleOpen(true);
                  }}
                  className="w-full bg-amber-100/80 hover:bg-amber-100 text-amber-950 font-bold py-3 px-4 rounded-2xl text-xs flex items-center justify-center gap-2 transition"
                >
                  <Smartphone className="w-4 h-4 text-[#D93829]" />
                  <span>Открыть офлайн-круг (передать телефон по кругу)[cite: 11]</span>
                </button>
              )}

              {room.status === 'lobby' && (
                <form onSubmit={handleAddParticipant} className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Имя участника для круга..."
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                    />
                    {room.require_pin && (
                      <input
                        type="text"
                        maxLength={4}
                        placeholder="ПИН"
                        value={newMemberPin}
                        onChange={(e) => setNewMemberPin(e.target.value)}
                        className="w-20 px-2.5 py-2.5 rounded-2xl border border-stone-200 text-sm text-center"
                      />
                    )}
                    <button
                      type="submit"
                      className="bg-stone-900 text-white px-4 py-2.5 rounded-2xl text-xs font-bold"
                    >
                      Добавить
                    </button>
                  </div>
                </form>
              )}

              <div className="flex flex-wrap gap-2">
                {participants.map((p) => (
                  <div
                    key={p.id}
                    className="inline-flex items-center gap-1.5 bg-stone-100/90 border border-stone-200/60 px-3 py-1.5 rounded-full text-xs font-bold text-stone-800"
                  >
                    <span>{p.name}</span>
                    {p.is_claimed && (
                      <span className="w-2 h-2 rounded-full bg-[#154734]" title="Привязал телефон" />
                    )}
                    {room.status === 'lobby' && isOrganizer && p.user_id !== currentUserId && (
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(p.id)}
                        className="text-stone-400 hover:text-red-600"
                        title="Удалить"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {room.status === 'lobby' && participants.length >= 3 && (
                <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2">
                  <p className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    <span>Запретить пару (не выпадают друг другу)</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={exclFrom}
                      onChange={(e) => setExclFrom(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-stone-200 text-xs bg-white"
                    >
                      <option value="">Кто не дарит...</option>
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={exclTo}
                      onChange={(e) => setExclTo(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-stone-200 text-xs bg-white"
                    >
                      <option value="">Кому не дарит...</option>
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddExclusion}
                    className="w-full bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 py-2 rounded-xl text-xs font-bold"
                  >
                    Добавить исключение
                  </button>
                </div>
              )}

              {room.status === 'lobby' && isOrganizer && (
                <button
                  type="button"
                  onClick={handleDrawNames}
                  className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 text-white font-extrabold py-3.5 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-md shadow-red-900/20"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>Запустить жеребьёвку ({participants.length} чел.) 🎄</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
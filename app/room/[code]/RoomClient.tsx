'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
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
  Unlock,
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
  RefreshCw,
  UserPlus,
  CalendarClock,
  PartyPopper,
  ArrowRight,
  BookmarkCheck,
  Ban,
  Share2,
  Download,
  AlertTriangle,
  RotateCcw,
  UserCheck,
} from 'lucide-react';
import { supabase, getOrCreateDeviceToken } from '../../../lib/supabase';
import { useLanguage } from '../../../components/LanguageProvider';

interface Room {
  id: string;
  invite_code: string;
  title: string;
  budget_kzt: number | null;
  mode: string;
  custom_pairs_source?: 'organizer' | 'self_pick' | null;
  transition_to_online: boolean;
  require_pin: boolean;
  status: string;
  organizer_user_id: string | null;
  exchange_date?: string | null;
  santas_revealed?: boolean | null;
  allow_group_chat_after_draw?: boolean | null;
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
  item_type?: 'link' | 'manual' | 'tag' | 'avoid';
  title: string;
  url: string | null;
  image_url: string | null;
  price_kzt: number | null;
  marketplace: string | null;
  reserved_by_participant_id?: string | null;
}

interface ChatMessage {
  id: string;
  room_id: string;
  sender_participant_id: string;
  recipient_participant_id: string;
  channel: 'santa_to_target' | 'target_to_santa' | 'group_lobby';
  body: string;
  created_at: string;
}

interface UserRoomOption {
  room: Room;
  participantId: string;
}

type SectionCategory = 'target' | 'chat' | 'wishlist' | 'participants';

const GIFT_STEPS = [
  { id: 'thinking', step: 1, label: 'Выбираю', hint: 'Изучи вишлист и идеи подопечного' },
  { id: 'bought', step: 2, label: 'Купил', hint: 'Отлично! Осталось красиво упаковать' },
  { id: 'wrapped', step: 3, label: 'Упаковал 🎁', hint: 'Подарок готов ко дню вручения!' },
];

const SANTA_STATUS_STEPS = [
  {
    id: 'thinking',
    label: 'Выбирает',
    desc: 'Твой Тайный Санта изучает твой вишлист и подбирает идею',
  },
  {
    id: 'bought',
    label: 'Купил',
    desc: 'Подарок уже куплен! Скоро начнётся упаковка',
  },
  {
    id: 'wrapped',
    label: 'Упакован 🎁',
    desc: 'Подарок упакован и полностью готов ко дню вручения!',
  },
];

const AUTO_HIDE_SECONDS = 10;

function buildValidCycle(
  list: { id: string; excluded_participant_ids?: string[] | null }[]
): string[] | null {
  const n = list.length;
  if (n < 3) return null;

  const ids = list.map((p) => p.id);
  const exclMap = new Map<string, Set<string>>();
  for (const p of list) {
    exclMap.set(p.id, new Set(p.excluded_participant_ids || []));
  }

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

    if (valid) return shuffled;
  }

  return null;
}

function formatDateInputValue(isoOrDate?: string | null): string {
  if (!isoOrDate) return '';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export default function RoomClient({ code }: { code: string }) {
  const { t } = useLanguage();
  const router = useRouter();

  const [room, setRoom] = useState<Room | null>(null);
  const [otherRooms, setOtherRooms] = useState<UserRoomOption[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [me, setMe] = useState<Participant | null>(null);
  const [target, setTarget] = useState<Participant | null>(null);
  const [mySanta, setMySanta] = useState<Participant | null>(null);
  const [targetWishlist, setTargetWishlist] = useState<WishlistItem[]>([]);
  const [myWishlist, setMyWishlist] = useState<WishlistItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);

  const [activeSection, setActiveSection] = useState<SectionCategory>('target');
  const [targetRevealed, setTargetRevealed] = useState(false);

  // Таймер до дня вручения и раскрытие всех Сант
  const [exchangeDate, setExchangeDate] = useState<string | null>(null);
  const [editingDate, setEditingDate] = useState(false);
  const [dateInput, setDateInput] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [santasRevealed, setSantasRevealed] = useState(false);

  // Экран входа и привязки профиля
  const [joinName, setJoinName] = useState('');
  const [joinPin, setJoinPin] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [selectedPaperTargetId, setSelectedPaperTargetId] = useState('');
  const [forceNewJoinInLobby, setForceNewJoinInLobby] = useState(false);
  const [joining, setJoining] = useState(false);
  const [resettingParticipantId, setResettingParticipantId] = useState<string | null>(null);

  // Добавление участника организатором
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPin, setNewMemberPin] = useState('');
  const [lateMemberName, setLateMemberName] = useState('');
  const [lateMemberPin, setLateMemberPin] = useState('');
  const [adminActionBusy, setAdminActionBusy] = useState(false);

  // Офлайн-круг организатора (с защитой от подглядывания)
  const [offlineCircleOpen, setOfflineCircleOpen] = useState(false);
  const [passIndex, setPassIndex] = useState(0);
  const [revealedInPass, setRevealedInPass] = useState(false);
  const [passPinInput, setPassPinInput] = useState('');
  const [showQrForCurrent, setShowQrForCurrent] = useState(false);
  const [hideCountdown, setHideCountdown] = useState(AUTO_HIDE_SECONDS);
  const [viewedInSession, setViewedInSession] = useState<string[]>([]);

  // Вишлист, импорт между комнатами и анти-вишлист
  const [wishCategory, setWishCategory] = useState<'link' | 'manual' | 'tag'>('link');
  const [wishTitle, setWishTitle] = useState('');
  const [wishPrice, setWishPrice] = useState('');
  const [wishUrl, setWishUrl] = useState('');
  const [wishImage, setWishImage] = useState<string | null>(null);
  const [wishMarketplace, setWishMarketplace] = useState<string | null>(null);
  const [parsingLink, setParsingLink] = useState(false);
  const [avoidTitle, setAvoidTitle] = useState('');
  const [reservingItemId, setReservingItemId] = useState<string | null>(null);

  const [importSourcePartId, setImportSourcePartId] = useState('');
  const [importSourceItems, setImportSourceItems] = useState<WishlistItem[]>([]);
  const [onlyWithinBudget, setOnlyWithinBudget] = useState(true);
  const [importingWish, setImportingWish] = useState(false);
  const [importStatusMsg, setImportStatusMsg] = useState<string | null>(null);

  // Анти-пары
  const [exclFrom, setExclFrom] = useState('');
  const [exclTo, setExclTo] = useState('');

  // Анонимный чат (личный + групповой чат команды)
  const [chatTab, setChatTab] = useState<'to_target' | 'to_santa'>('to_target');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [togglingGroupChat, setTogglingGroupChat] = useState(false);

  const resolveCurrentUser = useCallback(async () => {
    const deviceToken = getOrCreateDeviceToken();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (authUser) {
      const { data: byAuth } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('auth_user_id', authUser.id)
        .maybeSingle();

      if (byAuth) return byAuth;
    }

    const { data: byDevice } = await supabase
      .from('users')
      .select('id, display_name')
      .eq('device_token', deviceToken)
      .maybeSingle();

    return byDevice || null;
  }, []);

  const loadMessages = useCallback(
    async (roomId: string, myPartId: string, roomStatus: string, allowAfterDraw: boolean) => {
      const queries: PromiseLike<ChatMessage[]>[] = [];

      if (roomStatus === 'lobby' || allowAfterDraw) {
        queries.push(
          supabase
            .from('anonymous_messages')
            .select('*')
            .eq('room_id', roomId)
            .eq('channel', 'group_lobby')
            .order('created_at', { ascending: true })
            .then(({ data }) => (data as ChatMessage[]) || [])
        );
      }

      if (roomStatus !== 'lobby') {
        queries.push(
          supabase
            .from('anonymous_messages')
            .select('*')
            .eq('room_id', roomId)
            .in('channel', ['santa_to_target', 'target_to_santa'])
            .or(`sender_participant_id.eq.${myPartId},recipient_participant_id.eq.${myPartId}`)
            .order('created_at', { ascending: true })
            .then(({ data }) => (data as ChatMessage[]) || [])
        );
      }

      const chunks = await Promise.all(queries);
      const merged = chunks.flat().sort((a, b) => a.created_at.localeCompare(b.created_at));
      const uniqueMap = new Map<string, ChatMessage>();
      for (const m of merged) {
        uniqueMap.set(m.id, m);
      }
      setMessages(Array.from(uniqueMap.values()));
    },
    []
  );

  const loadRoomData = useCallback(async () => {
    if (!code) return;
    setLoading(true);

    const user = await resolveCurrentUser();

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

    const typedRoom = roomData as Room;
    setRoom(typedRoom);
    setExchangeDate(typedRoom.exchange_date || null);
    setDateInput(formatDateInputValue(typedRoom.exchange_date));
    setSantasRevealed(Boolean(typedRoom.santas_revealed));

    const { data: parts } = await supabase
      .from('participants')
      .select('*')
      .eq('room_id', typedRoom.id)
      .order('created_at', { ascending: true });

    const list = (parts as Participant[]) || [];
    setParticipants(list);

    const myPart = user ? list.find((p) => p.user_id === user.id) || null : null;
    setMe(myPart);

    if (user) {
      const { data: myPartsAll } = await supabase
        .from('participants')
        .select('id, room_id')
        .eq('user_id', user.id);

      const roomIds = Array.from(
        new Set((myPartsAll || []).map((p: any) => p.room_id).filter(Boolean))
      );

      if (roomIds.length > 0) {
        const { data: roomsList } = await supabase
          .from('rooms')
          .select('*')
          .in('id', roomIds)
          .order('created_at', { ascending: false });

        const options: UserRoomOption[] = [];
        for (const r of (roomsList as Room[]) || []) {
          const pMatch = (myPartsAll || []).find((p: any) => p.room_id === r.id);
          if (pMatch) {
            options.push({ room: r, participantId: pMatch.id });
          }
        }
        setOtherRooms(options);
      } else {
        setOtherRooms([]);
      }
    }

    if (typedRoom.status === 'lobby') {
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

      await loadMessages(
        typedRoom.id,
        myPart.id,
        typedRoom.status,
        Boolean(typedRoom.allow_group_chat_after_draw)
      );
    }

    setLoading(false);
  }, [code, loadMessages, resolveCurrentUser]);

  useEffect(() => {
    loadRoomData();
  }, [loadRoomData]);

  useEffect(() => {
    async function fetchSourceWishes() {
      setImportStatusMsg(null);
      if (!importSourcePartId) {
        setImportSourceItems([]);
        return;
      }
      const { data } = await supabase
        .from('wishlist_items')
        .select('*')
        .eq('participant_id', importSourcePartId)
        .neq('item_type', 'avoid')
        .order('created_at', { ascending: false });
      setImportSourceItems((data as WishlistItem[]) || []);
    }
    fetchSourceWishes();
  }, [importSourcePartId]);

  useEffect(() => {
    if (!exchangeDate) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [exchangeDate]);

  useEffect(() => {
    if (!room || !me) return;
    const interval = setInterval(async () => {
      loadMessages(room.id, me.id, room.status, Boolean(room.allow_group_chat_after_draw));

      const { data: freshParts } = await supabase
        .from('participants')
        .select('*')
        .eq('room_id', room.id)
        .order('created_at', { ascending: true });

      if (freshParts) {
        const typedParts = freshParts as Participant[];
        setParticipants(typedParts);
        const updatedSanta =
          typedParts.find((p) => p.target_participant_id === me.id) || null;
        setMySanta(updatedSanta);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [room, me, loadMessages]);

  useEffect(() => {
    if (!offlineCircleOpen || !revealedInPass) return;

    setHideCountdown(AUTO_HIDE_SECONDS);
    const timer = setInterval(() => {
      setHideCountdown((prev) => {
        if (prev <= 1) {
          setRevealedInPass(false);
          return AUTO_HIDE_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setRevealedInPass(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [offlineCircleOpen, revealedInPass]);

  async function handleToggleGroupChatAfterDraw() {
    if (!room || !me) return;
    const isOrg = Boolean(currentUserId && room.organizer_user_id === currentUserId);
    if (!isOrg) return;

    const nextValue = !Boolean(room.allow_group_chat_after_draw);
    setTogglingGroupChat(true);
    try {
      const { error } = await supabase
        .from('rooms')
        .update({ allow_group_chat_after_draw: nextValue })
        .eq('id', room.id);
      if (error) throw error;

      setRoom((prev) => (prev ? { ...prev, allow_group_chat_after_draw: nextValue } : prev));
      await loadMessages(room.id, me.id, room.status, nextValue);
    } catch (err: any) {
      alert('Ошибка переключения группового чата: ' + err.message);
    } finally {
      setTogglingGroupChat(false);
    }
  }

  async function handleImportWishes() {
    if (!me || !room || importSourceItems.length === 0) return;

    const budgetLimit = room.budget_kzt;
    const candidates =
      onlyWithinBudget && budgetLimit
        ? importSourceItems.filter((item) => !item.price_kzt || item.price_kzt <= budgetLimit)
        : importSourceItems;

    if (candidates.length === 0) {
      setImportStatusMsg(t('importEmptySource'));
      return;
    }

    setImportingWish(true);
    setImportStatusMsg(null);
    try {
      const payload = candidates.map((item) => ({
        participant_id: me.id,
        item_type: item.item_type || (item.url ? 'link' : 'manual'),
        title: item.title,
        url: item.url,
        image_url: item.image_url,
        price_kzt: item.price_kzt,
        marketplace: item.marketplace,
      }));

      const { error } = await supabase.from('wishlist_items').insert(payload);
      if (error) throw error;

      setImportStatusMsg(`${t('importDone')} (+${candidates.length})`);
      await loadRoomData();
    } catch (err: any) {
      alert('Ошибка импорта вишлиста: ' + err.message);
    } finally {
      setImportingWish(false);
    }
  }

  async function handleSaveExchangeDate(e: React.FormEvent) {
    e.preventDefault();
    if (!room) return;
    const isoValue = dateInput ? new Date(dateInput).toISOString() : null;
    setExchangeDate(isoValue);
    setEditingDate(false);

    try {
      await supabase.from('rooms').update({ exchange_date: isoValue }).eq('id', room.id);
    } catch {
      // Игнорируем, если колонка ещё не создана в БД
    }
  }

  async function handleToggleRevealAllSantas() {
    if (!room) return;
    if (!santasRevealed && !window.confirm(t('revealAllConfirm'))) {
      return;
    }
    const nextState = !santasRevealed;
    setSantasRevealed(nextState);

    try {
      await supabase.from('rooms').update({ santas_revealed: nextState }).eq('id', room.id);
    } catch {
      // Игнорируем, если колонка santas_revealed ещё не добавлена в БД
    }
  }

  async function ensureUser(name: string) {
    const deviceToken = getOrCreateDeviceToken();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (authUser) {
      const { data: byAuth } = await supabase
        .from('users')
        .select('*')
        .eq('auth_user_id', authUser.id)
        .maybeSingle();

      if (byAuth) {
        setCurrentUserId(byAuth.id);
        return byAuth;
      }
    }

    let { data: user } = await supabase
      .from('users')
      .select('*')
      .eq('device_token', deviceToken)
      .maybeSingle();

    if (!user) {
      const insertPayload: Record<string, any> = {
        device_token: deviceToken,
        display_name: name.trim(),
      };
      if (authUser) {
        insertPayload.auth_user_id = authUser.id;
        insertPayload.email = authUser.email ?? null;
      }

      const { data: created, error } = await supabase
        .from('users')
        .insert(insertPayload)
        .select()
        .single();
      if (error) throw error;
      user = created;
    } else if (authUser && !user.auth_user_id) {
      const { data: linked } = await supabase
        .from('users')
        .update({
          auth_user_id: authUser.id,
          email: authUser.email ?? user.email,
        })
        .eq('id', user.id)
        .select()
        .single();
      if (linked) user = linked;
    }

    setCurrentUserId(user.id);
    return user;
  }

  // Занятые получатели (для Варианта Б «Пары из жизни», чтобы двое не выбрали одного человека)
  const takenTargetIds = new Set(
    participants
      .map((p) => p.target_participant_id)
      .filter((id): id is string => Boolean(id))
  );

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
        pin_code: room.require_pin && joinPin.trim() ? joinPin.trim() : null,
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      });
      if (error) throw error;
      setJoinPin('');
      setForceNewJoinInLobby(false);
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

    const isSelfPick =
      room.mode === 'custom_pairs' && room.custom_pairs_source === 'self_pick';

    if (isSelfPick) {
      if (!selectedPaperTargetId || selectedPaperTargetId === candidate.id) {
        alert('Выбери из списка того, кто выпал тебе на бумажке.');
        return;
      }
      if (takenTargetIds.has(selectedPaperTargetId)) {
        alert('Этого участника уже отметил другой игрок. Проверь свою бумажку.');
        return;
      }
    } else if (candidate.pin_code && candidate.pin_code !== joinPin.trim()) {
      alert('Неверный 4-значный ПИН-код!');
      return;
    }

    setJoining(true);
    try {
      const user = await ensureUser(candidate.name);
      const updatePayload: Record<string, any> = {
        user_id: user.id,
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      };

      if (isSelfPick) {
        updatePayload.target_participant_id = selectedPaperTargetId;
      }

      const { error } = await supabase
        .from('participants')
        .update(updatePayload)
        .eq('id', candidate.id);
      if (error) throw error;

      setSelectedExistingId('');
      setSelectedPaperTargetId('');
      setJoinPin('');
      await loadRoomData();
    } catch (err: any) {
      alert('Ошибка привязки профиля: ' + err.message);
    } finally {
      setJoining(false);
    }
  }

  // Если создатель комнаты сам играет в Варианте Б — он указывает свою бумажку сразу внутри комнаты
  async function handleConfirmMyPaperTarget(e: React.FormEvent) {
    e.preventDefault();
    if (!room || !me || !selectedPaperTargetId) return;
    if (selectedPaperTargetId === me.id || takenTargetIds.has(selectedPaperTargetId)) {
      alert('Выбери свободного участника из списка.');
      return;
    }

    setJoining(true);
    try {
      const { error } = await supabase
        .from('participants')
        .update({ target_participant_id: selectedPaperTargetId })
        .eq('id', me.id);
      if (error) throw error;

      setSelectedPaperTargetId('');
      setActiveSection('target');
      await loadRoomData();
    } catch (err: any) {
      alert('Ошибка сохранения пары: ' + err.message);
    } finally {
      setJoining(false);
    }
  }

  // Сброс привязки организатором, если кто-то случайно нажал не на своё имя
  async function handleResetClaim(participant: Participant) {
    if (!room) return;
    if (!window.confirm(`Сбросить привязку устройства для «${participant.name}»?`)) {
      return;
    }

    setResettingParticipantId(participant.id);
    try {
      const resetPayload: Record<string, any> = {
        user_id: null,
        is_claimed: false,
        claimed_at: null,
      };
      if (room.mode === 'custom_pairs' && room.custom_pairs_source === 'self_pick') {
        resetPayload.target_participant_id = null;
      }

      const { error } = await supabase
        .from('participants')
        .update(resetPayload)
        .eq('id', participant.id);

      if (error) throw error;
      await loadRoomData();
    } catch (err: any) {
      alert('Не удалось сбросить вход: ' + err.message);
    } finally {
      setResettingParticipantId(null);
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

  async function applyCycleToDb(cycle: string[], resetGiftStatus: boolean) {
    const n = cycle.length;
    for (let i = 0; i < n; i++) {
      const giver = cycle[i];
      const receiver = cycle[(i + 1) % n];
      const payload: { target_participant_id: string; gift_status?: string } = {
        target_participant_id: receiver,
      };
      if (resetGiftStatus) {
        payload.gift_status = 'thinking';
      }
      const { error } = await supabase
        .from('participants')
        .update(payload)
        .eq('id', giver);
      if (error) throw error;
    }
  }

  async function handleDrawNames() {
    if (!room) return;
    if (participants.length < 3) {
      alert('Для жеребьёвки нужно минимум 3 участника.');
      return;
    }

    const cycle = buildValidCycle(participants);
    if (!cycle) {
      alert('Не удалось подобрать пары с такими исключениями — сними часть запретов.');
      return;
    }

    setAdminActionBusy(true);
    try {
      await applyCycleToDb(cycle, false);
      await supabase.from('rooms').update({ status: 'drawn' }).eq('id', room.id);
      setPassIndex(0);
      setRevealedInPass(false);
      setViewedInSession([]);
      setTargetRevealed(false);
      setSantasRevealed(false);
      setActiveSection('target');
      await loadRoomData();

      if (room.mode === 'offline_hybrid') {
        setOfflineCircleOpen(true);
      }
    } catch (err: any) {
      alert('Ошибка жеребьёвки: ' + err.message);
    } finally {
      setAdminActionBusy(false);
    }
  }

  async function handleRerollNames() {
    if (!room || participants.length < 3) return;

    const hasProgress = participants.some(
      (p) => p.gift_status && p.gift_status !== 'thinking'
    );
    if (hasProgress && !window.confirm(t('rerollConfirmWithProgress'))) {
      return;
    }

    const cycle = buildValidCycle(participants);
    if (!cycle) {
      alert('Не удалось подобрать пары с такими исключениями — сними часть запретов.');
      return;
    }

    setAdminActionBusy(true);
    try {
      await applyCycleToDb(cycle, true);
      setPassIndex(0);
      setRevealedInPass(false);
      setViewedInSession([]);
      setTargetRevealed(false);
      setSantasRevealed(false);
      await loadRoomData();
      alert(t('rerollSuccess'));
    } catch (err: any) {
      alert('Ошибка пережеребьёвки: ' + err.message);
    } finally {
      setAdminActionBusy(false);
    }
  }

  async function handleInsertLateParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!room || !lateMemberName.trim()) return;

    const assignedEdges = participants.filter((p) => Boolean(p.target_participant_id));
    if (assignedEdges.length < 3) {
      alert('Сначала проведите основную жеребьёвку (минимум 3 участника).');
      return;
    }

    setAdminActionBusy(true);
    try {
      const { data: inserted, error: insertErr } = await supabase
        .from('participants')
        .insert({
          room_id: room.id,
          name: lateMemberName.trim(),
          pin_code: room.require_pin && lateMemberPin.trim() ? lateMemberPin.trim() : null,
          gift_status: 'thinking',
        })
        .select()
        .single();

      if (insertErr || !inserted) {
        throw insertErr || new Error('Не удалось создать участника');
      }

      const newId = inserted.id as string;
      const newExcl = new Set<string>(inserted.excluded_participant_ids || []);

      const shuffledEdges = [...assignedEdges];
      for (let i = shuffledEdges.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledEdges[i], shuffledEdges[j]] = [shuffledEdges[j], shuffledEdges[i]];
      }

      let spliced = false;
      for (const giver of shuffledEdges) {
        const receiverId = giver.target_participant_id!;
        const giverExcl = new Set(giver.excluded_participant_ids || []);

        const giverCanGiftNew = giver.id !== newId && !giverExcl.has(newId);
        const newCanGiftReceiver = newId !== receiverId && !newExcl.has(receiverId);

        if (giverCanGiftNew && newCanGiftReceiver) {
          const { error: u1 } = await supabase
            .from('participants')
            .update({ target_participant_id: newId })
            .eq('id', giver.id);
          if (u1) throw u1;

          const { error: u2 } = await supabase
            .from('participants')
            .update({ target_participant_id: receiverId })
            .eq('id', newId);
          if (u2) throw u2;

          spliced = true;
          break;
        }
      }

      if (!spliced) {
        await supabase.from('participants').delete().eq('id', newId);
        alert(t('lateJoinNoSlot'));
        return;
      }

      setLateMemberName('');
      setLateMemberPin('');
      await loadRoomData();
      alert(t('lateJoinSuccess'));
    } catch (err: any) {
      alert('Ошибка добавления опоздавшего: ' + err.message);
    } finally {
      setAdminActionBusy(false);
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

  async function handleAddAvoidItem(e: React.FormEvent) {
    e.preventDefault();
    if (!me || !avoidTitle.trim()) return;
    const { error } = await supabase.from('wishlist_items').insert({
      participant_id: me.id,
      item_type: 'avoid',
      title: avoidTitle.trim(),
      url: null,
      image_url: null,
      price_kzt: null,
      marketplace: null,
    });
    if (error) {
      alert('Ошибка добавления в анти-вишлист: ' + error.message);
      return;
    }
    setAvoidTitle('');
    await loadRoomData();
  }

  async function handleToggleReserveGift(item: WishlistItem) {
    if (!me) return;
    const isReservedByMe = item.reserved_by_participant_id === me.id;
    const isReservedByOther =
      Boolean(item.reserved_by_participant_id) && item.reserved_by_participant_id !== me.id;

    if (isReservedByOther) return;

    const nextReservedId = isReservedByMe ? null : me.id;
    setReservingItemId(item.id);
    setTargetWishlist((prev) =>
      prev.map((w) =>
        w.id === item.id ? { ...w, reserved_by_participant_id: nextReservedId } : w
      )
    );

    try {
      await supabase
        .from('wishlist_items')
        .update({ reserved_by_participant_id: nextReservedId })
        .eq('id', item.id);
    } catch {
      // Если колонка reserved_by_participant_id ещё не добавлена, оставляем локальную бронь
    } finally {
      setReservingItemId(null);
    }
  }

  async function handleDeleteWish(id: string) {
    await supabase.from('wishlist_items').delete().eq('id', id);
    await loadRoomData();
  }

  async function handleUpdateGiftStatus(status: string) {
    if (!me) return;
    const { error } = await supabase
      .from('participants')
      .update({ gift_status: status })
      .eq('id', me.id);

    if (error) {
      alert('Не удалось сохранить статус подарка: ' + error.message);
      return;
    }
    await loadRoomData();
  }

  async function handleSendMessage(textToSend?: string, forceGroupChannel = false) {
    const body = (textToSend ?? chatInput).trim();
    if (!room || !me || !body) return;

    const useGroup = forceGroupChannel || room.status === 'lobby';
    const allowAfterDraw = Boolean(room.allow_group_chat_after_draw);
    if (useGroup && room.status !== 'lobby' && !allowAfterDraw) {
      return;
    }

    setSendingMsg(true);
    try {
      if (useGroup) {
        const { error } = await supabase.from('anonymous_messages').insert({
          room_id: room.id,
          sender_participant_id: me.id,
          recipient_participant_id: me.id,
          channel: 'group_lobby',
          body,
        });
        if (error) throw error;
        if (!textToSend) setChatInput('');
        await loadMessages(room.id, me.id, room.status, allowAfterDraw);
        return;
      }

      const recipient = chatTab === 'to_target' ? target : mySanta;
      const channel = chatTab === 'to_target' ? 'santa_to_target' : 'target_to_santa';
      if (!recipient) return;

      const { error } = await supabase.from('anonymous_messages').insert({
        room_id: room.id,
        sender_participant_id: me.id,
        recipient_participant_id: recipient.id,
        channel,
        body,
      });
      if (error) throw error;
      if (!textToSend) setChatInput('');
      await loadMessages(room.id, me.id, room.status, allowAfterDraw);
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
      <main className="min-h-screen flex items-center justify-center text-xs md:text-sm font-semibold text-stone-500">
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
  const allowGroupAfterDraw = Boolean(room.allow_group_chat_after_draw);
  const groupChatActive = room.status === 'lobby' || allowGroupAfterDraw;

  const passPerson = participants[passIndex] || null;
  const passTarget = passPerson?.target_participant_id
    ? participants.find((p) => p.id === passPerson.target_participant_id) || null
    : null;
  const unclaimedParticipants = participants.filter((p) => !p.is_claimed);
  const selectedCandidate =
    unclaimedParticipants.find((p) => p.id === selectedExistingId) || null;
  const isCustomPairsSelfPick =
    room.mode === 'custom_pairs' && room.custom_pairs_source === 'self_pick';

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/room/${code}` : '';
  const roomBadgeText = `${room.title} • ${room.invite_code}`;

  const readyCount = participants.filter(
    (p) => p.gift_status === 'bought' || p.gift_status === 'wrapped'
  ).length;
  const wrappedCount = participants.filter((p) => p.gift_status === 'wrapped').length;
  const readinessPercent =
    participants.length > 0 ? Math.round((readyCount / participants.length) * 100) : 0;
  const budgetSummaryText = room.budget_kzt
    ? `${room.budget_kzt.toLocaleString('ru-RU')} ₸`
    : t('noBudget');
  const statusSummaryText = room.status === 'drawn' ? t('statusDrawn') : t('statusLobby');
  const modeLabelText =
    room.mode === 'custom_pairs'
      ? 'Пары из жизни'
      : room.mode === 'offline_hybrid'
      ? t('modeOffline')
      : t('modeOnline');

  async function handleShareSummaryCard() {
    if (!room) return;
    const text = [
      `🎄 ${roomBadgeText}`,
      `${t('statusLobby')}: ${statusSummaryText}`,
      `${t('budgetLabel')}: ${budgetSummaryText}`,
      `${t('summaryPlayersLabel')}: ${participants.length}`,
      `${t('summaryReadinessLabel')}: ${readyCount}/${participants.length} (${wrappedCount} 🎁)`,
      shareUrl,
    ].join('\n');

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: room.title,
          text,
          url: shareUrl,
        });
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      setSummaryCopied(true);
      setTimeout(() => setSummaryCopied(false), 2000);
    }
  }

  const targetMs = exchangeDate ? new Date(exchangeDate).getTime() : null;
  const diffMs = targetMs && !Number.isNaN(targetMs) ? targetMs - nowMs : null;
  const countdownParts =
    diffMs !== null && diffMs > 0
      ? {
          days: Math.floor(diffMs / (1000 * 60 * 60 * 24)),
          hours: Math.floor((diffMs / (1000 * 60 * 60)) % 24),
          mins: Math.floor((diffMs / (1000 * 60)) % 60),
          secs: Math.floor((diffMs / 1000) % 60),
        }
      : null;

  const revealPairs = participants
    .filter((p) => Boolean(p.target_participant_id))
    .map((santa) => ({
      santa,
      receiver: participants.find((p) => p.id === santa.target_participant_id) || null,
    }))
    .filter((pair) => Boolean(pair.receiver));

  if (isOrganizer && offlineCircleOpen && room.status === 'drawn' && passPerson) {
    const alreadyViewed = viewedInSession.includes(passPerson.id);

    const goToNextUnviewedOrNext = () => {
      setRevealedInPass(false);
      setShowQrForCurrent(false);
      setPassPinInput('');

      const nextUnviewedIdx = participants.findIndex(
        (p, idx) => idx > passIndex && !viewedInSession.includes(p.id) && p.id !== passPerson.id
      );
      if (nextUnviewedIdx !== -1) {
        setPassIndex(nextUnviewedIdx);
        return;
      }

      const anyUnviewedIdx = participants.findIndex(
        (p) => !viewedInSession.includes(p.id) && p.id !== passPerson.id
      );
      if (anyUnviewedIdx !== -1) {
        setPassIndex(anyUnviewedIdx);
        return;
      }

      if (passIndex + 1 >= participants.length) {
        setOfflineCircleOpen(false);
      } else {
        setPassIndex((prev) => prev + 1);
      }
    };

    return (
      <main className="min-h-screen flex flex-col justify-between p-4 md:p-8">
        <div className="max-w-md md:max-w-lg w-full mx-auto pt-4 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900 bg-amber-200/80 px-3.5 py-1.5 rounded-full">
              {t('offlineCircleBadge')} • {viewedInSession.length}/{participants.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setRevealedInPass(false);
                setShowQrForCurrent(false);
                setPassPinInput('');
                setOfflineCircleOpen(false);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-stone-700 bg-white border border-stone-200 px-3 py-1.5 rounded-2xl shadow-sm"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('offlineFinishBtn')}</span>
            </button>
          </div>

          <div className="bg-gradient-to-b from-[#154734] to-[#0F3325] text-white rounded-3xl p-6 md:p-8 shadow-xl space-y-6 border border-amber-300/20">
            <div className="flex items-center justify-between">
              {alreadyViewed ? (
                <span className="text-[11px] font-bold bg-emerald-400/20 text-emerald-200 px-2.5 py-1 rounded-full">
                  ✓ {t('offlineViewedBadge')}
                </span>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setShowQrForCurrent(!showQrForCurrent)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200 bg-white/10 hover:bg-white/15 px-3 py-1.5 rounded-xl"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{showQrForCurrent ? t('offlineQrHide') : t('offlineQrShow')}</span>
              </button>
            </div>

            {showQrForCurrent && (
              <div className="bg-white text-stone-900 rounded-2xl p-4 text-center space-y-2">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(shareUrl)}`}
                  alt="QR-код комнаты"
                  className="w-40 h-40 mx-auto rounded-xl"
                />
                <p className="text-xs text-stone-500">{t('offlineQrHint')}</p>
              </div>
            )}

            <div className="text-center py-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300/80 mb-2">
                {t('offlinePassTo')}
              </p>
              <p className="text-3xl md:text-4xl font-extrabold">{passPerson.name}</p>
            </div>

            {!revealedInPass ? (
              <div className="space-y-3">
                {passPerson.pin_code && (
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder={t('offlinePinPlaceholder')}
                    value={passPinInput}
                    onChange={(e) => setPassPinInput(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-white/10 border border-white/20 text-white placeholder:text-white/50 text-sm text-center tracking-widest"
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
                    setViewedInSession((prev) =>
                      prev.includes(passPerson.id) ? prev : [...prev, passPerson.id]
                    );
                  }}
                  className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] text-white font-bold py-3.5 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition"
                >
                  <Eye className="w-4 h-4" />
                  <span>
                    {t('offlineIamPrefix')} {passPerson.name} — {t('offlineRevealBtn')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPassPinInput('');
                    setShowQrForCurrent(false);
                    setPassIndex((prev) => (prev + 1) % participants.length);
                  }}
                  className="w-full text-center text-xs font-semibold text-emerald-200/70 hover:text-white py-1.5 transition"
                >
                  {t('offlineSkipForNow')}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-amber-50 text-stone-900 border-2 border-amber-300 rounded-2xl p-5 text-center space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-stone-500">{t('preparingFor')}</p>
                    <p className="text-2xl md:text-3xl font-extrabold text-[#D93829] mt-1">
                      {passTarget ? passTarget.name : '—'}
                    </p>
                  </div>

                  <div className="space-y-1 pt-1">
                    <div className="w-full h-1.5 bg-amber-200/80 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#D93829] transition-all duration-1000 ease-linear"
                        style={{ width: `${(hideCountdown / AUTO_HIDE_SECONDS) * 100}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-bold text-stone-500">
                      {t('offlineAutoHideIn')} {hideCountdown} {t('offlineSec')}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={goToNextUnviewedOrNext}
                  className="w-full bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold py-3.5 px-4 rounded-2xl text-xs shadow-md active:scale-[0.99] transition"
                >
                  {viewedInSession.length >= participants.length
                    ? t('offlineFinishCircleBtn')
                    : t('offlineHideAndPassBtn')}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white/90 border border-amber-900/10 rounded-2xl p-3.5 space-y-2">
            <p className="text-[11px] font-bold text-stone-500">{t('offlineQuickSelect')}</p>
            <div className="flex flex-wrap gap-1.5">
              {participants.map((p, idx) => {
                const isCurrent = idx === passIndex;
                const isDone = viewedInSession.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setRevealedInPass(false);
                      setShowQrForCurrent(false);
                      setPassPinInput('');
                      setPassIndex(idx);
                    }}
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold transition ${
                      isCurrent
                        ? 'bg-[#154734] text-white'
                        : isDone
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200/70'
                    }`}
                  >
                    {isDone ? `✓ ${p.name}` : p.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    );
  }

  const participantIndexMap = new Map<string, number>();
  participants.forEach((p, idx) => {
    participantIndexMap.set(p.id, idx + 1);
  });

  const groupMessages = messages.filter((m) => m.channel === 'group_lobby');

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

  const myAvoidItems = myWishlist.filter((i) => i.item_type === 'avoid');
  const myGiftWishlist = myWishlist.filter((i) => i.item_type !== 'avoid');
  const linkItems = myGiftWishlist.filter((i) => i.item_type === 'link' || (!i.item_type && i.url));
  const tagItems = myGiftWishlist.filter((i) => i.item_type === 'tag');
  const manualItems = myGiftWishlist.filter(
    (i) => i.item_type === 'manual' || (!i.item_type && !i.url)
  );

  const targetAvoidItems = targetWishlist.filter((i) => i.item_type === 'avoid');
  const targetGiftItems = targetWishlist.filter((i) => i.item_type !== 'avoid');

  const currentGiftStepObj =
    GIFT_STEPS.find((s) => s.id === (me?.gift_status || 'thinking')) || GIFT_STEPS[0];

  const normalizedSantaStatus =
    mySanta?.gift_status === 'delivered' ? 'wrapped' : mySanta?.gift_status || 'thinking';
  const currentSantaStep =
    SANTA_STATUS_STEPS.find((s) => s.id === normalizedSantaStatus) || SANTA_STATUS_STEPS[0];

  const otherRoomOptions = otherRooms.filter((opt) => opt.room.id !== room.id);

  return (
    <main className="min-h-screen pb-10">
      <div className="max-w-md md:max-w-3xl lg:max-w-6xl mx-auto px-4 md:px-6 pt-5 md:pt-7 space-y-4">
        {/* Верхняя навигация: Все игры + Поделиться сводкой + Код комнаты */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900 bg-white/85 px-3.5 py-2 rounded-2xl border border-amber-900/10 shrink-0 shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('backToGames')}</span>
          </a>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleShareSummaryCard}
              title={t('summaryShareBtn')}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-400/90 hover:bg-amber-400 text-stone-950 px-3 py-2 rounded-2xl shadow-sm transition shrink-0"
            >
              {summaryCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#154734]" />
                  <span>{t('summaryCopiedBtn')}</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#154734]" />
                  <span className="hidden sm:inline">{t('summaryShareBtn')}</span>
                </>
              )}
            </button>

            <button
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-white border border-amber-900/15 px-3.5 py-2 rounded-2xl shadow-sm hover:bg-amber-50/60 transition shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#154734]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#D93829]" />
              )}
              <span>{copied ? t('linkCopied') : `${t('copyLink')}: ${room.invite_code}`}</span>
            </button>
          </div>
        </div>

        {/* Быстрое переключение между комнатами */}
        {otherRoomOptions.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-bold text-stone-500 shrink-0">
              {t('switchRoomLabel')}
            </span>
            <span className="text-[11px] font-extrabold bg-[#154734] text-white px-2.5 py-1 rounded-full shrink-0">
              {room.title}
            </span>
            {otherRoomOptions.map((opt) => (
              <button
                key={opt.room.id}
                type="button"
                onClick={() => router.push(`/room/${opt.room.invite_code}`)}
                className="text-[11px] font-bold bg-white hover:bg-amber-50 text-stone-700 border border-amber-900/15 px-2.5 py-1 rounded-full transition shrink-0"
              >
                {opt.room.title} • {opt.room.invite_code}
              </button>
            ))}
          </div>
        )}

        {/* Основная двухколоночная сетка для ноутбуков */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          {/* ЛЕВАЯ КОЛОНКА (липкая на ноутбуке): шапка комнаты, таймер, экран входа и привязки */}
          <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
            {/* КОМПАКТНАЯ ШАПКА КОМНАТЫ */}
            <section className="rounded-3xl bg-gradient-to-br from-[#154734] via-[#1B5840] to-[#0E3123] text-white p-4 md:p-5 shadow-md border border-amber-300/25 space-y-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <h1 className="text-lg md:text-xl font-extrabold leading-tight truncate">
                    {room.title}
                  </h1>
                  <p className="text-[11px] text-emerald-100/80 mt-0.5">
                    {modeLabelText} •{' '}
                    <span className="font-mono text-amber-200">{room.invite_code}</span>
                  </p>
                </div>

                <span className="text-[10px] font-extrabold bg-amber-400/20 text-amber-200 border border-amber-300/30 px-2.5 py-1 rounded-full shrink-0">
                  {statusSummaryText}
                </span>
              </div>

              {/* Компактные метрики в одну строку */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="bg-black/25 border border-white/10 px-2.5 py-1 rounded-xl font-bold text-amber-300">
                  {budgetSummaryText}
                </span>
                <span className="bg-black/25 border border-white/10 px-2.5 py-1 rounded-xl font-bold text-white tabular-nums">
                  {participants.length} {t('summaryPlayersLabel').toLowerCase()}
                </span>
                <span className="bg-black/25 border border-white/10 px-2.5 py-1 rounded-xl font-bold text-emerald-200 tabular-nums">
                  {t('summaryReadinessLabel')}: {readyCount}/{participants.length}
                </span>
              </div>

              {/* Тонкая полоска прогресса */}
              {room.status === 'drawn' && participants.length > 0 && (
                <div className="space-y-1">
                  <div className="w-full h-1.5 bg-black/30 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-300 to-amber-400 transition-all duration-500"
                      style={{ width: `${readinessPercent}%` }}
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Карточка для создателя комнаты в Варианте Б («Пары из жизни» — самостоятельный выбор), если он тоже играет */}
            {me && isCustomPairsSelfPick && !me.target_participant_id && (
              <form
                onSubmit={handleConfirmMyPaperTarget}
                className="bg-amber-50/95 border-2 border-amber-300/90 rounded-3xl p-5 shadow-sm space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  <UserCheck className="w-4 h-4 text-[#D93829]" />
                  <span>Привязка пары с бумажки</span>
                </div>
                <p className="text-xs text-stone-700">
                  Ты вошёл как <span className="font-bold">{me.name}</span>. Отметь, кто выпал тебе
                  на бумажке, чтобы открыть вишлист и анонимный чат подопечного.
                </p>
                <select
                  required
                  value={selectedPaperTargetId}
                  onChange={(e) => setSelectedPaperTargetId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-amber-300 text-sm bg-white"
                >
                  <option value="">— Выбери своего подопечного —</option>
                  {participants
                    .filter((p) => p.id !== me.id && !takenTargetIds.has(p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
                <button
                  type="submit"
                  disabled={joining || !selectedPaperTargetId}
                  className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-xs shadow-sm transition"
                >
                  {joining ? 'Сохраняем...' : 'Сохранить моего подопечного 🎁'}
                </button>
              </form>
            )}

            {/* Таймер до дня вручения */}
            {(exchangeDate || isOrganizer) && (
              <div className="bg-white border border-amber-900/10 rounded-3xl p-4 md:p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-stone-800">
                    <CalendarClock className="w-4 h-4 text-[#D93829]" />
                    <span>{t('countdownTitle')}</span>
                  </div>

                  {isOrganizer && (
                    <button
                      type="button"
                      onClick={() => {
                        setDateInput(formatDateInputValue(exchangeDate));
                        setEditingDate((prev) => !prev);
                      }}
                      className="text-[11px] font-bold text-[#154734] hover:underline"
                    >
                      {editingDate ? t('createBtnClose') : t('countdownSetDate')}
                    </button>
                  )}
                </div>

                {editingDate && isOrganizer && (
                  <form onSubmit={handleSaveExchangeDate} className="flex gap-2">
                    <input
                      type="datetime-local"
                      value={dateInput}
                      onChange={(e) => setDateInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-stone-200 text-xs bg-stone-50"
                    />
                    <button
                      type="submit"
                      className="bg-[#154734] text-white font-bold px-3.5 py-2 rounded-xl text-xs shrink-0"
                    >
                      {t('countdownSaveDate')}
                    </button>
                  </form>
                )}

                {exchangeDate && countdownParts && (
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      { val: countdownParts.days, label: t('countdownDays') },
                      { val: countdownParts.hours, label: t('countdownHours') },
                      { val: countdownParts.mins, label: t('countdownMin') },
                      { val: countdownParts.secs, label: t('countdownSec') },
                    ].map((unit) => (
                      <div
                        key={unit.label}
                        className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl py-2 px-1"
                      >
                        <p className="text-base font-extrabold text-[#D93829] tabular-nums">
                          {String(unit.val).padStart(2, '0')}
                        </p>
                        <p className="text-[10px] font-bold text-stone-500 uppercase">
                          {unit.label}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {exchangeDate && diffMs !== null && diffMs <= 0 && (
                  <div className="bg-amber-50 border border-amber-200/80 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-amber-950">
                    {diffMs > -86400000 ? t('countdownToday') : t('countdownPassed')}
                  </div>
                )}
              </div>
            )}

            {/* ЭКРАН ВХОДА И ПРИВЯЗКИ ПРОФИЛЯ (!me) */}
            {!me && (
              <section className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#154734] bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                      <UserCheck className="w-3 h-3" />
                      <span>Вход и привязка</span>
                    </span>
                    <h2 className="font-extrabold text-base md:text-lg text-stone-900 pt-1">
                      Вход в комнату «{room.title}»
                    </h2>
                    <p className="text-xs text-stone-500 leading-relaxed">
                      {room.mode === 'custom_pairs'
                        ? isCustomPairsSelfPick
                          ? 'Выбери своё имя и отметь, кто выпал тебе на бумажке.'
                          : 'Найди своё имя в списке участников — пара уже настроена организатором.'
                        : unclaimedParticipants.length > 0 && !forceNewJoinInLobby
                        ? 'Выбери своё имя из списка участников, чтобы закрепить профиль за этим устройством.'
                        : 'Укажи имя, под которым тебя узнают друзья или одноклассники.'}
                    </p>
                  </div>
                </div>

                {unclaimedParticipants.length > 0 && !forceNewJoinInLobby ? (
                  <form onSubmit={handleClaimExisting} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-stone-700">
                        {isCustomPairsSelfPick ? '1. Кто ты из списка?' : 'Выбери своё имя'}
                      </label>
                      <select
                        required
                        value={selectedExistingId}
                        onChange={(e) => {
                          setSelectedExistingId(e.target.value);
                          setSelectedPaperTargetId('');
                          setJoinPin('');
                        }}
                        className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm bg-white"
                      >
                        <option value="">— Выбери своё имя —</option>
                        {unclaimedParticipants.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Шаг 2 появляется только в Варианте Б («Пары из жизни» — самостоятельный выбор) */}
                    {isCustomPairsSelfPick && selectedExistingId && (
                      <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-3.5 space-y-2">
                        <label className="block text-xs font-extrabold text-stone-800">
                          2. Кому ты даришь подарок (с бумажки)?
                        </label>
                        <select
                          required
                          value={selectedPaperTargetId}
                          onChange={(e) => setSelectedPaperTargetId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm bg-white"
                        >
                          <option value="">— Выбери своего подопечного —</option>
                          {participants
                            .filter(
                              (p) => p.id !== selectedExistingId && !takenTargetIds.has(p.id)
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                        <p className="text-[11px] text-stone-500">
                          Уже занятые другими игроками имена скрыты автоматически.
                        </p>
                      </div>
                    )}

                    {/* ПИН-код показываем только если он задан у выбранного участника */}
                    {selectedCandidate?.pin_code && (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-stone-700">
                          4-значный ПИН-код
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          required
                          placeholder={t('offlinePinPlaceholder')}
                          value={joinPin}
                          onChange={(e) => setJoinPin(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm tracking-widest"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        joining ||
                        !selectedExistingId ||
                        (isCustomPairsSelfPick && !selectedPaperTargetId)
                      }
                      className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-sm shadow-sm transition"
                    >
                      {joining ? 'Привязываем профиль...' : 'Это я — войти в игру 🎄'}
                    </button>

                    {room.status === 'lobby' && room.mode === 'online' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExistingId('');
                          setSelectedPaperTargetId('');
                          setForceNewJoinInLobby(true);
                        }}
                        className="w-full text-center text-xs font-bold text-stone-500 hover:text-[#154734] pt-1 transition"
                      >
                        Меня нет в списке — записаться как новый участник
                      </button>
                    )}
                  </form>
                ) : room.status === 'lobby' ? (
                  <form onSubmit={handleSelfJoin} className="space-y-3">
                    <input
                      type="text"
                      required
                      placeholder={t('yourNamePlaceholder')}
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 bg-stone-50/60 text-sm"
                    />

                    {room.require_pin && (
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="Придумай 4-значный ПИН (необязательно)"
                        value={joinPin}
                        onChange={(e) => setJoinPin(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-200 bg-stone-50/60 text-sm"
                      />
                    )}

                    <button
                      type="submit"
                      disabled={joining || !joinName.trim()}
                      className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-sm shadow-sm transition"
                    >
                      {joining ? 'Входим...' : 'Войти в комнату 🎄'}
                    </button>

                    {unclaimedParticipants.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setForceNewJoinInLobby(false)}
                        className="w-full text-center text-xs font-bold text-[#154734] hover:underline pt-1"
                      >
                        ← Выбрать своё имя из готового списка ({unclaimedParticipants.length})
                      </button>
                    )}
                  </form>
                ) : (
                  <div className="text-xs text-stone-600 bg-stone-50 p-3.5 rounded-2xl border border-stone-200/80 space-y-1.5">
                    <p className="font-bold text-stone-800">
                      Все профили участников в этой комнате уже заняты
                    </p>
                    <p>
                      Если кто-то случайно выбрал твоё имя, попроси организатора нажать «Сбросить
                      вход» во вкладке «Участники».
                    </p>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* ПРАВАЯ КОЛОНКА: вкладки и активная рабочая область */}
          <div className="lg:col-span-7 space-y-4">
            {me && (
              <div className="grid grid-cols-4 gap-1.5 bg-white border border-amber-900/10 p-1.5 rounded-2xl shadow-sm">
                {room.status === 'drawn' && target && (
                  <button
                    type="button"
                    onClick={() => setActiveSection('target')}
                    className={`py-2 px-1 md:px-3 rounded-xl text-[11px] md:text-xs font-bold flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 transition ${
                      activeSection === 'target'
                        ? 'bg-[#D93829] text-white shadow-sm'
                        : 'text-stone-600 hover:bg-stone-50'
                    }`}
                  >
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('tabTarget')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveSection('chat')}
                  className={`py-2 px-1 md:px-3 rounded-xl text-[11px] md:text-xs font-bold flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 transition ${
                    activeSection === 'chat'
                      ? 'bg-[#D93829] text-white shadow-sm'
                      : 'text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('tabChat')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('wishlist')}
                  className={`py-2 px-1 md:px-3 rounded-xl text-[11px] md:text-xs font-bold flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 transition ${
                    activeSection === 'wishlist'
                      ? 'bg-[#D93829] text-white shadow-sm'
                      : 'text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('tabWishlist')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('participants')}
                  className={`py-2 px-1 md:px-3 rounded-xl text-[11px] md:text-xs font-bold flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 transition ${
                    activeSection === 'participants'
                      ? 'bg-[#D93829] text-white shadow-sm'
                      : 'text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('tabMembers')}</span>
                </button>
              </div>
            )}

            {/* ВКЛАДКА: МОЙ ПОДОПЕЧНЫЙ */}
            {me && room.status === 'drawn' && target && activeSection === 'target' && (
              <div className="space-y-4">
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#154734] via-[#1B5840] to-[#113829] text-white p-5 md:p-6 shadow-lg border border-amber-300/25 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300 uppercase tracking-wider">
                      <Sparkles className="w-4 h-4" />
                      <span>{t('envelopeTitle')}</span>
                    </div>

                    {targetRevealed && (
                      <button
                        type="button"
                        onClick={() => setTargetRevealed(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white transition"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{t('hideName')}</span>
                      </button>
                    )}
                  </div>

                  {targetRevealed ? (
                    <div className="bg-amber-50 text-stone-900 rounded-2xl p-4 md:p-5 border-2 border-amber-300 shadow-inner">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        {t('preparingFor')}
                      </p>
                      <p className="text-2xl md:text-3xl font-extrabold text-[#D93829] mt-0.5">
                        {target.name}
                      </p>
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
                      <span className="text-xs md:text-sm font-extrabold text-amber-100">
                        {t('openSealHint')}
                      </span>
                    </button>
                  )}

                  <div className="bg-black/20 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] gap-2">
                      <span className="font-bold text-amber-200">{t('giftProgress')}</span>
                      <span className="text-emerald-100/80 text-right">{currentGiftStepObj.hint}</span>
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

                {/* Статус подарка от моего Тайного Санты (анонимно) */}
                {mySanta && (
                  <div className="bg-white border border-amber-900/10 rounded-3xl p-4 md:p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[#154734] uppercase tracking-wider">
                        <Gift className="w-4 h-4 text-[#D93829]" />
                        <span>Твой Тайный Санта</span>
                      </div>
                      <span className="text-[11px] font-extrabold bg-amber-100 text-amber-950 px-2.5 py-0.5 rounded-full">
                        {currentSantaStep.label}
                      </span>
                    </div>

                    <p className="text-xs text-stone-600">{currentSantaStep.desc}</p>

                    <div className="grid grid-cols-3 gap-1.5">
                      {SANTA_STATUS_STEPS.map((st) => {
                        const isCurrent = normalizedSantaStatus === st.id;
                        const isPassed =
                          (normalizedSantaStatus === 'bought' && st.id === 'thinking') ||
                          (normalizedSantaStatus === 'wrapped' &&
                            (st.id === 'thinking' || st.id === 'bought'));

                        return (
                          <div
                            key={st.id}
                            className={`py-2 px-2 rounded-xl text-center text-[11px] font-bold border transition ${
                              isCurrent
                                ? 'bg-[#154734] text-white border-[#154734] shadow-sm'
                                : isPassed
                                ? 'bg-emerald-50 text-[#154734] border-emerald-200'
                                : 'bg-stone-50 text-stone-400 border-stone-200/70'
                            }`}
                          >
                            {st.label}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {targetAvoidItems.length > 0 && (
                  <div className="bg-rose-50/90 border border-rose-200/80 rounded-3xl p-4 md:p-5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-900">
                      <Ban className="w-4 h-4 text-[#D93829]" />
                      <span>{t('antiWishlistTitle')}</span>
                    </div>
                    <p className="text-[11px] text-rose-800/80">{t('antiWishlistTargetHint')}</p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {targetAvoidItems.map((item) => (
                        <span
                          key={item.id}
                          className="inline-flex items-center gap-1 text-xs font-bold bg-white text-rose-900 border border-rose-200 px-3 py-1 rounded-full"
                        >
                          <span>✕ {item.title}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-extrabold text-base md:text-lg text-stone-900">
                      {t('targetWishlistTitle')}
                    </h2>
                    <span className="text-xs font-bold text-stone-400">
                      {targetGiftItems.length} идей
                    </span>
                  </div>

                  {targetGiftItems.length === 0 ? (
                    <div className="bg-amber-50/70 border border-amber-200/70 rounded-2xl p-4 text-xs text-stone-600 space-y-2">
                      <p className="font-semibold">{t('targetWishlistEmpty')}</p>
                      <button
                        type="button"
                        onClick={() => setActiveSection('chat')}
                        className="inline-flex items-center gap-1 font-bold text-[#D93829] hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{t('askInChat')}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {targetGiftItems.map((item) => {
                        const overBudget =
                          room.budget_kzt && item.price_kzt && item.price_kzt > room.budget_kzt;
                        const reservedByMe = item.reserved_by_participant_id === me.id;
                        const reservedByOther =
                          Boolean(item.reserved_by_participant_id) &&
                          item.reserved_by_participant_id !== me.id;

                        return (
                          <div
                            key={item.id}
                            className={`p-3.5 rounded-2xl border space-y-2.5 transition flex flex-col justify-between ${
                              reservedByMe
                                ? 'bg-emerald-50/70 border-emerald-300/80'
                                : reservedByOther
                                ? 'bg-stone-100/80 border-stone-200/80 opacity-80'
                                : 'bg-stone-50/80 border-stone-200/80'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {item.image_url && (
                                <img
                                  src={item.image_url}
                                  alt={item.title}
                                  className="w-12 h-12 rounded-xl object-cover bg-white border border-stone-200 shrink-0"
                                />
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-bold text-stone-900 truncate">
                                  {item.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-0.5">
                                  {item.marketplace && (
                                    <span className="font-bold text-[#154734]">
                                      {item.marketplace}
                                    </span>
                                  )}
                                  {item.price_kzt && (
                                    <span
                                      className={overBudget ? 'text-amber-700 font-semibold' : ''}
                                    >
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
                                  className="text-xs font-bold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 shrink-0"
                                >
                                  <span>{t('viewItem')}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/60">
                              {reservedByMe ? (
                                <>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#154734]">
                                    <BookmarkCheck className="w-3.5 h-3.5" />
                                    <span>{t('reservedByMeBadge')}</span>
                                  </span>
                                  <button
                                    type="button"
                                    disabled={reservingItemId === item.id}
                                    onClick={() => handleToggleReserveGift(item)}
                                    className="text-[11px] font-bold text-stone-600 hover:text-stone-900 px-2.5 py-1 rounded-xl bg-white border border-stone-200"
                                  >
                                    {t('unreserveGiftBtn')}
                                  </button>
                                </>
                              ) : reservedByOther ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-500">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-stone-400" />
                                  <span>{t('reservedByOtherBadge')}</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={reservingItemId === item.id}
                                  onClick={() => handleToggleReserveGift(item)}
                                  className="w-full bg-[#154734] hover:bg-[#103829] disabled:opacity-50 text-white font-bold py-1.5 px-3 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 transition"
                                >
                                  <BookmarkCheck className="w-3.5 h-3.5" />
                                  <span>{t('reserveGiftBtn')}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ВКЛАДКА: ЧАТ */}
            {me && activeSection === 'chat' && (
              <div className="space-y-4">
                {(room.status === 'lobby' || allowGroupAfterDraw || isOrganizer) && (
                  <div className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 font-extrabold text-base md:text-lg">
                        <MessageCircle className="w-4 h-4 text-[#D93829]" />
                        <span>{t('lobbyGroupChatTitle')}</span>
                      </div>
                      <span className="text-[11px] font-bold bg-amber-100/80 text-amber-950 px-2.5 py-0.5 rounded-full">
                        {roomBadgeText}
                      </span>
                    </div>

                    {room.status !== 'lobby' && isOrganizer && (
                      <div className="flex items-center justify-between gap-2 bg-stone-50 border border-stone-200/80 rounded-2xl px-3.5 py-2.5">
                        <span className="text-xs font-bold text-stone-700">
                          Групповой чат после жеребьёвки
                        </span>
                        <button
                          type="button"
                          disabled={togglingGroupChat}
                          onClick={handleToggleGroupChatAfterDraw}
                          className="text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-100 inline-flex items-center gap-1.5 transition"
                        >
                          {allowGroupAfterDraw ? (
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

                    <p className="text-[11px] md:text-xs text-stone-600 bg-amber-50/80 border border-amber-200/70 px-3.5 py-2.5 rounded-xl">
                      {room.status === 'lobby'
                        ? t('lobbyGroupChatHint')
                        : groupChatActive
                        ? 'Групповой чат открыт организатором — избегайте намёков на пары.'
                        : 'Групповой чат закрыт после жеребьёвки, чтобы не было случайных спойлеров.'}
                    </p>

                    <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-3.5 max-h-60 md:max-h-80 overflow-y-auto space-y-2.5">
                      {groupMessages.length === 0 ? (
                        <p className="text-xs text-stone-400 text-center py-6">{t('chatEmpty')}</p>
                      ) : (
                        groupMessages.map((msg) => {
                          const isMine = msg.sender_participant_id === me.id;
                          const anonNumber =
                            participantIndexMap.get(msg.sender_participant_id) || 1;
                          const senderLabel = isMine
                            ? `${t('anonMemberPrefix')} #${anonNumber} • Ты`
                            : `${t('anonMemberPrefix')} #${anonNumber}`;

                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                            >
                              <div className="flex items-center gap-1.5 mb-0.5 px-1">
                                <span className="text-[10px] font-semibold text-stone-400">
                                  {senderLabel}
                                </span>
                                <span className="text-[10px] font-bold bg-white/90 text-stone-500 border border-stone-200/80 px-1.5 py-0.2 rounded-full">
                                  {roomBadgeText}
                                </span>
                              </div>
                              <div
                                className={`px-3.5 py-2 rounded-2xl text-xs md:text-sm max-w-[82%] leading-relaxed ${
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

                    {groupChatActive ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendMessage(undefined, true);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          placeholder={t('chatInputPlaceholder')}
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
                    ) : (
                      <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200/70 rounded-2xl p-3 text-center">
                        Используйте личные анонимные чаты ниже («Мой подопечный» и «Мой Тайный Санта»).
                      </p>
                    )}
                  </div>
                )}

                {room.status !== 'lobby' && (
                  <div className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 font-extrabold text-base md:text-lg">
                        <MessageCircle className="w-4 h-4 text-[#D93829]" />
                        <span>{t('anonChatTitle')}</span>
                      </div>
                      <span className="text-[11px] font-bold bg-amber-100/80 text-amber-950 px-2.5 py-0.5 rounded-full">
                        {roomBadgeText}
                      </span>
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
                        {t('chatWithTarget')}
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
                        {t('chatWithSanta')}
                      </button>
                    </div>

                    <p className="text-[11px] md:text-xs text-stone-500 bg-amber-50/70 px-3.5 py-2.5 rounded-xl">
                      {chatTab === 'to_target' ? t('chatTargetHint') : t('chatSantaHint')}
                    </p>

                    {chatTab === 'to_santa' && mySanta && (
                      <div className="flex items-center justify-between gap-2 bg-emerald-50/80 border border-emerald-200/80 px-3.5 py-2 rounded-xl text-xs">
                        <span className="font-semibold text-stone-700">Статус твоего подарка:</span>
                        <span className="font-extrabold text-[#154734]">
                          {currentSantaStep.label}
                        </span>
                      </div>
                    )}

                    {chatTab === 'to_target' && (
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            'quickQuestionSize',
                            'quickQuestionSweetOrSalty',
                            'quickQuestionColor',
                            'quickQuestionAllergy',
                          ] as const
                        ).map((key) => {
                          const text = t(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={sendingMsg}
                              onClick={() => handleSendMessage(text, false)}
                              className="text-[11px] font-semibold bg-stone-100 hover:bg-amber-100/70 disabled:opacity-50 text-stone-700 px-3 py-1 rounded-full transition"
                            >
                              + {text}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-3.5 max-h-64 md:h-96 md:max-h-none overflow-y-auto space-y-2.5">
                      {activeChannelMessages.length === 0 ? (
                        <p className="text-xs text-stone-400 text-center py-8">{t('chatEmpty')}</p>
                      ) : (
                        activeChannelMessages.map((msg) => {
                          const isMine = msg.sender_participant_id === me.id;
                          const senderLabel = isMine
                            ? 'Ты'
                            : chatTab === 'to_target'
                            ? t('tabTarget')
                            : t('chatWithSanta');

                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                            >
                              <div className="flex items-center gap-1.5 mb-0.5 px-1">
                                <span className="text-[10px] font-semibold text-stone-400">
                                  {senderLabel}
                                </span>
                                <span className="text-[10px] font-bold bg-white/90 text-stone-500 border border-stone-200/80 px-1.5 py-0.2 rounded-full">
                                  {roomBadgeText}
                                </span>
                              </div>
                              <div
                                className={`px-3.5 py-2 rounded-2xl text-xs md:text-sm max-w-[82%] leading-relaxed ${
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
                        handleSendMessage(undefined, false);
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        placeholder={t('chatInputPlaceholder')}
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
              </div>
            )}

            {/* ВКЛАДКА: МОЙ ВИШЛИСТ */}
            {me && activeSection === 'wishlist' && (
              <div className="space-y-4">
                <div className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-extrabold text-base md:text-lg">{t('myWishlistTitle')}</h2>
                    {parsingLink && (
                      <span className="text-[11px] font-semibold text-[#D93829] flex items-center gap-1">
                        <Sparkles className="w-3 h-3 animate-spin" />
                        <span>Загружаем карточку...</span>
                      </span>
                    )}
                  </div>

                  {otherRoomOptions.length > 0 && (
                    <div className="bg-[#FAF6F0] border border-amber-900/10 rounded-2xl p-3.5 space-y-2.5">
                      <p className="text-xs font-extrabold text-stone-800 flex items-center gap-1.5">
                        <Download className="w-3.5 h-3.5 text-[#154734]" />
                        <span>{t('importWishlistTitle')}</span>
                      </p>

                      <div className="flex gap-2">
                        <select
                          value={importSourcePartId}
                          onChange={(e) => setImportSourcePartId(e.target.value)}
                          className="flex-1 px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs"
                        >
                          <option value="">{t('importSelectRoom')}</option>
                          {otherRoomOptions.map((opt) => (
                            <option key={opt.room.id} value={opt.participantId}>
                              {opt.room.title} ({opt.room.invite_code})
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={importingWish || importSourceItems.length === 0}
                          onClick={handleImportWishes}
                          className="bg-[#154734] hover:bg-[#103829] disabled:opacity-50 text-white font-bold px-3 py-2 rounded-xl text-xs shrink-0"
                        >
                          {t('importBtn')}
                        </button>
                      </div>

                      {room.budget_kzt && importSourceItems.length > 0 && (
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-stone-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={onlyWithinBudget}
                            onChange={(e) => setOnlyWithinBudget(e.target.checked)}
                            className="rounded border-stone-300 text-[#154734]"
                          />
                          <span>
                            {t('importOnlyWithinBudget')} ({room.budget_kzt.toLocaleString('ru-RU')} ₸)
                          </span>
                        </label>
                      )}

                      {importStatusMsg && (
                        <p className="text-[11px] font-bold text-[#154734]">{importStatusMsg}</p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5 bg-stone-100 p-1 rounded-2xl">
                    {[
                      { id: 'link', label: t('catLink') },
                      { id: 'manual', label: t('catManual') },
                      { id: 'tag', label: t('catTag') },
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
                        <span>{t('addWishBtn')}</span>
                      </button>
                    </div>
                  </form>

                  {myGiftWishlist.length > 0 && (
                    <div className="space-y-4 pt-3 border-t border-stone-100">
                      {linkItems.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                            Ссылки и маркетплейсы
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {linkItems.map((item) => {
                              const overBudget =
                                Boolean(room.budget_kzt) &&
                                Boolean(item.price_kzt) &&
                                (item.price_kzt as number) > (room.budget_kzt as number);

                              return (
                                <div
                                  key={item.id}
                                  className={`flex items-center justify-between gap-2 text-xs px-3 py-2.5 rounded-2xl border ${
                                    overBudget
                                      ? 'bg-amber-50/80 border-amber-300/80'
                                      : 'bg-stone-50 border-stone-200/70'
                                  }`}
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
                                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                                        {item.marketplace && <span>{item.marketplace} •</span>}
                                        {item.price_kzt && (
                                          <span>{item.price_kzt.toLocaleString('ru-RU')} ₸</span>
                                        )}
                                        {overBudget && (
                                          <span className="inline-flex items-center gap-0.5 font-bold text-amber-800">
                                            <AlertTriangle className="w-3 h-3" />
                                            <span>{t('overBudgetBadge')}</span>
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWish(item.id)}
                                    className="text-stone-400 hover:text-red-600 p-1 shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {manualItems.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                            Идеи подарков
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {manualItems.map((item) => {
                              const overBudget =
                                Boolean(room.budget_kzt) &&
                                Boolean(item.price_kzt) &&
                                (item.price_kzt as number) > (room.budget_kzt as number);

                              return (
                                <div
                                  key={item.id}
                                  className={`flex items-center justify-between gap-2 text-xs px-3 py-2.5 rounded-2xl border ${
                                    overBudget
                                      ? 'bg-amber-50/80 border-amber-300/80'
                                      : 'bg-stone-50 border-stone-200/70'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span className="font-bold truncate">{item.title}</span>
                                    {item.price_kzt && (
                                      <span className="text-stone-500">
                                        {item.price_kzt.toLocaleString('ru-RU')} ₸
                                      </span>
                                    )}
                                    {overBudget && (
                                      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-800">
                                        <AlertTriangle className="w-3 h-3" />
                                        <span>{t('overBudgetBadge')}</span>
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWish(item.id)}
                                    className="text-stone-400 hover:text-red-600 p-1 shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {tagItems.length > 0 && (
                        <div className="space-y-2">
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

                <div className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-3">
                  <h2 className="font-extrabold text-base flex items-center gap-2 text-stone-900">
                    <Ban className="w-4 h-4 text-[#D93829]" />
                    <span>{t('antiWishlistTitle')}</span>
                  </h2>

                  <form onSubmit={handleAddAvoidItem} className="flex gap-2">
                    <input
                      type="text"
                      placeholder={t('antiWishlistPlaceholder')}
                      value={avoidTitle}
                      onChange={(e) => setAvoidTitle(e.target.value)}
                      className="flex-1 px-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                    />
                    <button
                      type="submit"
                      className="bg-rose-700 hover:bg-rose-800 text-white font-bold px-3.5 py-2.5 rounded-2xl text-xs shrink-0"
                    >
                      {t('antiWishlistAddBtn')}
                    </button>
                  </form>

                  {myAvoidItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {myAvoidItems.map((item) => (
                        <span
                          key={item.id}
                          className="inline-flex items-center gap-1 text-xs bg-rose-50 text-rose-900 border border-rose-200/80 px-3 py-1 rounded-full font-bold"
                        >
                          <span>✕ {item.title}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteWish(item.id)}
                            className="text-rose-400 hover:text-red-700 ml-0.5"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ВКЛАДКА: УЧАСТНИКИ И УПРАВЛЕНИЕ */}
            {(!me || activeSection === 'participants') && (
              <div className="space-y-4">
                {room.status === 'lobby' && (
                  <div className="bg-amber-50/90 border border-amber-200/80 rounded-3xl p-4 md:p-5 space-y-2">
                    <p className="text-xs font-extrabold text-amber-950">
                      Чек-лист перед стартом игры:
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-stone-700">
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

                <div className="bg-white border border-amber-900/10 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-extrabold text-base md:text-lg flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#154734]" />
                      <span>
                        {t('membersTitle')} ({participants.length})
                      </span>
                    </h2>
                  </div>

                  {isOrganizer && room.mode === 'offline_hybrid' && room.status === 'drawn' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPassIndex(0);
                        setRevealedInPass(false);
                        setViewedInSession([]);
                        setOfflineCircleOpen(true);
                      }}
                      className="w-full bg-amber-100/80 hover:bg-amber-100 text-amber-950 font-bold py-3 px-4 rounded-2xl text-xs flex items-center justify-center gap-2 transition"
                    >
                      <Smartphone className="w-4 h-4 text-[#D93829]" />
                      <span>{t('openOfflineCircle')}</span>
                    </button>
                  )}

                  {isOrganizer && room.status === 'drawn' && (
                    <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-3">
                      <form onSubmit={handleInsertLateParticipant} className="space-y-2">
                        <p className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5 text-[#154734]" />
                          <span>{t('lateJoinAddBtn')}</span>
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder={t('lateJoinPlaceholder')}
                            value={lateMemberName}
                            onChange={(e) => setLateMemberName(e.target.value)}
                            className="flex-1 px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
                          />
                          {room.require_pin && (
                            <input
                              type="text"
                              maxLength={4}
                              placeholder="ПИН"
                              value={lateMemberPin}
                              onChange={(e) => setLateMemberPin(e.target.value)}
                              className="w-16 px-2 py-2 rounded-xl border border-stone-200 bg-white text-xs text-center"
                            />
                          )}
                          <button
                            type="submit"
                            disabled={adminActionBusy || !lateMemberName.trim()}
                            className="bg-[#154734] hover:bg-[#103829] disabled:opacity-50 text-white px-3 py-2 rounded-xl text-xs font-bold shrink-0"
                          >
                            {t('addWishBtn')}
                          </button>
                        </div>
                      </form>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={adminActionBusy || participants.length < 3}
                          onClick={handleRerollNames}
                          className="bg-white border border-stone-200 hover:bg-amber-50/70 disabled:opacity-50 text-stone-800 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#D93829]" />
                          <span>{t('rerollBtn')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={revealPairs.length === 0}
                          onClick={handleToggleRevealAllSantas}
                          className="bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-stone-950 font-extrabold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
                        >
                          <PartyPopper className="w-3.5 h-3.5" />
                          <span>{santasRevealed ? t('hideAllBtn') : t('revealAllBtn')}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {room.status === 'drawn' && santasRevealed && revealPairs.length > 0 && (
                    <div className="bg-gradient-to-br from-[#154734] to-[#0F3325] text-white rounded-2xl p-4 space-y-2.5 border border-amber-300/25">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                          <PartyPopper className="w-4 h-4" />
                          <span>{t('revealAllTitle')}</span>
                        </h3>
                        {isOrganizer && (
                          <button
                            type="button"
                            onClick={handleToggleRevealAllSantas}
                            className="text-[11px] font-bold text-amber-200 hover:underline"
                          >
                            {t('hideAllBtn')}
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-emerald-100/80">{t('revealAllDesc')}</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                        {revealPairs.map(({ santa, receiver }) => (
                          <div
                            key={santa.id}
                            className="flex items-center justify-between gap-2 bg-white/10 rounded-xl px-3 py-2 text-xs"
                          >
                            <span className="font-bold text-white truncate">{santa.name}</span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 shrink-0">
                              <span>{t('santaArrowTarget')}</span>
                              <ArrowRight className="w-3 h-3" />
                            </span>
                            <span className="font-extrabold text-amber-200 text-right truncate">
                              {receiver?.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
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
                          className="bg-stone-900 text-white px-4 py-2.5 rounded-2xl text-xs font-bold shrink-0"
                        >
                          {t('addWishBtn')}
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
                          <span
                            className="w-2 h-2 rounded-full bg-[#154734]"
                            title="Привязал устройство"
                          />
                        )}
                        {isOrganizer && p.is_claimed && p.id !== me?.id && (
                          <button
                            type="button"
                            disabled={resettingParticipantId === p.id}
                            onClick={() => handleResetClaim(p)}
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-stone-500 hover:text-[#D93829] ml-1 underline"
                            title="Освободить имя, если кто-то вошёл по ошибке"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Сбросить вход</span>
                          </button>
                        )}
                        {room.status === 'lobby' &&
                          isOrganizer &&
                          p.user_id !== currentUserId && (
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
                    <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2.5">
                      <p className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-700" />
                        <span>Запретить пару (не выпадают друг другу)</span>
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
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
                        <button
                          type="button"
                          onClick={handleAddExclusion}
                          className="bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 py-2 px-3 rounded-xl text-xs font-bold"
                        >
                          Добавить исключение
                        </button>
                      </div>
                    </div>
                  )}

                  {room.status === 'lobby' && isOrganizer && (
                    <button
                      type="button"
                      disabled={adminActionBusy}
                      onClick={handleDrawNames}
                      className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 disabled:opacity-50 text-white font-extrabold py-3.5 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-md shadow-red-900/20"
                    >
                      <Shuffle className="w-4 h-4" />
                      <span>
                        {t('drawBtn')} ({participants.length} чел.) 🎄
                      </span>
                    </button>
                  )}
                </div>

                {/* ПОЛНАЯ КАРТОЧКА СВОДКИ КОМНАТЫ */}
                <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#154734] via-[#1B5840] to-[#0E3123] text-white p-5 md:p-6 shadow-lg border border-amber-300/25 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300 bg-white/10 px-3 py-1 rounded-full">
                      Сводка комнаты
                    </span>
                    <span className="text-[11px] font-bold bg-amber-400/20 text-amber-200 border border-amber-300/30 px-2.5 py-0.5 rounded-full">
                      {statusSummaryText}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg md:text-xl font-extrabold leading-snug">{room.title}</h3>
                    <p className="text-xs text-emerald-100/80 mt-0.5">
                      {modeLabelText} •{' '}
                      <span className="font-mono text-amber-200">{room.invite_code}</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-black/20 border border-white/10 rounded-2xl p-2.5 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/75">
                        {t('budgetLabel')}
                      </p>
                      <p className="text-sm font-extrabold text-amber-300 mt-0.5 truncate">
                        {budgetSummaryText}
                      </p>
                    </div>

                    <div className="bg-black/20 border border-white/10 rounded-2xl p-2.5 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/75">
                        {t('summaryPlayersLabel')}
                      </p>
                      <p className="text-sm font-extrabold text-white mt-0.5 tabular-nums">
                        {participants.length}
                      </p>
                    </div>

                    <div className="bg-black/20 border border-white/10 rounded-2xl p-2.5 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/75">
                        {t('summaryReadinessLabel')}
                      </p>
                      <p className="text-sm font-extrabold text-emerald-200 mt-0.5 tabular-nums">
                        {readyCount}/{participants.length}
                      </p>
                    </div>
                  </div>

                  {room.status === 'drawn' && participants.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-emerald-100/85">
                        <span>
                          {t('stepWrapped')}: {wrappedCount} / {participants.length}
                        </span>
                        <span className="font-bold text-amber-200 tabular-nums">
                          {readinessPercent}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-black/25 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-300 to-amber-400 transition-all duration-500"
                          style={{ width: `${readinessPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleShareSummaryCard}
                    className="w-full bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold py-2.5 px-4 rounded-2xl text-xs flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition"
                  >
                    {summaryCopied ? (
                      <>
                        <Check className="w-4 h-4 text-[#154734]" />
                        <span>{t('summaryCopiedBtn')}</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4 text-[#154734]" />
                        <span>{t('summaryShareBtn')}</span>
                      </>
                    )}
                  </button>
                </section>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
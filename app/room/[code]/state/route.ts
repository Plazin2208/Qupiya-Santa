import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const { deviceToken, authUserId } = await req.json();
    const supabase = getSupabaseAdmin();

    // 1. Определяем текущего пользователя (по Supabase Auth или device_token)
    let currentUser: { id: string; display_name: string } | null = null;

    if (authUserId && typeof authUserId === 'string') {
      const { data: byAuth } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('auth_user_id', authUserId)
        .maybeSingle();
      if (byAuth) currentUser = byAuth;
    }

    if (!currentUser && deviceToken && typeof deviceToken === 'string') {
      const { data: byDevice } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('device_token', deviceToken)
        .maybeSingle();
      if (byDevice) currentUser = byDevice;
    }

    // 2. Загружаем комнату
    const { data: room } = await supabase
      .from('rooms')
      .select('*')
      .eq('invite_code', code)
      .maybeSingle();

    if (!room) {
      return NextResponse.json({ room: null }, { status: 404 });
    }

    // 3. Загружаем участников комнаты
    const { data: rawParts } = await supabase
      .from('participants')
      .select('*')
      .eq('room_id', room.id)
      .order('created_at', { ascending: true });

    const list = rawParts || [];
    const meRaw = currentUser
      ? list.find((p) => p.user_id === currentUser.id) || null
      : null;

    const santasRevealed = Boolean(room.santas_revealed);

    // Очищаем список участников от ПИН-кодов и скрытых пар
    const safeParticipants = list.map((p) => ({
      id: p.id,
      room_id: p.room_id,
      user_id: p.user_id,
      name: p.name,
      has_pin: Boolean(p.pin_code),
      is_claimed: p.is_claimed,
      excluded_participant_ids: p.excluded_participant_ids || [],
      // Полную цепочку отдаём ТОЛЬКО когда организатор нажал «Раскрыть всех Сант»
      target_participant_id: santasRevealed ? p.target_participant_id : null,
      gift_status: p.gift_status,
      clue_text: p.clue_text,
    }));

    // Для режима «Пары из жизни (самостоятельный выбор)» отдаём только список ID уже занятых получателей
    const takenTargetIds =
      room.mode === 'custom_pairs' && room.custom_pairs_source === 'self_pick'
        ? list
            .map((p) => p.target_participant_id)
            .filter((id): id is string => Boolean(id))
            .sort()
        : [];

    // 4. Загружаем остальные комнаты пользователя (для быстрого переключения и импорта вишлиста)
    let otherRooms: { room: unknown; participantId: string }[] = [];
    if (currentUser) {
      const { data: myPartsAll } = await supabase
        .from('participants')
        .select('id, room_id')
        .eq('user_id', currentUser.id);

      const roomIds = Array.from(
        new Set((myPartsAll || []).map((p) => p.room_id).filter(Boolean))
      );

      if (roomIds.length > 0) {
        const { data: roomsList } = await supabase
          .from('rooms')
          .select('*')
          .in('id', roomIds)
          .order('created_at', { ascending: false });

        for (const r of roomsList || []) {
          const match = (myPartsAll || []).find((p) => p.room_id === r.id);
          if (match) {
            otherRooms.push({ room: r, participantId: match.id });
          }
        }
      }
    }

    // 5. Данные для вошедшего участника (его подопечный, статус его Санты, вишлисты и сообщения)
    let me = null;
    let target = null;
    let mySanta = null;
    let myWishlist: unknown[] = [];
    let targetWishlist: unknown[] = [];
    let messages: unknown[] = [];

    if (meRaw) {
      me = {
        id: meRaw.id,
        room_id: meRaw.room_id,
        user_id: meRaw.user_id,
        name: meRaw.name,
        has_pin: Boolean(meRaw.pin_code),
        is_claimed: meRaw.is_claimed,
        excluded_participant_ids: meRaw.excluded_participant_ids || [],
        target_participant_id: meRaw.target_participant_id,
        gift_status: meRaw.gift_status,
        clue_text: meRaw.clue_text,
      };

      const targetFull = meRaw.target_participant_id
        ? list.find((p) => p.id === meRaw.target_participant_id) || null
        : null;

      if (targetFull) {
        target = {
          id: targetFull.id,
          room_id: targetFull.room_id,
          user_id: targetFull.user_id,
          name: targetFull.name,
          has_pin: Boolean(targetFull.pin_code),
          is_claimed: targetFull.is_claimed,
          excluded_participant_ids: targetFull.excluded_participant_ids || [],
          target_participant_id: santasRevealed ? targetFull.target_participant_id : null,
          gift_status: targetFull.gift_status,
          clue_text: targetFull.clue_text,
        };
      }

      const santaFull =
        list.find((p) => p.target_participant_id === meRaw.id) || null;

      if (santaFull) {
        mySanta = {
          id: santaFull.id,
          room_id: santaFull.room_id,
          user_id: null,
          name: santasRevealed ? santaFull.name : 'Тайный Санта',
          has_pin: false,
          is_claimed: santaFull.is_claimed,
          excluded_participant_ids: [],
          target_participant_id: meRaw.id,
          gift_status: santaFull.gift_status,
          clue_text: santaFull.clue_text,
        };
      }

      const allowAfterDraw = Boolean(room.allow_group_chat_after_draw);
      const queries: PromiseLike<unknown>[] = [
        supabase
          .from('wishlist_items')
          .select('*')
          .eq('participant_id', meRaw.id)
          .order('created_at', { ascending: false })
          .then(({ data }) => data || []),
        targetFull
          ? supabase
              .from('wishlist_items')
              .select('*')
              .eq('participant_id', targetFull.id)
              .order('created_at', { ascending: false })
              .then(({ data }) => data || [])
          : Promise.resolve([]),
      ];

      if (room.status === 'lobby' || allowAfterDraw) {
        queries.push(
          supabase
            .from('anonymous_messages')
            .select('*')
            .eq('room_id', room.id)
            .eq('channel', 'group_lobby')
            .order('created_at', { ascending: true })
            .then(({ data }) => data || [])
        );
      } else {
        queries.push(Promise.resolve([]));
      }

      if (room.status !== 'lobby') {
        queries.push(
          supabase
            .from('anonymous_messages')
            .select('*')
            .eq('room_id', room.id)
            .in('channel', ['santa_to_target', 'target_to_santa'])
            .or(
              `sender_participant_id.eq.${meRaw.id},recipient_participant_id.eq.${meRaw.id}`
            )
            .order('created_at', { ascending: true })
            .then(({ data }) => data || [])
        );
      } else {
        queries.push(Promise.resolve([]));
      }

      const [mineWish, tWish, groupMsgs, directMsgs] = await Promise.all(queries);
      myWishlist = mineWish as unknown[];
      targetWishlist = tWish as unknown[];

      const merged = [
        ...(groupMsgs as { id: string; created_at: string }[]),
        ...(directMsgs as { id: string; created_at: string }[]),
      ].sort((a, b) => a.created_at.localeCompare(b.created_at));

      const uniqueMap = new Map<string, unknown>();
      for (const m of merged) {
        uniqueMap.set(m.id, m);
      }
      messages = Array.from(uniqueMap.values());
    }

    return NextResponse.json({
      room,
      currentUser,
      participants: safeParticipants,
      takenTargetIds,
      otherRooms,
      me,
      target,
      mySanta,
      myWishlist,
      targetWishlist,
      messages,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
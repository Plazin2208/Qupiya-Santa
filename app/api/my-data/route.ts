import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { deviceToken, authUserId, telegramId } = body;
    const supabase = getSupabaseAdmin();

    // 1. Находим профиль пользователя по authUserId, deviceToken или telegramId
    let user = null;

    if (authUserId && typeof authUserId === 'string') {
      const { data: byAuth } = await supabase
        .from('users')
        .select('*')
        .eq('auth_user_id', authUserId)
        .maybeSingle();
      if (byAuth) user = byAuth;
    }

    if (!user && deviceToken && typeof deviceToken === 'string') {
      const { data: byDevice } = await supabase
        .from('users')
        .select('*')
        .eq('device_token', deviceToken)
        .maybeSingle();
      if (byDevice) user = byDevice;
    }

    if (!user && telegramId) {
      const { data: byTg } = await supabase
        .from('users')
        .select('*')
        .eq('telegram_id', String(telegramId))
        .maybeSingle();
      if (byTg) user = byTg;
    }

    if (!user) {
      return NextResponse.json({
        user: null,
        rooms: [],
        wishes: [],
        threads: [],
      });
    }

    // Привязываем telegram_id, если зашли из Telegram Mini App впервые
    if (telegramId && !user.telegram_id) {
      const { data: updatedUser } = await supabase
        .from('users')
        .update({ telegram_id: String(telegramId) })
        .eq('id', user.id)
        .select()
        .single();
      if (updatedUser) user = updatedUser;
    }

    // 2. Получаем все записи участника для этого пользователя
    const { data: myParts } = await supabase
      .from('participants')
      .select('id, room_id, user_id, name, gift_status, target_participant_id')
      .eq('user_id', user.id);

    const parts = myParts || [];
    if (parts.length === 0) {
      return NextResponse.json({
        user,
        rooms: [],
        wishes: [],
        threads: [],
      });
    }

    const roomIds = Array.from(new Set(parts.map((p) => p.room_id)));
    const partIds = parts.map((p) => p.id);

    // 3. Параллельно грузим комнаты, всех участников этих комнат, вишлисты и сообщения
    const [
      { data: roomsData },
      { data: allRoomParts },
      { data: wishesData },
      { data: msgsData },
    ] = await Promise.all([
      supabase
        .from('rooms')
        .select('id, invite_code, title, status')
        .in('id', roomIds),
      supabase
        .from('participants')
        .select('id, room_id, name, target_participant_id')
        .in('room_id', roomIds),
      supabase
        .from('wishlist_items')
        .select('*')
        .in('participant_id', partIds)
        .order('created_at', { ascending: false }),
      supabase
        .from('anonymous_messages')
        .select('*')
        .in('room_id', roomIds)
        .in('channel', ['santa_to_target', 'target_to_santa'])
        .order('created_at', { ascending: true }),
    ]);

    const roomMap = new Map<string, { id: string; invite_code: string; title: string; status: string }>();
    for (const r of roomsData || []) {
      roomMap.set(r.id, r);
    }

    const partsByRoom = new Map<
      string,
      { id: string; room_id: string; name: string; target_participant_id: string | null }[]
    >();
    for (const p of allRoomParts || []) {
      const arr = partsByRoom.get(p.room_id) || [];
      arr.push(p);
      partsByRoom.set(p.room_id, arr);
    }

    // 4. Формируем список комнат (для Профиля и Вишлиста)
    const rooms = [];
    for (const p of parts) {
      const r = roomMap.get(p.room_id);
      if (r) {
        rooms.push({
          id: r.id,
          invite_code: r.invite_code,
          title: r.title,
          status: r.status,
          participantId: p.id,
          gift_status: p.gift_status,
          has_target: Boolean(p.target_participant_id),
        });
      }
    }

    // 5. Формируем треды анонимных чатов (для страницы /chats)
    const allMsgs = msgsData || [];
    const threads = [];

    for (const me of parts) {
      const room = roomMap.get(me.room_id);
      if (!room || room.status !== 'drawn') continue;

      const roomParts = partsByRoom.get(room.id) || [];
      const targetPart = me.target_participant_id
        ? roomParts.find((p) => p.id === me.target_participant_id) || null
        : null;
      const santaPart =
        roomParts.find((p) => p.target_participant_id === me.id) || null;

      if (targetPart) {
        const santaMsgs = allMsgs.filter(
          (m) =>
            m.room_id === room.id &&
            ((m.channel === 'santa_to_target' && m.sender_participant_id === me.id) ||
              (m.channel === 'target_to_santa' && m.recipient_participant_id === me.id))
        );

        threads.push({
          key: `${room.id}:as_santa`,
          room,
          me: {
            id: me.id,
            room_id: me.room_id,
            user_id: me.user_id,
            name: me.name,
            target_participant_id: me.target_participant_id,
          },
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

        threads.push({
          key: `${room.id}:as_target`,
          room,
          me: {
            id: me.id,
            room_id: me.room_id,
            user_id: me.user_id,
            name: me.name,
            target_participant_id: null,
          },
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

    return NextResponse.json({
      user,
      rooms,
      wishes: wishesData || [],
      threads,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Ошибка сервера';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
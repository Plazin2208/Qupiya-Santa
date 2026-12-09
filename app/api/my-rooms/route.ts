import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { deviceToken, authUserId } = body;
    const supabase = getSupabaseAdmin();

    // 1. Определяем текущего пользователя (по Supabase Auth или device_token)
    let currentUser: {
      id: string;
      display_name: string;
      email?: string | null;
      auth_user_id?: string | null;
    } | null = null;

    if (authUserId && typeof authUserId === 'string') {
      const { data: byAuth } = await supabase
        .from('users')
        .select('id, display_name, email, auth_user_id')
        .eq('auth_user_id', authUserId)
        .maybeSingle();
      if (byAuth) currentUser = byAuth;
    }

    if (!currentUser && deviceToken && typeof deviceToken === 'string') {
      const { data: byDevice } = await supabase
        .from('users')
        .select('id, display_name, email, auth_user_id')
        .eq('device_token', deviceToken)
        .maybeSingle();
      if (byDevice) currentUser = byDevice;
    }

    if (!currentUser) {
      return NextResponse.json({
        currentUser: null,
        items: [],
      });
    }

    // 2. Ищем все записи в participants для этого пользователя
    const { data: myParts } = await supabase
      .from('participants')
      .select('id, room_id, name, gift_status, target_participant_id, is_claimed')
      .eq('user_id', currentUser.id);

    // 3. Также ищем комнаты, где пользователь указан как организатор (на случай если он не в participants)
    const { data: organizedRooms } = await supabase
      .from('rooms')
      .select('*')
      .eq('organizer_user_id', currentUser.id);

    const participantRoomIds = (myParts || []).map((p) => p.room_id).filter(Boolean);
    const organizerRoomIds = (organizedRooms || []).map((r) => r.id).filter(Boolean);
    const allRoomIds = Array.from(new Set([...participantRoomIds, ...organizerRoomIds]));

    if (allRoomIds.length === 0) {
      return NextResponse.json({
        currentUser,
        items: [],
      });
    }

    // 4. Загружаем сами комнаты
    const { data: roomsList } = await supabase
      .from('rooms')
      .select('*')
      .in('id', allRoomIds)
      .order('created_at', { ascending: false });

    // 5. Считаем количество участников в каждой комнате (отдаём только count, без раскрытия пар)
    const { data: allRoomParts } = await supabase
      .from('participants')
      .select('id, room_id')
      .in('room_id', allRoomIds);

    const countByRoom = new Map<string, number>();
    for (const p of allRoomParts || []) {
      countByRoom.set(p.room_id, (countByRoom.get(p.room_id) || 0) + 1);
    }

    // 6. Собираем итоговый список для главной страницы, /wishlist и /chats
    const items = (roomsList || []).map((room) => {
      const myPart = (myParts || []).find((p) => p.room_id === room.id) || null;
      return {
        room,
        participantId: myPart?.id || null,
        participantName: myPart?.name || currentUser!.display_name,
        giftStatus: myPart?.gift_status || 'thinking',
        hasTarget: Boolean(myPart?.target_participant_id),
        isOrganizer: room.organizer_user_id === currentUser!.id,
        membersCount: countByRoom.get(room.id) || 0,
      };
    });

    return NextResponse.json({
      currentUser,
      items,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Ошибка загрузки комнат';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const pinAttempts = new Map<string, { count: number; lockedUntil: number }>();

function checkPinRateLimit(key: string): string | null {
  const now = Date.now();
  const entry = pinAttempts.get(key);
  if (entry && entry.lockedUntil > now) {
    const mins = Math.ceil((entry.lockedUntil - now) / 60000);
    return `Слишком много неверных попыток. Повторите через ${mins} мин.`;
  }
  return null;
}

function recordPinFailure(key: string) {
  const now = Date.now();
  const entry = pinAttempts.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= 5) {
    entry.lockedUntil = now + 15 * 60 * 1000;
    entry.count = 0;
  }
  pinAttempts.set(key, entry);
}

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

async function ensureServerUser(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  deviceToken: string,
  authUserId: string | null,
  authEmail: string | null,
  displayName: string
) {
  if (authUserId) {
    const { data: byAuth } = await supabase
      .from('users')
      .select('*')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (byAuth) return byAuth;
  }

  let { data: user } = await supabase
    .from('users')
    .select('*')
    .eq('device_token', deviceToken)
    .maybeSingle();

  if (!user) {
    const insertPayload: Record<string, unknown> = {
      device_token: deviceToken,
      display_name: displayName.trim(),
    };
    if (authUserId) {
      insertPayload.auth_user_id = authUserId;
      insertPayload.email = authEmail ?? null;
    }

    const { data: created, error } = await supabase
      .from('users')
      .insert(insertPayload)
      .select()
      .single();
    if (error) throw error;
    user = created;
  } else if (authUserId && !user.auth_user_id) {
    const { data: linked } = await supabase
      .from('users')
      .update({
        auth_user_id: authUserId,
        email: authEmail ?? user.email,
      })
      .eq('id', user.id)
      .select()
      .single();
    if (linked) user = linked;
  }

  return user;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const code = String(
      body.code ||
        body.inviteCode ||
        body.invite_code ||
        req.nextUrl.searchParams.get('code') ||
        ''
    ).trim();

    if (!code) {
      return NextResponse.json({ error: 'Не указан код комнаты' }, { status: 400 });
    }

    const { action, deviceToken, authUserId, authEmail } = body;
    const supabase = getSupabaseAdmin();

    const { data: room } = await supabase
      .from('rooms')
      .select('*')
      .eq('invite_code', code)
      .maybeSingle();

    if (!room) {
      return NextResponse.json({ error: 'Комната не найдена' }, { status: 404 });
    }

    let currentUser: { id: string; display_name: string } | null = null;
    if (authUserId) {
      const { data: byAuth } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('auth_user_id', authUserId)
        .maybeSingle();
      if (byAuth) currentUser = byAuth;
    }
    if (!currentUser && deviceToken) {
      const { data: byDevice } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('device_token', deviceToken)
        .maybeSingle();
      if (byDevice) currentUser = byDevice;
    }

    const isOrganizer = Boolean(
      currentUser && room.organizer_user_id === currentUser.id
    );

    // 1. Самостоятельный вход нового участника в лобби
    if (action === 'self_join') {
      const name = String(body.name || '').trim();
      const pin = String(body.pin || '').trim();
      if (!name) {
        return NextResponse.json({ error: 'Введите имя' }, { status: 400 });
      }
      if (!deviceToken) {
        return NextResponse.json({ error: 'Нет токена устройства' }, { status: 400 });
      }

      const user = await ensureServerUser(
        supabase,
        deviceToken,
        authUserId || null,
        authEmail || null,
        name
      );

      const { error } = await supabase.from('participants').insert({
        room_id: room.id,
        user_id: user.id,
        name,
        pin_code: room.require_pin && pin ? pin : null,
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      });

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 2. Вход в существующую карточку участника (с проверкой ПИН-кода или бумажки)
    if (action === 'claim') {
      const { participantId, pin, paperTargetId } = body;
      const limitKey = `${room.id}:${participantId}`;
      const rateError = checkPinRateLimit(limitKey);
      if (rateError) {
        return NextResponse.json({ error: rateError }, { status: 429 });
      }

      const { data: candidate } = await supabase
        .from('participants')
        .select('*')
        .eq('id', participantId)
        .eq('room_id', room.id)
        .maybeSingle();

      if (!candidate) {
        return NextResponse.json({ error: 'Участник не найден' }, { status: 404 });
      }
      if (candidate.is_claimed) {
        return NextResponse.json(
          { error: 'Этот профиль уже привязан к другому устройству' },
          { status: 403 }
        );
      }

      const isSelfPick =
        room.mode === 'custom_pairs' && room.custom_pairs_source === 'self_pick';

      if (isSelfPick) {
        if (!paperTargetId || paperTargetId === candidate.id) {
          return NextResponse.json(
            { error: 'Выбери из списка того, кто выпал тебе на бумажке.' },
            { status: 400 }
          );
        }
        const { data: alreadyTaken } = await supabase
          .from('participants')
          .select('id')
          .eq('room_id', room.id)
          .eq('target_participant_id', paperTargetId)
          .maybeSingle();

        if (alreadyTaken) {
          return NextResponse.json(
            { error: 'Этого участника уже отметил другой игрок. Проверь свою бумажку.' },
            { status: 400 }
          );
        }
      } else if (candidate.pin_code && candidate.pin_code !== String(pin || '').trim()) {
        recordPinFailure(limitKey);
        return NextResponse.json({ error: 'Неверный 4-значный ПИН-код!' }, { status: 403 });
      }

      pinAttempts.delete(limitKey);
      const user = await ensureServerUser(
        supabase,
        deviceToken,
        authUserId || null,
        authEmail || null,
        candidate.name
      );

      const updatePayload: Record<string, unknown> = {
        user_id: user.id,
        is_claimed: true,
        claimed_at: new Date().toISOString(),
      };
      if (isSelfPick) {
        updatePayload.target_participant_id = paperTargetId;
      }

      const { error } = await supabase
        .from('participants')
        .update(updatePayload)
        .eq('id', candidate.id);

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 3. Подтверждение своей бумажки в режиме «Пары из жизни»
    if (action === 'confirm_paper_target') {
      const { paperTargetId } = body;
      if (!currentUser) {
        return NextResponse.json({ error: 'Пользователь не найден' }, { status: 401 });
      }
      const { data: me } = await supabase
        .from('participants')
        .select('id')
        .eq('room_id', room.id)
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (!me || !paperTargetId || paperTargetId === me.id) {
        return NextResponse.json({ error: 'Выбери свободного участника из списка.' }, { status: 400 });
      }

      const { data: alreadyTaken } = await supabase
        .from('participants')
        .select('id')
        .eq('room_id', room.id)
        .eq('target_participant_id', paperTargetId)
        .maybeSingle();

      if (alreadyTaken) {
        return NextResponse.json({ error: 'Этот участник уже занят.' }, { status: 400 });
      }

      const { error } = await supabase
        .from('participants')
        .update({ target_participant_id: paperTargetId })
        .eq('id', me.id);

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 4. Сброс привязки устройства организатором
    if (action === 'reset_claim') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      const resetPayload: Record<string, unknown> = {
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
        .eq('id', body.participantId)
        .eq('room_id', room.id);

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 5. Добавление участника в лобби
    if (action === 'add_participant') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      const name = String(body.name || '').trim();
      const pin = String(body.pin || '').trim();
      if (!name) {
        return NextResponse.json({ error: 'Введите имя участника' }, { status: 400 });
      }
      const { error } = await supabase.from('participants').insert({
        room_id: room.id,
        name,
        pin_code: room.require_pin && pin ? pin : null,
      });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 6. Удаление участника из лобби
    if (action === 'remove_participant') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      await supabase
        .from('participants')
        .delete()
        .eq('id', body.participantId)
        .eq('room_id', room.id);
      return NextResponse.json({ ok: true });
    }

    // 7. Добавление анти-пары
    if (action === 'add_exclusion') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      const { fromId, toId } = body;
      if (!fromId || !toId || fromId === toId) {
        return NextResponse.json({ error: 'Некорректная пара' }, { status: 400 });
      }
      const { data: person } = await supabase
        .from('participants')
        .select('excluded_participant_ids')
        .eq('id', fromId)
        .eq('room_id', room.id)
        .maybeSingle();

      const updated = Array.from(
        new Set([...(person?.excluded_participant_ids || []), toId])
      );
      await supabase
        .from('participants')
        .update({ excluded_participant_ids: updated })
        .eq('id', fromId);
      return NextResponse.json({ ok: true });
    }

    // 8. Жеребьёвка (draw) и Пережеребьёвка (reroll)
    if (action === 'draw' || action === 'reroll') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }

      const { data: parts } = await supabase
        .from('participants')
        .select('id, excluded_participant_ids')
        .eq('room_id', room.id);

      if (!parts || parts.length < 3) {
        return NextResponse.json(
          { error: 'Для жеребьёвки нужно минимум 3 участника.' },
          { status: 400 }
        );
      }

      const cycle = buildValidCycle(parts);
      if (!cycle) {
        return NextResponse.json(
          { error: 'Не удалось подобрать пары с такими исключениями — сними часть запретов.' },
          { status: 400 }
        );
      }

      const resetGiftStatus = action === 'reroll';
      for (let i = 0; i < cycle.length; i++) {
        const giver = cycle[i];
        const receiver = cycle[(i + 1) % cycle.length];
        const payload: Record<string, unknown> = { target_participant_id: receiver };
        if (resetGiftStatus) payload.gift_status = 'thinking';

        const { error } = await supabase
          .from('participants')
          .update(payload)
          .eq('id', giver);
        if (error) throw error;
      }

      await supabase
        .from('rooms')
        .update({ status: 'drawn', santas_revealed: false })
        .eq('id', room.id);

      return NextResponse.json({ ok: true });
    }

    // 9. Добавление опоздавшего участника в существующий цикл без поломки пары
    if (action === 'insert_late') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      const name = String(body.name || '').trim();
      const pin = String(body.pin || '').trim();
      if (!name) {
        return NextResponse.json({ error: 'Введите имя' }, { status: 400 });
      }

      const { data: parts } = await supabase
        .from('participants')
        .select('id, target_participant_id, excluded_participant_ids')
        .eq('room_id', room.id);

      const assignedEdges = (parts || []).filter((p) => Boolean(p.target_participant_id));
      if (assignedEdges.length < 3) {
        return NextResponse.json(
          { error: 'Сначала проведите основную жеребьёвку (минимум 3 участника).' },
          { status: 400 }
        );
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('participants')
        .insert({
          room_id: room.id,
          name,
          pin_code: room.require_pin && pin ? pin : null,
          gift_status: 'thinking',
        })
        .select()
        .single();

      if (insertErr || !inserted) {
        throw insertErr || new Error('Не удалось создать участника');
      }

      const newId = inserted.id as string;
      const newExcl = new Set<string>(inserted.excluded_participant_ids || []);
      const shuffledEdges = [...assignedEdges].sort(() => Math.random() - 0.5);

      let spliced = false;
      for (const giver of shuffledEdges) {
        const receiverId = giver.target_participant_id!;
        const giverExcl = new Set<string>(giver.excluded_participant_ids || []);

        if (
          giver.id !== newId &&
          !giverExcl.has(newId) &&
          newId !== receiverId &&
          !newExcl.has(receiverId)
        ) {
          await supabase
            .from('participants')
            .update({ target_participant_id: newId })
            .eq('id', giver.id);

          await supabase
            .from('participants')
            .update({ target_participant_id: receiverId })
            .eq('id', newId);

          spliced = true;
          break;
        }
      }

      if (!spliced) {
        await supabase.from('participants').delete().eq('id', newId);
        return NextResponse.json({ error: 'NO_SLOT' }, { status: 400 });
      }

      return NextResponse.json({ ok: true });
    }

    // 10. Офлайн-круг: безопасный показ подопечного одному человеку
    if (action === 'offline_reveal') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      const { participantId, pin } = body;
      const { data: person } = await supabase
        .from('participants')
        .select('id, pin_code, target_participant_id')
        .eq('id', participantId)
        .eq('room_id', room.id)
        .maybeSingle();

      if (!person) {
        return NextResponse.json({ error: 'Участник не найден' }, { status: 404 });
      }
      if (person.pin_code && person.pin_code !== String(pin || '').trim()) {
        return NextResponse.json({ error: 'Неверный ПИН-код' }, { status: 403 });
      }

      const { data: targetPerson } = await supabase
        .from('participants')
        .select('name')
        .eq('id', person.target_participant_id)
        .maybeSingle();

      return NextResponse.json({ targetName: targetPerson?.name || '—' });
    }

    // 11. Обновление настроек комнаты организатором
    if (action === 'update_room') {
      if (!isOrganizer) {
        return NextResponse.json({ error: 'Только для организатора' }, { status: 403 });
      }
      const patch: Record<string, unknown> = {};
      if ('allow_group_chat_after_draw' in body) {
        patch.allow_group_chat_after_draw = Boolean(body.allow_group_chat_after_draw);
      }
      if ('exchange_date' in body) {
        patch.exchange_date = body.exchange_date || null;
      }
      if ('santas_revealed' in body) {
        patch.santas_revealed = Boolean(body.santas_revealed);
      }

      const { error } = await supabase
        .from('rooms')
        .update(patch)
        .eq('id', room.id);

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 12. Обновление статуса подарка (Выбираю / Купил / Упаковал)
    if (action === 'update_gift_status') {
      if (!currentUser) {
        return NextResponse.json({ error: 'Не авторизован' }, { status: 401 });
      }
      const { error } = await supabase
        .from('participants')
        .update({ gift_status: body.status })
        .eq('room_id', room.id)
        .eq('user_id', currentUser.id);

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // 13. Отправка сообщения в анонимный чат (групповой или личный)
    if (action === 'send_message') {
      if (!currentUser) {
        return NextResponse.json({ error: 'Не авторизован' }, { status: 401 });
      }
      const cleanBody = String(body.body || body.text || '').trim();
      if (!cleanBody) {
        return NextResponse.json({ error: 'Пустое сообщение' }, { status: 400 });
      }

      const { data: me } = await supabase
        .from('participants')
        .select('id, target_participant_id')
        .eq('room_id', room.id)
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (!me) {
        return NextResponse.json({ error: 'Вы не участник комнаты' }, { status: 403 });
      }

      const useGroup =
        body.channel === 'group_lobby' ||
        Boolean(body.forceGroupChannel) ||
        room.status === 'lobby';
      const allowAfterDraw = Boolean(room.allow_group_chat_after_draw);

      if (useGroup) {
        if (room.status !== 'lobby' && !allowAfterDraw) {
          return NextResponse.json({ error: 'Групповой чат закрыт' }, { status: 403 });
        }
        const { error } = await supabase.from('anonymous_messages').insert({
          room_id: room.id,
          sender_participant_id: me.id,
          recipient_participant_id: me.id,
          channel: 'group_lobby',
          body: cleanBody,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      const chatTab =
        body.chatTab ||
        (body.channel === 'santa_to_target'
          ? 'to_target'
          : body.channel === 'target_to_santa'
          ? 'to_santa'
          : 'to_target');

      if (chatTab === 'to_target') {
        if (!me.target_participant_id) {
          return NextResponse.json({ error: 'Подопечный не назначен' }, { status: 400 });
        }
        const { error } = await supabase.from('anonymous_messages').insert({
          room_id: room.id,
          sender_participant_id: me.id,
          recipient_participant_id: me.target_participant_id,
          channel: 'santa_to_target',
          body: cleanBody,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true });
      } else {
        const { data: santa } = await supabase
          .from('participants')
          .select('id')
          .eq('room_id', room.id)
          .eq('target_participant_id', me.id)
          .maybeSingle();

        if (!santa) {
          return NextResponse.json({ error: 'Санта не найден' }, { status: 400 });
        }
        const { error } = await supabase.from('anonymous_messages').insert({
          room_id: room.id,
          sender_participant_id: me.id,
          recipient_participant_id: santa.id,
          channel: 'target_to_santa',
          body: cleanBody,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
    }

    return NextResponse.json({ error: 'Неизвестное действие' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Ошибка сервера';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
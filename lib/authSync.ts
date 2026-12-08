import { supabase, getOrCreateDeviceToken } from './supabase';

export async function syncAuthSessionWithUserProfile(preferredName?: string) {
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  const deviceToken = getOrCreateDeviceToken();

  if (!authUser) {
    return null;
  }

  const fallbackName =
    preferredName?.trim() ||
    authUser.user_metadata?.display_name?.trim() ||
    authUser.email?.split('@')[0] ||
    'Игрок';

  const { data: byAuth } = await supabase
    .from('users')
    .select('*')
    .eq('auth_user_id', authUser.id)
    .maybeSingle();

  const { data: byDevice } = await supabase
    .from('users')
    .select('*')
    .eq('device_token', deviceToken)
    .maybeSingle();

  if (byAuth) {
    const { data: updated } = await supabase
      .from('users')
      .update({
        email: authUser.email ?? byAuth.email,
        display_name: preferredName?.trim() || byAuth.display_name || fallbackName,
        device_token: byAuth.device_token || deviceToken,
      })
      .eq('id', byAuth.id)
      .select()
      .single();

    if (byAuth.device_token && byAuth.device_token !== deviceToken && typeof window !== 'undefined') {
      window.localStorage.setItem('qupiya_device_token', byAuth.device_token);
    }

    return updated || byAuth;
  }

  if (byDevice) {
    const { data: claimed } = await supabase
      .from('users')
      .update({
        auth_user_id: authUser.id,
        email: authUser.email ?? byDevice.email,
        display_name: preferredName?.trim() || byDevice.display_name || fallbackName,
      })
      .eq('id', byDevice.id)
      .select()
      .single();

    return claimed || byDevice;
  }

  const { data: created, error } = await supabase
    .from('users')
    .insert({
      auth_user_id: authUser.id,
      email: authUser.email ?? null,
      device_token: deviceToken,
      display_name: fallbackName,
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return created;
}
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Генерируем или достаём уникальный токен устройства, чтобы помнить все игры пользователя без регистрации
export function getOrCreateDeviceToken(): string {
  if (typeof window === 'undefined') return '';
  let token = localStorage.getItem('qupiya_device_token');
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem('qupiya_device_token', token);
  }
  return token;
}
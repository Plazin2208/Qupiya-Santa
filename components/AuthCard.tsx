'use client';

import React, { useState } from 'react';
import { LogIn, UserPlus, LogOut, Mail, Lock, User } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { syncAuthSessionWithUserProfile } from '../lib/authSync';

interface AuthCardProps {
  currentEmail?: string | null;
  currentDisplayName?: string;
  onAuthChanged?: () => void;
}

export default function AuthCard({
  currentEmail,
  currentDisplayName,
  onAuthChanged,
}: AuthCardProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState(currentDisplayName || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    setErrorMsg(null);

    try {
      if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim() || undefined },
          },
        });
        if (error) throw error;

        if (data.session) {
          await syncAuthSessionWithUserProfile(name.trim());
          setFeedback('Аккаунт создан и привязан к вашим играм!');
          onAuthChanged?.();
        } else {
          setFeedback('Письмо для подтверждения отправлено на почту.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;

        await syncAuthSessionWithUserProfile(name.trim() || undefined);
        setFeedback('Вход выполнен!');
        onAuthChanged?.();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Ошибка авторизации');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    setLoading(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await supabase.auth.signOut();
      setFeedback('Вы вышли из аккаунта.');
      onAuthChanged?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Ошибка выхода');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white border border-amber-900/10 rounded-3xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold text-base text-stone-900">
          {currentEmail ? 'Аккаунт привязан' : 'Вход и регистрация'}
        </h2>
        {currentEmail && (
          <span className="text-[11px] font-bold bg-emerald-50 text-[#154734] border border-emerald-200 px-2.5 py-1 rounded-full truncate max-w-[180px]">
            {currentEmail}
          </span>
        )}
      </div>

      {currentEmail ? (
        <div className="space-y-3">
          <p className="text-xs text-stone-600">
            Ваши комнаты, вишлисты и анонимные чаты сохранены в аккаунте и доступны с других устройств.
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={handleSignOut}
            className="w-full bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold py-2.5 px-4 rounded-2xl text-xs inline-flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Выйти из аккаунта</span>
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setFeedback(null);
              }}
              className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                mode === 'login'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Войти</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
                setFeedback(null);
              }}
              className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                mode === 'register'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Регистрация</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-2.5">
            {mode === 'register' && (
              <div className="relative">
                <User className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  placeholder="Твоё имя (например, Алина)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
                />
              </div>
            )}

            <div className="relative">
              <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Пароль (минимум 6 символов)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-stone-200 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-[#D93829] to-[#E54637] hover:brightness-105 disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-sm shadow-sm transition"
            >
              {loading
                ? 'Подождите...'
                : mode === 'register'
                ? 'Зарегистрироваться'
                : 'Войти в аккаунт'}
            </button>
          </form>
        </>
      )}

      {feedback && (
        <p className="text-xs font-bold text-[#154734] bg-emerald-50 border border-emerald-200/80 px-3 py-2 rounded-2xl">
          {feedback}
        </p>
      )}
      {errorMsg && (
        <p className="text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200/80 px-3 py-2 rounded-2xl">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
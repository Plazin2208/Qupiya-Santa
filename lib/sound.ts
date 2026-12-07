'use client';

const SOUND_KEY = 'qupiya_sound_enabled';

export function isSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const saved = localStorage.getItem(SOUND_KEY);
  return saved === null ? true : saved === 'true';
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_KEY, String(enabled));
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startTime: number,
  duration: number,
  volume = 0.12
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration);
}

// Новогодний перезвон при открытии конверта Санты
export function playEnvelopeBells(): void {
  if (!isSoundEnabled() || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Аккорд-перезвон (До6 - Ми6 - Соль6 - До7)
    const notes = [1046.5, 1318.5, 1568.0, 2093.0];
    notes.forEach((freq, i) => {
      playTone(ctx, freq, now + i * 0.08, 0.65, 0.1);
    });
  } catch {
    // Игнорируем, если браузер заблокировал автозвук
  }
}

// Лёгкий «динь» при отправке сообщения в анонимном чате
export function playMessageChime(): void {
  if (!isSoundEnabled() || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    playTone(ctx, 1318.5, now, 0.25, 0.07);
    playTone(ctx, 1760.0, now + 0.06, 0.35, 0.06);
  } catch {
    // Игнорируем ошибку
  }
}
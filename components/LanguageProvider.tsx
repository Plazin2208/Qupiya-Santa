'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { Lang, TRANSLATIONS, TranslationKey } from '../lib/i18n';

interface LanguageContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ru',
  setLang: () => {},
  t: (key) => TRANSLATIONS.ru[key],
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('ru');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem('qupiya_lang') as Lang | null;
    if (saved === 'ru' || saved === 'kk' || saved === 'en') {
      setLangState(saved);
    }
  }, []);

  function setLang(newLang: Lang) {
    setLangState(newLang);
    if (typeof window !== 'undefined') {
      localStorage.setItem('qupiya_lang', newLang);
    }
  }

  function t(key: TranslationKey): string {
    return TRANSLATIONS[lang][key] || TRANSLATIONS.ru[key];
  }

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageSwitcher() {
  const { lang, setLang } = useLanguage();

  const options: { id: Lang; label: string }[] = [
    { id: 'ru', label: 'RU' },
    { id: 'kk', label: 'ҚАЗ' },
    { id: 'en', label: 'EN' },
  ];

  return (
    <div className="inline-flex items-center bg-white/90 backdrop-blur border border-amber-900/15 rounded-full p-0.5 shadow-sm">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => setLang(opt.id)}
          className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition ${
            lang === opt.id
              ? 'bg-[#D93829] text-white shadow-xs'
              : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
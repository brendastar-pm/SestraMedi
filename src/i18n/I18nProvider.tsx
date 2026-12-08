import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getLocales } from 'expo-localization';
import { useSQLiteContext } from 'expo-sqlite';
import { getSetting, setSetting } from '../data/db';
import { strings, type Lang, type StringKey } from './strings';

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: StringKey) => string;
}

const I18nContext = createContext<I18n | null>(null);

function deviceLang(): Lang {
  return getLocales()[0]?.languageCode === 'en' ? 'en' : 'sr';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [lang, setLangState] = useState<Lang>(deviceLang);

  useEffect(() => {
    getSetting(db, 'lang').then((saved) => {
      if (saved === 'sr' || saved === 'en') setLangState(saved);
    });
  }, [db]);

  const setLang = useCallback(
    (next: Lang) => {
      setLangState(next);
      setSetting(db, 'lang', next);
    },
    [db],
  );

  const value = useMemo<I18n>(
    () => ({ lang, setLang, t: (key) => strings[lang][key] }),
    [lang, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

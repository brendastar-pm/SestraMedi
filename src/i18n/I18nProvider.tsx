import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { getLocales } from 'expo-localization';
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
  // TODO(phase 1): persist the choice in the local database.
  const [lang, setLang] = useState<Lang>(deviceLang);
  const value = useMemo<I18n>(
    () => ({ lang, setLang, t: (key) => strings[lang][key] }),
    [lang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

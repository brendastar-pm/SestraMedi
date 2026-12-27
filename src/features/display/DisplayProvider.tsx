import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { getSetting, setSetting } from '../../data/db';
import { applyDisplay, TEXT_STEPS, type Look } from '../../theme';
import { stopSpeaking } from '../speech/speak';
import type { ReadRate } from '../speech/text';

/** Standardni, Jak kontrast, Tamni, or "Kao na telefonu" (Tamni when the phone is dark). */
export type LookChoice = Look | 'system';

interface Display {
  look: LookChoice;
  /** Index into TEXT_STEPS. */
  textStep: number;
  readAloud: boolean;
  readRate: ReadRate;
  setLook: (l: LookChoice) => void;
  setTextStep: (i: number) => void;
  setReadAloud: (on: boolean) => void;
  setReadRate: (r: ReadRate) => void;
  /** Changes whenever the screens must be drawn again. */
  drawKey: string;
}

let applied = '';
function applyNow(key: string, look: Look, step: number) {
  applied = key;
  applyDisplay(look, TEXT_STEPS[step]);
}

const DisplayContext = createContext<Display | null>(null);

const LOOKS: LookChoice[] = ['standard', 'contrast', 'dark', 'system'];

/**
 * Izgled i čitanje: the look, the text size and reading aloud, saved on the phone. The screens are
 * drawn once these are known, so the app never flashes in the wrong look.
 */
export function DisplayProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const scheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [look, setLookState] = useState<LookChoice>('standard');
  const [textStep, setStepState] = useState(0);
  const [readAloud, setReadState] = useState(false);
  const [readRate, setRateState] = useState<ReadRate>('normal');

  useEffect(() => {
    Promise.all(['look', 'textStep', 'readAloud', 'readRate'].map((k) => getSetting(db, k)))
      .then(([l, s, r, rate]) => {
        if (l && (LOOKS as string[]).includes(l)) setLookState(l as LookChoice);
        const i = Number(s);
        if (Number.isInteger(i) && i >= 0 && i < TEXT_STEPS.length) setStepState(i);
        setReadState(r === '1');
        if (rate === 'slow' || rate === 'normal') setRateState(rate);
      })
      .finally(() => setReady(true));
  }, [db]);

  const effective: Look = look === 'system' ? (scheme === 'dark' ? 'dark' : 'standard') : look;
  const drawKey = `${effective}|${textStep}`;
  // Before anything below is drawn: the screens read the colours and sizes while drawing.
  if (applied !== drawKey) applyNow(drawKey, effective, textStep);

  const setLook = useCallback((l: LookChoice) => {
    setLookState(l);
    setSetting(db, 'look', l);
  }, [db]);
  const setTextStep = useCallback((i: number) => {
    const n = Math.max(0, Math.min(TEXT_STEPS.length - 1, i));
    setStepState(n);
    setSetting(db, 'textStep', String(n));
  }, [db]);
  const setReadAloud = useCallback((on: boolean) => {
    setReadState(on);
    if (!on) stopSpeaking();
    setSetting(db, 'readAloud', on ? '1' : '0');
  }, [db]);
  const setReadRate = useCallback((r: ReadRate) => {
    setRateState(r);
    setSetting(db, 'readRate', r);
  }, [db]);

  const value = useMemo<Display>(
    () => ({ look, textStep, readAloud, readRate, setLook, setTextStep, setReadAloud, setReadRate, drawKey }),
    [look, textStep, readAloud, readRate, setLook, setTextStep, setReadAloud, setReadRate, drawKey],
  );
  if (!ready) return null;
  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;
}

export function useDisplay(): Display {
  const ctx = useContext(DisplayContext);
  if (!ctx) throw new Error('useDisplay must be used inside DisplayProvider');
  return ctx;
}

/** Draws its children again from scratch when the look or text size changes. */
export function Redraw({ children }: { children: ReactNode }) {
  const { drawKey } = useDisplay();
  return <Fragment key={drawKey}>{children}</Fragment>;
}

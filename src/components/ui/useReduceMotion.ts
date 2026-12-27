import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** The phone's "Remove animations" setting (WCAG 2.3.3): sheets then appear without sliding. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

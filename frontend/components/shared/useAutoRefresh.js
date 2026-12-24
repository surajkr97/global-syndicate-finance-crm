'use client';

import { useEffect, useRef } from 'react';

export const TEN_MINUTES = 10 * 60 * 1000;

// Runs `refresh` every `every` ms while the tab is in view, and straight away when the
// tab comes back into view after at least that long. `since` is when the data was last loaded.
export default function useAutoRefresh(refresh, { every = TEN_MINUTES, enabled = true, since } = {}) {
  const saved = useRef(refresh);
  const last = useRef(since || Date.now());

  useEffect(() => { saved.current = refresh; }, [refresh]);
  useEffect(() => { if (since) last.current = since; }, [since]);

  useEffect(() => {
    if (!enabled) return undefined;
    const due = () => document.visibilityState === 'visible' && Date.now() - last.current >= every;
    const run = () => {
      last.current = Date.now();
      saved.current();
    };
    const timer = setInterval(() => { if (due()) run(); }, Math.min(every, 60 * 1000));
    const onShow = () => { if (due()) run(); };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [every, enabled]);
}

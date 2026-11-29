import { useEffect, useRef } from 'react';

/**
 * Silently refreshes page data on an interval and when the user returns to the tab.
 * - Automatically pauses when `paused` is true (e.g. a modal/form is open) or the tab is hidden.
 * - Prevents overlapping refreshes and enforces a short cooldown on focus events.
 */
export function useLiveRefresh(refreshFn, { intervalMs = 12000, enabled = true, paused = false, focusCooldownMs = 3000 } = {}) {
  const fnRef = useRef(refreshFn);
  const inFlightRef = useRef(false);
  const lastRunRef = useRef(0);

  useEffect(() => {
    fnRef.current = refreshFn;
  }, [refreshFn]);

  useEffect(() => {
    if (!enabled || paused) return;

    const trigger = async () => {
      if (inFlightRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastRunRef.current < focusCooldownMs) return;
      lastRunRef.current = now;
      inFlightRef.current = true;
      try {
        await fnRef.current?.();
      } catch {
        // Silent background refresh must never surface unhandled errors
      } finally {
        inFlightRef.current = false;
      }
    };

    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      trigger();
    }, intervalMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') trigger();
    };
    const onFocus = () => trigger();

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, paused, intervalMs, focusCooldownMs]);
}

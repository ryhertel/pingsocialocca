import { useEffect } from 'react';
import { lastActivity, noteActivity } from '@/lib/privacyPin';
import { useSettingsStore } from '@/stores/useSettingsStore';

const ACTIVITY_THROTTLE_MS = 3000;

/** Locks Ping once nobody has touched any of its tabs for the chosen time. */
export function usePrivacyLock(): void {
  const active = useSettingsStore((s) => s.privacyLock && !s.isLocked);
  const autoLockMinutes = useSettingsStore((s) => s.autoLockMinutes);
  const lock = useSettingsStore((s) => s.lock);

  useEffect(() => {
    if (!active) return;
    const limit = autoLockMinutes * 60_000;
    let timer = 0;
    let noted = Date.now();
    noteActivity();

    const check = () => {
      const remaining = limit - (Date.now() - lastActivity());
      if (remaining <= 0) lock();
      else timer = window.setTimeout(check, remaining);
    };
    timer = window.setTimeout(check, limit);

    const onActivity = () => {
      const now = Date.now();
      if (now - noted < ACTIVITY_THROTTLE_MS) return;
      // Waking a sleeping computer fires this before the overdue timer does.
      if (now - lastActivity() >= limit) {
        lock();
        return;
      }
      noted = now;
      noteActivity();
    };
    const events = ['keydown', 'pointerdown', 'touchstart', 'mousemove'] as const;
    for (const name of events) window.addEventListener(name, onActivity);
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, onActivity);
    };
  }, [active, autoLockMinutes, lock]);
}

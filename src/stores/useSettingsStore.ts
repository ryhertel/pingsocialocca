import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemePreset, ColorMode, AnimationIntensity, ConnectionMode, AutoLockMinutes, ChatLayout } from '@/lib/types';
import { themePresets } from '@/lib/themes';
import {
  BRIDGE_KEY, PIN_STORAGE_KEY, checkPin, closeLock, createPin, forgetKey, lockedElsewhere, onPrivacyLock,
  openStored, pinState, readStored, removePin, writeStored,
  type PinCheck,
} from '@/lib/privacyPin';

interface SettingsState {
  displayName: string;
  theme: ThemePreset;
  colorMode: ColorMode;
  animationIntensity: AnimationIntensity;
  energyLevel: number; // 0-100
  muted: boolean;
  volume: number;
  idleChirps: boolean;
  dnd: boolean;
  connectionMode: ConnectionMode;
  bridgeUrl: string;
  privacyLock: boolean;
  autoLockMinutes: AutoLockMinutes;
  isLocked: boolean;
  /** Privacy Lock was on before it required a PIN, so it is off until one is chosen. */
  privacyLockNeedsPin: boolean;
  chatLayout: ChatLayout;

  setDisplayName: (name: string) => void;
  setTheme: (theme: ThemePreset) => void;
  setColorMode: (mode: ColorMode) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  setEnergyLevel: (level: number) => void;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  setIdleChirps: (enabled: boolean) => void;
  setDnd: (dnd: boolean) => void;
  setConnectionMode: (mode: ConnectionMode) => void;
  setBridgeUrl: (url: string) => void;
  /** Turn the lock on with a new PIN. False when the PIN could not be saved. */
  enablePrivacyLock: (pin: string) => Promise<boolean>;
  /** False while locked, or when the data could not be decrypted and stored. */
  disablePrivacyLock: () => Promise<boolean>;
  dismissPinNotice: () => void;
  setAutoLockMinutes: (minutes: AutoLockMinutes) => void;
  lock: () => void;
  unlock: (pin: string) => Promise<PinCheck>;
  setChatLayout: (layout: ChatLayout) => void;
}

const ENERGY_PRESETS = { minimal: 15, balanced: 50, expressive: 75, hyper: 100 };

const SETTINGS_KEY = 'ping-settings';
const DEFAULT_BRIDGE_URL = 'ws://127.0.0.1:3939/ping';

// The bridge address used to be saved with the other settings, which are never encrypted.
// Move it to its own key, where Privacy Lock protects it.
try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
  if (typeof saved?.state?.bridgeUrl === 'string') {
    const { bridgeUrl, ...state } = saved.state;
    if (localStorage.getItem(BRIDGE_KEY) === null) localStorage.setItem(BRIDGE_KEY, bridgeUrl);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...saved, state }));
  }
} catch { /* storage unavailable or unreadable */ }

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      displayName: 'Ping',
      theme: 'mint',
      colorMode: 'dark',
      animationIntensity: 'medium',
      energyLevel: 50,
      muted: false,
      volume: 0.7,
      idleChirps: false,
      dnd: false,
      connectionMode: 'demo',
      bridgeUrl: readStored(BRIDGE_KEY) ?? DEFAULT_BRIDGE_URL,
      // Both come from the PIN record, never from the saved settings (see merge).
      privacyLock: pinState().enabled,
      autoLockMinutes: 15,
      isLocked: pinState().locked,
      privacyLockNeedsPin: false,
      chatLayout: 'bubbles',

      setDisplayName: (displayName) => set({ displayName }),
      setTheme: (theme) => set({ theme }),
      setColorMode: (colorMode) => set({ colorMode }),
      setAnimationIntensity: (animationIntensity) => set({ animationIntensity }),
      setEnergyLevel: (energyLevel) => set({ energyLevel: Math.max(0, Math.min(100, energyLevel)) }),
      setMuted: (muted) => set({ muted }),
      setVolume: (volume) => set({ volume }),
      setIdleChirps: (idleChirps) => set({ idleChirps }),
      setDnd: (dnd) => set({ dnd }),
      setConnectionMode: (connectionMode) => set({ connectionMode }),
      setBridgeUrl: (bridgeUrl) => {
        set({ bridgeUrl });
        writeStored(BRIDGE_KEY, bridgeUrl);
      },
      enablePrivacyLock: async (pin) => {
        writeStored(BRIDGE_KEY, get().bridgeUrl);
        if (!(await createPin(pin))) return false;
        set({ privacyLock: true, privacyLockNeedsPin: false });
        return true;
      },
      disablePrivacyLock: async () => {
        if (get().isLocked || !(await removePin())) return false;
        set({ privacyLock: false });
        return true;
      },
      dismissPinNotice: () => set({ privacyLockNeedsPin: false }),
      setAutoLockMinutes: (autoLockMinutes) => set({ autoLockMinutes }),
      lock: () => {
        if (!get().privacyLock) return;
        set({ isLocked: true });
        closeLock(true);
      },
      unlock: async (pin) => {
        const result = await checkPin(pin);
        if (result.ok) set({ isLocked: false });
        return result;
      },
      setChatLayout: (chatLayout) => set({ chatLayout }),
    }),
    {
      name: SETTINGS_KEY,
      partialize: (state) => ({
        displayName: state.displayName,
        theme: state.theme,
        colorMode: state.colorMode,
        animationIntensity: state.animationIntensity,
        energyLevel: state.energyLevel,
        muted: state.muted,
        volume: state.volume,
        idleChirps: state.idleChirps,
        dnd: state.dnd,
        connectionMode: state.connectionMode,
        autoLockMinutes: state.autoLockMinutes,
        chatLayout: state.chatLayout,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>;
        const { enabled, locked } = pinState();
        const merged = { ...current, ...saved, privacyLock: enabled };
        return {
          ...merged,
          isLocked: locked,
          privacyLockNeedsPin: saved.privacyLock === true && !enabled,
        };
      },
    },
  ),
);

onPrivacyLock({
  // An open bridge connection keeps running; only the address is hidden.
  hide: () => useSettingsStore.setState({ bridgeUrl: DEFAULT_BRIDGE_URL }),
  // Setting it again also encrypts an address saved before it was protected.
  restore: async () => useSettingsStore.getState().setBridgeUrl((await openStored(BRIDGE_KEY)) ?? DEFAULT_BRIDGE_URL),
});

// Export energy presets for UI
export { ENERGY_PRESETS };

// Apply theme glow colors to CSS custom properties
function applyThemeToCSS() {
  const { theme } = useSettingsStore.getState();
  const preset = themePresets[theme];
  const toSpaced = (s: string) => s.replace(/,\s*/g, ' ');
  const root = document.documentElement;
  root.style.setProperty('--glow-primary', toSpaced(preset.glowPrimary));
  root.style.setProperty('--glow-secondary', toSpaced(preset.glowSecondary));
  root.style.setProperty('--ping-accent', toSpaced(preset.accent));
}

// Apply color mode class to <html>
function applyColorMode() {
  const { colorMode } = useSettingsStore.getState();
  const root = document.documentElement;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const isDark = colorMode === 'dark' || (colorMode === 'system' && mq.matches);
  root.classList.toggle('light', !isDark);
}

let mqListener: ((e: MediaQueryListEvent) => void) | null = null;

if (typeof document !== 'undefined') {
  // Lock and turn on or off in every open tab together. Each tab needs the PIN to open.
  window.addEventListener('storage', (e) => {
    if (e.key !== PIN_STORAGE_KEY) return;
    if (pinState().enabled) {
      if (!lockedElsewhere()) return;
      useSettingsStore.setState({ privacyLock: true, isLocked: true });
      closeLock(false);
    } else if (useSettingsStore.getState().isLocked) {
      // Another tab turned the lock off or erased the data; start from what is stored.
      window.location.reload();
    } else {
      forgetKey();
      useSettingsStore.setState({ privacyLock: false });
    }
  });
  setTimeout(() => { applyThemeToCSS(); applyColorMode(); }, 0);
  useSettingsStore.subscribe((state, prev) => {
    if (state.theme !== prev.theme) applyThemeToCSS();
    if (state.colorMode !== prev.colorMode) {
      applyColorMode();
      // Manage system listener
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mqListener) { mq.removeEventListener('change', mqListener); mqListener = null; }
      if (state.colorMode === 'system') {
        mqListener = () => applyColorMode();
        mq.addEventListener('change', mqListener);
      }
    }
  });
  // Init system listener if needed
  const initial = useSettingsStore.getState().colorMode;
  if (initial === 'system') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mqListener = () => applyColorMode();
    mq.addEventListener('change', mqListener);
  }
}

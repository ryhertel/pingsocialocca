import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CHAT_KEY, onPrivacyLock, openStored, readStored, removeStored, writeStored } from '@/lib/privacyPin';
import type { PersistentState, TransientReaction, ChatMessage, BridgeStatus, DiagnosticsEntry } from '@/lib/types';

let notifyCoalesceTimerId: number | null = null;
let reactionTimerId: number | null = null;

interface PingState {
  persistentState: PersistentState;
  transientReaction: TransientReaction;
  messages: ChatMessage[];
  bridgeStatus: BridgeStatus;
  diagnosticsLog: DiagnosticsEntry[];
  notifyBadgeCount: number;
  isComposerFocused: boolean;
  lastError: string | null;
  lastEventTs: number | null;

  setPersistentState: (state: PersistentState) => void;
  triggerReaction: (reaction: 'success' | 'notify') => void;
  addMessage: (msg: ChatMessage) => void;
  updateMessageReveal: (id: string, revealedText: string) => void;
  finishReveal: (id: string) => void;
  setBridgeStatus: (status: Partial<BridgeStatus>) => void;
  addDiagnosticsEntry: (entry: DiagnosticsEntry) => void;
  setIsComposerFocused: (focused: boolean) => void;
  setLastError: (error: string | null) => void;
  updateLastEventTs: () => void;
  clearMessages: () => void;
}

/** Saved messages, without reveal animations or blob URLs. */
function parseSaved(str: string | null) {
  if (!str) return null;
  const parsed = JSON.parse(str);
  if (parsed?.state?.messages) {
    parsed.state.messages = parsed.state.messages.map((m: ChatMessage) => ({
      ...m,
      isRevealing: false,
      revealedText: m.text,
      attachments: m.attachments?.map(({ dataBase64, blobUrl, ...rest }) => rest),
    }));
  }
  return parsed;
}

export const usePingStore = create<PingState>()(
  persist(
    (set, get) => ({
      persistentState: 'disconnected',
      transientReaction: null,
      messages: [],
      bridgeStatus: { connected: false },
      diagnosticsLog: [],
      notifyBadgeCount: 0,
      isComposerFocused: false,
      lastError: null,
      lastEventTs: null,

      setPersistentState: (persistentState) => set({ persistentState }),

      triggerReaction: (reaction) => {
        if (reaction === 'notify') {
          const current = get().notifyBadgeCount;
          if (current === 0) {
            set({ transientReaction: 'notify' });
            if (reactionTimerId) clearTimeout(reactionTimerId);
            reactionTimerId = window.setTimeout(() => {
              set({ transientReaction: null });
            }, 500);
          }
          set({ notifyBadgeCount: current + 1 });
          if (notifyCoalesceTimerId) clearTimeout(notifyCoalesceTimerId);
          notifyCoalesceTimerId = window.setTimeout(() => {
            set({ notifyBadgeCount: 0 });
            notifyCoalesceTimerId = null;
          }, 8000);
        } else if (reaction === 'success') {
          set({ transientReaction: 'success' });
          if (reactionTimerId) clearTimeout(reactionTimerId);
          reactionTimerId = window.setTimeout(() => {
            set({ transientReaction: null });
          }, 1000);
        }
      },

      addMessage: (msg) =>
        set((s) => ({ messages: [...s.messages.slice(-49), msg] })),

      updateMessageReveal: (id, revealedText) =>
        set((s) => ({
          messages: s.messages.map((m) => (m.id === id ? { ...m, revealedText } : m)),
        })),

      finishReveal: (id) =>
        set((s) => ({
          messages: s.messages.map((m) =>
            m.id === id ? { ...m, isRevealing: false, revealedText: m.text } : m,
          ),
        })),

      setBridgeStatus: (status) =>
        set((s) => ({ bridgeStatus: { ...s.bridgeStatus, ...status } })),

      addDiagnosticsEntry: (entry) =>
        set((s) => ({ diagnosticsLog: [...s.diagnosticsLog.slice(-99), entry] })),

      setIsComposerFocused: (isComposerFocused) => set({ isComposerFocused }),
      setLastError: (lastError) => set({ lastError }),
      updateLastEventTs: () => set({ lastEventTs: Date.now() }),
      clearMessages: () => set({ messages: [] }),
    }),
    {
      name: CHAT_KEY,
      partialize: (state) => ({ messages: state.messages }),
      storage: {
        getItem: (name) => parseSaved(readStored(name)),
        setItem: (name, value) => {
          // Strip heavy attachment data before persisting
          const clone = JSON.parse(JSON.stringify(value));
          if (clone?.state?.messages) {
            clone.state.messages = clone.state.messages.map((m: ChatMessage) => ({
              ...m,
              attachments: m.attachments?.map(({ dataBase64: _d, blobUrl: _b, ...rest }) => rest),
            }));
          }
          writeStored(name, JSON.stringify(clone));
        },
        removeItem: removeStored,
      },
    },
  ),
);

onPrivacyLock({
  hide: () => usePingStore.setState({ messages: [] }),
  restore: async () => {
    const saved: ChatMessage[] = parseSaved(await openStored(CHAT_KEY))?.state?.messages ?? [];
    // Keep what arrived while Ping was locked.
    usePingStore.setState((s) => {
      const known = new Set(saved.map((m) => m.id));
      return { messages: [...saved, ...s.messages.filter((m) => !known.has(m.id))].slice(-50) };
    });
  },
});

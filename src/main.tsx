import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { StartupSplash } from "./components/StartupSplash.tsx";
import App from "./App.tsx";
import { resumeAudio } from "./lib/audio.ts";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./index.css";

const root = document.getElementById("root")!;

createRoot(root).render(
  <>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <StartupSplash root={root} />
  </>
);

// Browsers hold the AudioContext suspended until the page sees a gesture, so the
// ambient reel is visual-only until the first interaction. Unlock it once, then
// stop listening.
const unlockAudio = () => {
  resumeAudio();
  ['pointerdown', 'keydown', 'touchstart'].forEach((evt) =>
    window.removeEventListener(evt, unlockAudio)
  );
};
['pointerdown', 'keydown', 'touchstart'].forEach((evt) =>
  window.addEventListener(evt, unlockAudio, { once: false })
);

// Register service worker for PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

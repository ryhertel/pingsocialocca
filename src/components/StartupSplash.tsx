import { useEffect } from "react";

const ASSET_WAIT_LIMIT_MS = 700;

export function StartupSplash({ root }: { root: HTMLElement }) {
  useEffect(() => {
    const splash = document.getElementById("splash");
    if (!splash) {
      root.inert = false;
      return;
    }

    let canceled = false;
    let deadline: number | undefined;

    // Sample the first viewport after the route commits and restores its scroll position.
    const frame = requestAnimationFrame(async () => {
      const images = Array.from(root.querySelectorAll("img")).filter((image) => {
        const url = image.currentSrc || image.src;
        if (image.loading === "lazy" || !url.startsWith(window.location.origin + "/")) return false;
        const { top, bottom, width } = image.getBoundingClientRect();
        return width > 0 && bottom > 0 && top < window.innerHeight;
      });

      await Promise.race([
        Promise.allSettled([document.fonts.ready, ...images.map((image) => image.decode())]),
        new Promise<void>((resolve) => {
          deadline = window.setTimeout(resolve, ASSET_WAIT_LIMIT_MS);
        }),
      ]);
      clearTimeout(deadline);
      if (canceled) return;

      root.inert = false;
      splash.setAttribute("aria-hidden", "true");
      splash.classList.add("ping-splash-exit");

      // The element has no exit animation when reduced motion is preferred.
      const animations = splash.getAnimations?.() ?? [];
      await Promise.allSettled(animations.map((animation) => animation.finished));
      splash.remove();
    });

    return () => {
      canceled = true;
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
    };
  }, [root]);

  return null;
}

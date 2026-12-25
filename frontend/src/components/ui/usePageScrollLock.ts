import { useLayoutEffect } from "react";

let locks = 0;
let restoreScrollStyles: (() => void) | undefined;

export function usePageScrollLock(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;

    if (locks === 0) {
      const root = document.documentElement;
      const body = document.body;
      const rootOverflow = root.style.overflow;
      const bodyOverflow = body.style.overflow;
      root.style.overflow = "hidden";
      body.style.overflow = "hidden";
      restoreScrollStyles = () => {
        root.style.overflow = rootOverflow;
        body.style.overflow = bodyOverflow;
      };
    }

    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) {
        restoreScrollStyles?.();
        restoreScrollStyles = undefined;
      }
    };
  }, [active]);
}

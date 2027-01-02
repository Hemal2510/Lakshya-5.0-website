import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import gsap from "gsap";
import SaloonScene from "./SaloonScene";
import { prefersReducedMotion } from "./preferences";

export default function SaloonDoorTransition({ disabled }: { disabled: boolean; muted?: boolean }) {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const overlay = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (disabled || prefersReducedMotion() || !overlay.current || !world.current) return;

    const context = gsap.context(() => {
      const timeline = gsap.timeline();
      timeline.set(".lk-saloon-leaf", { rotationY: 0 })
        .set(world.current, { scale: 1 })
        .to(overlay.current, { autoAlpha: 1, duration: 0.18 })
        .addLabel("swing")
        .to(".lk-saloon-leaf--left", { rotationY: 94, duration: 0.86, ease: "power2.inOut" }, "swing")
        .to(".lk-saloon-leaf--right", { rotationY: -94, duration: 0.86, ease: "power2.inOut" }, "swing")
        .to(world.current, { scale: 2.15, duration: 0.83, ease: "power2.inOut" }, "swing+=0.29")
        .to(overlay.current, { autoAlpha: 0, duration: 0.47, ease: "power2.inOut" }, "swing+=0.65");
    }, overlay);

    return () => {
      context.revert();
    };
  }, [pathname, disabled]);

  return (
    <div ref={overlay} className="lk-saloon-overlay" aria-hidden="true">
      <SaloonScene ref={world} />
    </div>
  );
}

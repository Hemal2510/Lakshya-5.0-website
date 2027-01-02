import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import SaloonScene from "./SaloonScene";
import { prefersReducedMotion } from "./preferences";

type Phase = "entrance" | "starting" | "playing" | "handover";

type Props = {
  muted: boolean;
  toggleMute: () => void;
  onComplete: () => void;
};

export default function IntroVideoOverlay({ muted, toggleMute, onComplete }: Props) {
  const [phase, setPhase] = useState<Phase>("entrance");
  const currentPhase = useRef<Phase>("entrance");
  const videoRef = useRef<HTMLVideoElement>(null);
  const timeout = useRef<number>(0);
  const firstFrame = useRef<number | undefined>(undefined);
  const entranceRef = useRef<HTMLDivElement>(null);
  const muteButton = useRef<HTMLButtonElement>(null);

  function changePhase(nextPhase: Phase) {
    currentPhase.current = nextPhase;
    setPhase(nextPhase);
  }

  function handover() {
    if (currentPhase.current === "handover" || currentPhase.current === "entrance") return;
    window.clearTimeout(timeout.current);
    if (videoRef.current && !videoRef.current.ended) videoRef.current.pause();
    changePhase("handover");
    timeout.current = window.setTimeout(onComplete, prefersReducedMotion() ? 0 : 760);
  }

  function skipIntro() {
    currentPhase.current = "handover";
    window.clearTimeout(timeout.current);
    videoRef.current?.pause();
    onComplete();
  }

  function handleEnter() {
    const video = videoRef.current;
    if (!video || currentPhase.current !== "entrance") return;
    changePhase("starting");
    if (prefersReducedMotion() || video.error) {
      handover();
      return;
    }

    // Pick the framing at entry and keep the same stream through device rotations.
    video.src = window.matchMedia("(max-aspect-ratio: 3/4)").matches
      ? "/videos/intro-portrait.mp4"
      : "/videos/intro.mp4";
    video.muted = muted;
    // Keep play() in this click handler for Safari and other autoplay policies.
    timeout.current = window.setTimeout(handover, 10000);
    void video.play().catch(handover);
  }

  function handlePlaying() {
    if (currentPhase.current !== "starting" && currentPhase.current !== "playing") return;
    const video = videoRef.current;
    if (!video) return;
    if (currentPhase.current === "playing") {
      window.clearTimeout(timeout.current);
      return;
    }
    function revealVideo() {
      firstFrame.current = undefined;
      if (currentPhase.current !== "starting") return;
      window.clearTimeout(timeout.current);
      video?.setAttribute("data-presented", "");
      changePhase("playing");
      if (document.activeElement === entranceRef.current) muteButton.current?.focus();
    }
    // Reveal a decoded frame instead of the video's empty paint during startup.
    if (typeof video.requestVideoFrameCallback === "function") {
      firstFrame.current ??= video.requestVideoFrameCallback(revealVideo);
    } else {
      revealVideo();
    }
  }

  function handleWaiting() {
    if (currentPhase.current !== "playing") return;
    window.clearTimeout(timeout.current);
    timeout.current = window.setTimeout(handover, 10000);
  }

  useEffect(() => {
    entranceRef.current?.focus({ preventScroll: true });
    const video = videoRef.current;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timeout.current);
      if (firstFrame.current !== undefined) video?.cancelVideoFrameCallback?.(firstFrame.current);
      document.documentElement.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div className={`lk-intro lk-intro--${phase}`} role="dialog" aria-modal="true" aria-label="Lakshya 5.0 entrance">
      <video
        ref={videoRef}
        className="lk-intro-video"
        muted={muted}
        playsInline
        preload="none"
        onPlaying={handlePlaying}
        onWaiting={handleWaiting}
        onEnded={handover}
        onError={handover}
        aria-hidden="true"
      />
      <div
        ref={entranceRef}
        className="lk-intro-scene"
        role="button"
        tabIndex={phase === "entrance" ? 0 : -1}
        aria-label="Tap the doors to enter Lakshya 5.0"
        aria-disabled={phase !== "entrance"}
        aria-busy={phase === "starting"}
        onClick={handleEnter}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleEnter();
          }
        }}
      >
        <SaloonScene />
      </div>
      <div className="lk-intro-copy" aria-hidden="true">
        <p className="lk-intro-hint">Tap the doors to enter</p>
      </div>
      <button className="lk-intro-skip" type="button" onClick={skipIntro} disabled={phase === "handover"}>
        Skip intro
      </button>
      <button ref={muteButton} className="lk-intro-mute" type="button" onClick={toggleMute} aria-label="Mute site audio"
        aria-pressed={muted} disabled={phase === "handover"}>
        {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
      </button>
    </div>
  );
}

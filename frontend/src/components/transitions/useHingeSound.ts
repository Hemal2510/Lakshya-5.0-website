import { useCallback, useEffect, useRef } from "react";
import hingeUrl from "@/assets/saloon-hinge.mp3?inline";

export default function useHingeSound(enabled: boolean) {
  const context = useRef<AudioContext | null>(null);
  const clip = useRef<AudioBuffer | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    if (!enabled || !window.AudioContext) return;
    const request = new AbortController();
    void fetch(hingeUrl, { signal: request.signal })
      .then(response => response.ok ? response.arrayBuffer() : null)
      .then(bytes => {
        if (!bytes || request.signal.aborted) return null;
        return new OfflineAudioContext(1, 1, 24000).decodeAudioData(bytes);
      })
      .then(buffer => { if (!request.signal.aborted) clip.current = buffer; })
      .catch(() => {});

    function unlock(event: MouseEvent) {
      if (!event.isTrusted) return;
      try {
        context.current ??= new AudioContext();
      } catch {
        return;
      }
      void context.current.resume().catch(() => {});
      window.removeEventListener("click", unlock, true);
    }

    // Resume on the trusted gesture so the later animation cue can play on WebKit.
    window.addEventListener("click", unlock, true);
    return () => {
      window.removeEventListener("click", unlock, true);
      request.abort();
      if (context.current) void context.current.close().catch(() => {});
      context.current = null;
      clip.current = null;
      source.current = null;
    };
  }, [enabled]);

  const play = useCallback(() => {
    const player = context.current;
    if (!player || player.state !== "running" || !clip.current || source.current) return;
    const next = player.createBufferSource();
    next.buffer = clip.current;
    next.connect(player.destination);
    next.onended = () => {
      next.disconnect();
      if (source.current === next) source.current = null;
    };
    source.current = next;
    next.start();
  }, []);

  const stop = useCallback(() => {
    const active = source.current;
    if (!active) return;
    source.current = null;
    active.stop();
    active.disconnect();
  }, []);

  return { play, stop };
}

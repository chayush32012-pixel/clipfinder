"use client";
import { useCallback, useEffect, useRef, useState } from "react";

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, options: object) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const PLAYING = 1;
let apiPromise: Promise<YTNamespace> | null = null;

function loadApi(): Promise<YTNamespace> {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error("YouTube player failed to load"));
    };
    document.head.append(script);
  });
  return apiPromise;
}

/** One YouTube player for the whole page. Pauses when playback runs past `stopAt`. */
export function usePlayer(videoId: string, initialStart: number, stopAt: number) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const pending = useRef<number | null>(null);
  const stop = useRef(stopAt);
  stop.current = stopAt;
  const [time, setTime] = useState(initialStart);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<"blocked" | "failed" | null>(null);
  const start = useRef(initialStart);

  useEffect(() => {
    let gone = false;
    let created: YTPlayer | null = null;
    // YouTube swaps this element for its iframe, so React must not own it.
    const mount = document.createElement("div");
    host.current!.append(mount);
    loadApi().then(
      (YT) => {
        if (gone) return;
        created = new YT.Player(mount, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { start: Math.floor(start.current), playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => {
              if (gone) return;
              player.current = created;
              if (pending.current !== null) {
                created!.seekTo(pending.current, true);
                created!.playVideo();
                pending.current = null;
              }
            },
            onStateChange: (e: { data: number }) => {
              setPlaying(e.data === PLAYING);
              if (e.data === PLAYING) setError(null);
            },
            onError: (e: { data: number }) => setError(e.data === 101 || e.data === 150 ? "blocked" : "failed"),
          },
        });
      },
      () => !gone && setError("failed"),
    );

    let last = start.current;
    const timer = setInterval(() => {
      const p = player.current;
      if (!p || p.getPlayerState() !== PLAYING) return;
      const now = p.getCurrentTime();
      // Only a natural run past the end stops playback; seeking beyond it does not.
      if (last < stop.current && now >= stop.current && now - last < 1.5) p.pauseVideo();
      last = now;
      setTime(now);
    }, 200);

    return () => {
      gone = true;
      clearInterval(timer);
      player.current = null;
      created?.destroy();
      host.current?.replaceChildren();
    };
  }, [videoId]);

  const playFrom = useCallback((seconds: number) => {
    setTime(seconds);
    if (player.current) {
      player.current.seekTo(seconds, true);
      player.current.playVideo();
    } else pending.current = seconds;
  }, []);

  return { host, time, playing, error, playFrom };
}

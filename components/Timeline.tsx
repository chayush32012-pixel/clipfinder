"use client";
import { useMemo } from "react";
import { formatTime } from "@/lib/time";
import type { Clip } from "@/lib/types";

const W = 1000;
const H = 56;

/** Each moment is a smooth bump; where bumps overlap the taller one wins. */
function skyline(clips: Clip[], duration: number): string {
  const width = 7;
  const points: string[] = [];
  for (let x = 0; x <= W; x += 2) {
    let y = 0;
    for (const c of clips) {
      const d = (x - (c.at / duration) * W) / width;
      y = Math.max(y, (0.25 + 0.75 * c.strength) * Math.exp((-d * d) / 2));
    }
    points.push(`${x} ${(H - 3 - y * (H - 6)).toFixed(1)}`);
  }
  return `M0 ${H}L${points.join("L")}L${W} ${H}Z`;
}

/** Label positions in percent, pushed apart so neighbouring numbers stay readable and clickable. */
function spread(clips: Clip[], duration: number): Map<string, number> {
  const gap = 2.8;
  const sorted = [...clips].sort((a, b) => a.at - b.at);
  const x = sorted.map((c) => (c.at / duration) * 100);
  for (let i = 0; i < x.length; i++) x[i] = Math.max(x[i], i ? x[i - 1] + gap : gap / 2);
  for (let i = x.length - 1; i >= 0; i--) x[i] = Math.min(x[i], i < x.length - 1 ? x[i + 1] - gap : 100 - gap / 2);
  return new Map(sorted.map((c, i) => [c.id, x[i]]));
}

export function Timeline({ clips, duration, time, selectedId, onSelect, onSeek }: {
  clips: Clip[];
  duration: number;
  time: number;
  selectedId: string;
  onSelect: (clip: Clip) => void;
  onSeek: (seconds: number) => void;
}) {
  const path = useMemo(() => skyline(clips, duration), [clips, duration]);
  const labels = useMemo(() => spread(clips, duration), [clips, duration]);
  const left = (t: number) => `${(Math.min(t, duration) / duration) * 100}%`;

  return (
    <section className="timeline" aria-label="Stream timeline">
      <div
        className="track"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onSeek(Math.min(duration - 1, Math.max(0, ((e.clientX - box.left) / box.width) * duration)));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
        {clips.map((c) => (
          <button
            key={c.id}
            className={`peak ${c.kind}`}
            style={{ left: `${labels.get(c.id)}%` }}
            aria-label={`Play clip ${c.rank}: ${c.title}, ${formatTime(c.at)}`}
            aria-pressed={c.id === selectedId}
            title={`${c.title} (${formatTime(c.at)})`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(c);
            }}
          >
            <span>{c.rank}</span>
          </button>
        ))}
        <div className="playhead" style={{ left: left(time) }} />
      </div>
      <div className="ends"><span>0:00</span><span>{formatTime(duration)}</span></div>
    </section>
  );
}

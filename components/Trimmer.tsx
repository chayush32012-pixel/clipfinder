"use client";
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { formatTime } from "@/lib/time";
import type { Clip } from "@/lib/types";

const MARGIN = 60;
const MIN_LENGTH = 3;

/**
 * A close-up of the stream around the selected clip. On a six-hour timeline a
 * 55-second clip is a pixel or two wide, so the handles need their own scale.
 */
export function Trimmer({ clip, start, end, duration, time, onChange, onCommit }: {
  clip: Clip;
  start: number;
  end: number;
  duration: number;
  time: number;
  onChange: (start: number, end: number) => void;
  onCommit: (edge: "start" | "end") => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const from = Math.max(0, clip.start - MARGIN);
  const to = Math.min(duration, clip.end + MARGIN);
  const pct = (t: number) => ((t - from) / (to - from)) * 100;

  const move = (edge: "start" | "end", t: number) => {
    const v = Math.round(t);
    if (edge === "start") onChange(Math.max(from, Math.min(v, end - MIN_LENGTH)), end);
    else onChange(start, Math.min(to, Math.max(v, start + MIN_LENGTH)));
  };

  const handle = (edge: "start" | "end") => {
    const value = edge === "start" ? start : end;
    // Near the edge of the strip there is no room outside, so the time moves inside the clip.
    const inside = edge === "start" ? pct(value) < 12 : pct(value) > 88;
    return (
      <div
        className={`handle ${edge}${inside ? " inside" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label={edge === "start" ? "Clip start" : "Clip end"}
        aria-valuemin={Math.round(edge === "start" ? from : start + MIN_LENGTH)}
        aria-valuemax={Math.round(edge === "start" ? end - MIN_LENGTH : to)}
        aria-valuenow={Math.round(value)}
        aria-valuetext={formatTime(value)}
        style={{ left: `${pct(value)}%` }}
        onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e: PointerEvent<HTMLDivElement>) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const box = track.current!.getBoundingClientRect();
          move(edge, from + ((e.clientX - box.left) / box.width) * (to - from));
        }}
        onPointerUp={() => onCommit(edge)}
        onKeyDown={(e: KeyboardEvent) => {
          const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key];
          if (!step) return;
          e.preventDefault();
          move(edge, value + (e.shiftKey ? step * 5 : step));
        }}
      >
        <span className="stamp">{formatTime(value)}</span>
      </div>
    );
  };

  return (
    <div className="trimmer" ref={track} role="group" aria-label="Trim clip">
      <div className="range" style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }} />
      <div className="moment-mark" style={{ left: `${pct(clip.at)}%` }} title={`Moment at ${formatTime(clip.at)}`} />
      {time >= from && time <= to && <div className="playhead" style={{ left: `${pct(time)}%` }} />}
      {handle("start")}
      {handle("end")}
    </div>
  );
}

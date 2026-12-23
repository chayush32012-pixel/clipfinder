"use client";
import { useEffect, useRef, useState } from "react";
import { youtubeLink } from "@/lib/links";
import { formatTime } from "@/lib/time";
import type { Clip, FindResult } from "@/lib/types";
import { Timeline } from "./Timeline";
import { Trimmer } from "./Trimmer";
import { usePlayer } from "./usePlayer";

const count = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

export function Results({ result }: { result: FindResult }) {
  const { video, clips } = result;
  const [selectedId, setSelectedId] = useState(clips[0].id);
  const [trims, setTrims] = useState<Record<string, { start: number; end: number }>>({});
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const list = useRef<HTMLOListElement>(null);

  const clip = clips.find((c) => c.id === selectedId)!;
  const boundsOf = (c: Clip) => trims[c.id] ?? { start: c.start, end: c.end };
  const { start, end } = boundsOf(clip);
  const trimmed = start !== clip.start || end !== clip.end;
  const { host, time, playing, error, playFrom } = usePlayer(video.id, clips[0].start, end);
  const link = youtubeLink(video.id, start);

  const select = (c: Clip) => {
    setSelectedId(c.id);
    playFrom(boundsOf(c).start);
  };

  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);
  useEffect(() => setCopied(null), [link]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const chapters = clips.filter((c) => c.kind === "chapter").length;
  const notes = [
    chapters === clips.length
      ? "Too few viewers left timestamps on this stream, so these are its chapters."
      : chapters > 0 && "Few viewers left timestamps on this stream, so chapters fill out the list.",
    !result.aiTitles && "Titles are quoted from comments because AI titles are unavailable right now.",
  ].filter(Boolean);
  const blocked = error === "blocked" || !video.embeddable;

  return (
    <main className="results">
      <div className="stage">
        <div className="video-meta">
          {video.thumbnail && <img src={video.thumbnail} alt="" width={96} height={54} />}
          <div>
            <h1 title={video.title}>{video.title}</h1>
            <p>{video.channel} · {formatTime(video.duration)}</p>
          </div>
        </div>

        <div className="player">
          <div ref={host} className="player-host" />
          {(blocked || error) && (
            <div className="player-error" role="alert">
              <p>
                {blocked
                  ? "The channel doesn’t allow this video to play on other sites."
                  : "The YouTube player couldn’t load this video."}
              </p>
              <a href={link} target="_blank" rel="noreferrer">Watch this clip on YouTube</a>
            </div>
          )}
        </div>

        <Timeline clips={clips} duration={video.duration} time={time} selectedId={selectedId} onSelect={select} onSeek={playFrom} />

        <section className="editor" aria-label="Selected clip">
          <Trimmer
            clip={clip}
            start={start}
            end={end}
            duration={video.duration}
            time={time}
            onChange={(s, e) => setTrims((t) => ({ ...t, [clip.id]: { start: s, end: e } }))}
            onCommit={(edge) => edge === "start" && playFrom(start)}
          />
          <div className="actions">
            <p>
              Clip {clip.rank}, {Math.round(end - start)}s
              {trimmed && (
                <button className="quiet" onClick={() => setTrims(({ [clip.id]: _, ...rest }) => rest)}>Reset</button>
              )}
            </p>
            <button
              className="primary"
              onClick={() => navigator.clipboard.writeText(link).then(() => setCopied("yes"), () => setCopied("failed"))}
            >
              Copy link with timestamp
            </button>
            <a className="secondary" href={link} target="_blank" rel="noreferrer">Open on YouTube</a>
          </div>
          <p className="copy-status" role="status">
            {copied === "yes" && `Copied ${link}`}
            {copied === "failed" && `Couldn’t copy. The link is ${link}`}
          </p>
        </section>
      </div>

      <aside aria-label="Ranked clips">
        <div className="list-head">
          <h2>{chapters === clips.length ? "Chapters" : "Top clips"}</h2>
          {result.commentsRead > 0 && <p>{count(result.commentsRead, "comment")} read</p>}
        </div>
        {notes.map((note) => <p key={String(note)} className="note">{note}</p>)}
        <ol ref={list} className="clips">
          {clips.map((c) => {
            const b = boundsOf(c);
            const isSelected = c.id === selectedId;
            return (
              <li key={c.id}>
                <button className="card" aria-current={isSelected} onClick={() => select(c)}>
                  <span className="thumb">
                    {video.thumbnail && <img src={video.thumbnail} alt="" loading="lazy" />}
                    <span className="rank">{c.rank}</span>
                    <span className="at">{formatTime(c.at)}</span>
                  </span>
                  <span className="card-body">
                    <span className={`kind ${c.kind}`}>{c.kind === "moment" ? "Famous moment" : "Chapter"}</span>
                    <span className="card-title">{c.title}</span>
                    <span className="card-reason">{c.reason}</span>
                    <span className="card-facts">
                      {isSelected && playing ? "Playing" : `${formatTime(b.start)}–${formatTime(b.end)}`}
                      {c.kind === "moment" && ` · ${count(c.mentions, "mention")} · ${count(c.likes, "like")}`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </aside>
    </main>
  );
}

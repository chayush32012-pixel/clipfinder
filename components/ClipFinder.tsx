"use client";
import { useEffect, useRef, useState } from "react";
import { isVideoId } from "@/lib/links";
import type { FindEvent, FindResult, Step } from "@/lib/types";
import { LinkForm } from "./LinkForm";
import { Results } from "./Results";

type View =
  | { name: "home" }
  | { name: "working"; step: Step }
  | { name: "error"; id: string; code: string; message: string }
  | { name: "results"; result: FindResult };

const STEPS: { step: Step; label: string }[] = [
  { step: "reading", label: "Reading video" },
  { step: "finding", label: "Finding moments" },
  { step: "ranking", label: "Ranking clips" },
];

const HEADINGS: Record<string, string> = {
  notEnoughData: "Not enough data",
  notFound: "Video not found",
  live: "Not ready yet",
  quota: "Daily limit reached",
  setup: "Setup needed",
};
const RETRYABLE = new Set(["network", "youtube", "unknown"]);

async function find(id: string, signal: AbortSignal, onEvent: (e: FindEvent) => void) {
  const res = await fetch(`/api/find?v=${id}`, { signal });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line) as FindEvent;
      finished ||= event.type !== "step";
      onEvent(event);
    }
    if (done) break;
  }
  if (!finished) throw new Error("The response ended early");
}

export function ClipFinder() {
  const [view, setView] = useState<View>({ name: "home" });
  const request = useRef<AbortController | null>(null);

  async function run(id: string) {
    request.current?.abort();
    const current = (request.current = new AbortController());
    setView({ name: "working", step: "reading" });
    try {
      await find(id, current.signal, (event) => {
        if (current.signal.aborted) return;
        if (event.type === "step") setView({ name: "working", step: event.step });
        else if (event.type === "result") setView({ name: "results", result: event.result });
        else setView({ name: "error", id, code: event.code, message: event.message });
      });
    } catch {
      if (current.signal.aborted) return;
      setView({ name: "error", id, code: "network", message: "Lost the connection to ClipFinder. Check your network and try again." });
    }
  }

  // The stream lives in the URL, so results can be shared, reloaded and reached with Back.
  function open(id: string | null) {
    history.pushState(null, "", id ? `/?v=${id}` : "/");
    load();
  }
  function load() {
    const id = new URLSearchParams(location.search).get("v");
    if (id && isVideoId(id)) void run(id);
    else {
      request.current?.abort();
      setView({ name: "home" });
    }
  }
  useEffect(() => {
    load();
    window.addEventListener("popstate", load);
    return () => {
      window.removeEventListener("popstate", load);
      request.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.title = view.name === "results" ? `${view.result.video.title} | ClipFinder` : "ClipFinder";
  }, [view]);

  const wordmark = (
    <a
      className="wordmark"
      href="/"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        open(null);
      }}
    >
      ClipFinder
    </a>
  );

  if (view.name === "results") {
    return (
      <div className="results-page">
        <header className="topbar">
          {wordmark}
          <LinkForm compact onSubmit={open} />
        </header>
        <Results key={view.result.video.id} result={view.result} />
      </div>
    );
  }

  const active = view.name === "working" ? STEPS.findIndex((s) => s.step === view.step) : -1;
  return (
    <div className="home">
      <header>{wordmark}</header>
      <main>
        {view.name === "home" && (
          <>
            <h1>Skip to the parts people talk about</h1>
            <p className="lede">ClipFinder reads the timestamps viewers leave in a stream’s comments and turns them into clips.</p>
            <LinkForm onSubmit={open} />
          </>
        )}
        {view.name === "working" && (
          <div className="progress">
            <ol>
              {STEPS.map(({ step, label }, i) => (
                <li key={step} className={i < active ? "done" : i === active ? "active" : ""} aria-current={i === active ? "step" : undefined}>
                  <span className="bar" />
                  {label}
                </li>
              ))}
            </ol>
            <p className="sr-only" role="status">{STEPS[active].label}</p>
            <button className="quiet" onClick={() => open(null)}>Cancel</button>
          </div>
        )}
        {view.name === "error" && (
          <div className="failure">
            <div role="alert">
              <h1>{HEADINGS[view.code] ?? "That didn’t work"}</h1>
              <p className="lede">{view.message}</p>
            </div>
            {RETRYABLE.has(view.code) && <button className="secondary" onClick={() => run(view.id)}>Try again</button>}
            <LinkForm onSubmit={open} />
          </div>
        )}
      </main>
      <svg className="skyline" viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 160V150C90 150 100 118 130 118S170 150 250 148 330 60 356 60 390 146 470 148 545 100 570 100 600 148 690 146 780 8 812 8 860 142 930 146 985 84 1010 84 1040 150 1110 148 1150 128 1200 130V160Z" />
      </svg>
    </div>
  );
}

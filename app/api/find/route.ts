import { describeClips } from "@/lib/describe";
import { isVideoId } from "@/lib/links";
import { buildClips } from "@/lib/moments";
import type { FindEvent, FindResult } from "@/lib/types";
import { fetchComments, fetchVideo, FindError } from "@/lib/youtube";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Repeat searches for a stream cost no YouTube quota for an hour. Per process only.
const CACHE_MS = 60 * 60 * 1000;
const CACHE_SIZE = 200;
const cache = new Map<string, { at: number; result: FindResult }>();

async function find(id: string, send: (e: FindEvent) => void, signal: AbortSignal): Promise<FindResult> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;

  send({ type: "step", step: "reading" });
  const { video, description } = await fetchVideo(id, signal);

  send({ type: "step", step: "finding" });
  const comments = await fetchComments(id, signal);
  const drafts = buildClips(comments, description, video.duration);
  if (!drafts.length) {
    throw new FindError(
      "notEnoughData",
      "Viewers haven't pointed to enough timestamps in the comments, and the description has no chapters to use instead.",
    );
  }

  send({ type: "step", step: "ranking" });
  const aiTitles = await describeClips(drafts, signal);
  const clips = drafts.map(({ comments: _, ...clip }) => clip);
  const result = { video, clips, commentsRead: comments.length, aiTitles };
  // A result without AI titles is not kept, so the next search can try again.
  if (aiTitles) {
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    cache.set(id, { at: Date.now(), result });
  }
  return result;
}

/** Streams one JSON event per line, so the page shows the step actually running. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("v") ?? "";
  if (!isVideoId(id)) {
    return Response.json({ type: "error", code: "badLink", message: "That isn't a YouTube video ID." }, { status: 400 });
  }
  const encoder = new TextEncoder();
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);

  const body = new ReadableStream({
    async start(controller) {
      const send = (event: FindEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        send({ type: "result", result: await find(id, send, signal) });
      } catch (error) {
        if (error instanceof FindError) send({ type: "error", code: error.code, message: error.message });
        else {
          if (!signal.aborted) console.error(error);
          send({ type: "error", code: "unknown", message: "Something went wrong on our side. Try again." });
        }
      }
      if (!signal.aborted) controller.close();
    },
    cancel: () => stop.abort(),
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

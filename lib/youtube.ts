import "server-only";
import type { Comment } from "./moments";
import { parseIsoDuration } from "./time";
import type { Video } from "./types";

const MAX_COMMENTS = 1000;

export class FindError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

interface ApiErrorBody {
  error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] };
}

async function api<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) {
    throw new FindError("setup", "The YouTube API key is missing. Set YOUTUBE_API_KEY on the server, then restart or redeploy.");
  }
  const base = process.env.YOUTUBE_API_BASE ?? "https://youtube.googleapis.com/youtube/v3";
  let res: Response;
  try {
    res = await fetch(`${base}/${path}?${new URLSearchParams(params)}`, {
      headers: { "X-goog-api-key": key },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      cache: "no-store",
    });
  } catch {
    throw new FindError("network", "Couldn't reach YouTube. Check the connection and try again.");
  }
  if (res.ok) return res.json() as Promise<T>;

  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  const reasons = [...(body.error?.errors ?? []), ...(body.error?.details ?? [])].map((e) => e.reason);
  if (reasons.includes("commentsDisabled")) throw new FindError("commentsDisabled", "Comments are turned off.");
  if (reasons.some((r) => r === "quotaExceeded" || r === "dailyLimitExceeded" || r === "rateLimitExceeded")) {
    throw new FindError("quota", "ClipFinder has used up its YouTube requests for now. The daily limit resets at midnight Pacific time.");
  }
  console.error("YouTube API error", res.status, body.error?.message);
  if (reasons.some((r) => r === "keyInvalid" || r === "API_KEY_INVALID" || r === "accessNotConfigured" || r === "SERVICE_DISABLED")) {
    throw new FindError("setup", "YouTube rejected the API key. Check that it is correct and that YouTube Data API v3 is enabled for it.");
  }
  throw new FindError("youtube", "YouTube returned an error. Try again in a moment.");
}

interface VideoList {
  items?: {
    snippet: {
      title: string;
      description: string;
      channelTitle: string;
      liveBroadcastContent?: string;
      thumbnails: Record<string, { url: string; width?: number }>;
    };
    contentDetails: { duration?: string };
    status?: { embeddable?: boolean };
  }[];
}

export async function fetchVideo(id: string, signal: AbortSignal): Promise<{ video: Video; description: string }> {
  const data = await api<VideoList>("videos", { part: "snippet,contentDetails,status", id }, signal);
  const item = data.items?.[0];
  if (!item) throw new FindError("notFound", "YouTube has no public video at that link. It may be private or deleted.");
  const { snippet } = item;
  if (snippet.liveBroadcastContent === "live") {
    throw new FindError("live", "This stream is still live. Come back once it has ended and viewers have commented.");
  }
  if (snippet.liveBroadcastContent === "upcoming") {
    throw new FindError("live", "This stream hasn't started yet. Come back once it has ended.");
  }
  const duration = parseIsoDuration(item.contentDetails.duration ?? "");
  if (!duration) {
    throw new FindError("live", "YouTube is still processing this stream, so it has no length yet. Try again later.");
  }
  const t = snippet.thumbnails;
  return {
    description: snippet.description,
    video: {
      id,
      title: snippet.title,
      channel: snippet.channelTitle,
      thumbnail: (t.medium ?? t.high ?? t.default)?.url ?? "",
      duration,
      embeddable: item.status?.embeddable !== false,
    },
  };
}

interface ThreadList {
  nextPageToken?: string;
  items?: {
    id: string;
    snippet: {
      totalReplyCount: number;
      topLevelComment: {
        snippet: { textDisplay: string; textOriginal?: string; likeCount: number; authorChannelId?: { value: string } };
      };
    };
  }[];
}

/** Up to 1,000 top comments. Returns none when the channel has turned comments off. */
export async function fetchComments(videoId: string, signal: AbortSignal): Promise<Comment[]> {
  const comments: Comment[] = [];
  let pageToken: string | undefined;
  do {
    let page: ThreadList;
    try {
      page = await api<ThreadList>(
        "commentThreads",
        { part: "snippet", videoId, order: "relevance", maxResults: "100", textFormat: "plainText", ...(pageToken && { pageToken }) },
        signal,
      );
    } catch (error) {
      if (error instanceof FindError && error.code === "commentsDisabled") return [];
      throw error;
    }
    for (const thread of page.items ?? []) {
      const c = thread.snippet.topLevelComment.snippet;
      comments.push({
        author: c.authorChannelId?.value ?? thread.id,
        text: c.textOriginal ?? c.textDisplay,
        likes: c.likeCount,
        replies: thread.snippet.totalReplyCount,
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken && comments.length < MAX_COMMENTS);
  return comments.slice(0, MAX_COMMENTS);
}

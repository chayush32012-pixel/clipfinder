import type { Clip } from "./types";
import { extractTimestamps, findStamps, stripStamps } from "./time";

export interface Comment {
  author: string;
  text: string;
  likes: number;
  replies: number;
}

export interface Chapter {
  at: number;
  title: string;
}

export interface Moment {
  at: number;
  score: number;
  comments: Comment[];
}

export type DraftClip = Clip & { comments: Comment[] };

const GROUP_SECONDS = 30;
const LEAD_IN = 10;
const LEAD_OUT = 45;
const MAX_CLIPS = 10;
const ENOUGH_MOMENTS = 5;
/** Two chosen moments closer than this would produce mostly the same clip. */
const MIN_GAP = 45;

interface Mention {
  at: number;
  weight: number;
  comment: Comment;
}

/**
 * Likes and replies count on a log scale, so one viral comment helps a moment
 * without outranking many people pointing at the same spot. A comment listing
 * many timestamps splits its likes and replies between them.
 */
function toMentions(comments: Comment[], duration: number): Mention[] {
  return comments.flatMap((comment) => {
    const stamps = extractTimestamps(comment.text, duration);
    const weight =
      3 +
      2 * Math.log2(1 + comment.likes / stamps.length) +
      Math.log2(1 + comment.replies / stamps.length);
    return stamps.map((at) => ({ at, weight, comment }));
  });
}

/** The time where half the group's weight has been reached: robust to stray stamps. */
function weightedMedian(mentions: Mention[]): number {
  const half = mentions.reduce((sum, m) => sum + m.weight, 0) / 2;
  let seen = 0;
  for (const m of mentions) if ((seen += m.weight) >= half) return m.at;
  return mentions[0].at;
}

/** Repeatedly takes the strongest 30-second window, so no group spans more than 30s. */
export function groupMoments(comments: Comment[], duration: number): Moment[] {
  let rest = toMentions(comments, duration).sort((a, b) => a.at - b.at);
  const moments: Moment[] = [];

  while (rest.length && moments.length < 200) {
    let best = { from: 0, to: 0, weight: -1 };
    let to = 0;
    let weight = 0;
    for (let from = 0; from < rest.length; from++) {
      while (to < rest.length && rest[to].at - rest[from].at <= GROUP_SECONDS) weight += rest[to++].weight;
      if (weight > best.weight) best = { from, to, weight };
      weight -= rest[from].weight;
    }
    // One vote per person, so repeat posting cannot inflate a moment.
    const byAuthor = new Map<string, Mention>();
    for (const m of rest.slice(best.from, best.to)) {
      const seen = byAuthor.get(m.comment.author);
      if (!seen || m.weight > seen.weight) byAuthor.set(m.comment.author, m);
    }
    const votes = [...byAuthor.values()];
    moments.push({
      at: weightedMedian(votes.slice().sort((a, b) => a.at - b.at)),
      score: votes.reduce((sum, m) => sum + m.weight, 0),
      comments: votes.sort((a, b) => b.weight - a.weight).map((m) => m.comment),
    });
    rest = [...rest.slice(0, best.from), ...rest.slice(best.to)];
  }
  return moments.sort((a, b) => b.score - a.score);
}

/** One unliked comment does not make a moment famous. */
const isFamous = (m: Moment) => m.comments.length >= 2 || m.comments[0].likes >= 5;

/** Reads "0:00 Intro" or "Intro - 0:00" lines. Needs three in rising order, like YouTube. */
export function parseChapters(description: string, duration: number): Chapter[] {
  const chapters: Chapter[] = [];
  for (const line of description.split(/\r?\n/)) {
    const stamps = findStamps(line);
    if (!stamps.length) continue;
    const first = stamps[0];
    const last = stamps[stamps.length - 1];
    const before = line.slice(0, first.index);
    const atStart = !/[\p{L}]/u.test(before);
    const atEnd = !/[\p{L}\p{N}]/u.test(line.slice(last.index + last.length));
    if (!atStart && !atEnd) continue;
    const title = stripStamps(atStart ? line.slice(first.index) : line)
      .replace(/^[^\p{L}\p{N}"'“¿¡]+|[\s\-–—|:([]+$/gu, "")
      .trim();
    const previous = chapters[chapters.length - 1];
    if (!title || first.seconds >= duration || (previous && first.seconds <= previous.at)) continue;
    chapters.push({ at: first.seconds, title: title.slice(0, 100) });
  }
  return chapters.length >= 3 ? chapters : [];
}

const total = (comments: Comment[], key: "likes" | "replies") =>
  comments.reduce((sum, c) => sum + c[key], 0);

function plural(n: number, one: string) {
  return `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
}

/** Title taken word for word from a comment. Used when there is no AI title. */
function quoteTitle(comments: Comment[]): string {
  for (const c of comments) {
    const text = stripStamps(c.text).replace(/^[\s\-–—:,.|]+/, "");
    if (!/\p{L}{2}/u.test(text)) continue;
    const short = text.length > 64 ? `${text.slice(0, 64).replace(/\s+\S*$/, "")}…` : text;
    return `“${short}”`;
  }
  return "Moment viewers point to";
}

export function buildClips(comments: Comment[], description: string, duration: number): DraftClip[] {
  const groups = groupMoments(comments, duration);
  const taken: number[] = [];
  const isFree = (at: number) => taken.every((t) => Math.abs(t - at) >= MIN_GAP);
  const base = (at: number) => ({
    id: String(at),
    at,
    start: Math.max(0, at - LEAD_IN),
    end: Math.min(duration, at + LEAD_OUT),
  });
  const clips: DraftClip[] = [];

  for (const m of groups) {
    if (clips.length === MAX_CLIPS) break;
    if (!isFamous(m) || !isFree(m.at)) continue;
    taken.push(m.at);
    const likes = total(m.comments, "likes");
    clips.push({
      ...base(m.at),
      rank: clips.length + 1,
      kind: "moment",
      title: quoteTitle(m.comments),
      reason: `${plural(m.comments.length, "commenter")} pointed to this moment.`,
      mentions: m.comments.length,
      likes,
      replies: total(m.comments, "replies"),
      strength: m.score / groups[0].score,
      comments: m.comments,
    });
  }

  if (clips.length < ENOUGH_MOMENTS) {
    const chapters = parseChapters(description, duration);
    const activity = chapters.map((c, i) => {
      const end = chapters[i + 1]?.at ?? duration;
      return groups.filter((g) => g.at >= c.at && g.at < end).reduce((sum, g) => sum + g.score, 0);
    });
    // Chapters with some comment activity first, then in stream order.
    const order = chapters.map((_, i) => i).sort((a, b) => activity[b] - activity[a] || a - b);
    for (const i of order) {
      if (clips.length === MAX_CLIPS) break;
      const { at, title } = chapters[i];
      if (!isFree(at)) continue;
      taken.push(at);
      clips.push({
        ...base(at),
        rank: clips.length + 1,
        kind: "chapter",
        title,
        reason: "Listed as a chapter in the stream description.",
        mentions: 0,
        likes: 0,
        replies: 0,
        strength: 0.3,
        comments: [],
      });
    }
  }
  return clips;
}

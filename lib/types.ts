export type ClipKind = "moment" | "chapter";

export interface Clip {
  id: string;
  rank: number;
  kind: ClipKind;
  /** The moment itself, in seconds. The clip starts before it and ends after it. */
  at: number;
  start: number;
  end: number;
  title: string;
  reason: string;
  mentions: number;
  likes: number;
  replies: number;
  /** 0-1, relative to the top moment. Sets the height of the timeline peak. */
  strength: number;
}

export interface Video {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration: number;
  embeddable: boolean;
}

export interface FindResult {
  video: Video;
  clips: Clip[];
  commentsRead: number;
  /** False when titles are quoted from comments because the AI step was unavailable. */
  aiTitles: boolean;
}

export type Step = "reading" | "finding" | "ranking";

export type FindEvent =
  | { type: "step"; step: Step }
  | { type: "result"; result: FindResult }
  | { type: "error"; code: string; message: string };

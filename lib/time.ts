export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** ISO 8601 duration, e.g. PT3H2M1S or P1DT2H. */
export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

// H:MM:SS, or M:SS with up to three minute digits. Skips clock times such as "10:30 pm".
const STAMP =
  "(?<![\\d:.])(?:(\\d{1,2}):([0-5]?\\d):([0-5]\\d)|(\\d{1,3}):([0-5]\\d))(?![\\d:])(?!\\s*[ap]\\.?m\\b)";
const RANGE_END = /^\s*(?:-|–|—|to|until)\s*$/i;

export interface Stamp {
  seconds: number;
  index: number;
  length: number;
}

export function findStamps(text: string): Stamp[] {
  return [...text.matchAll(new RegExp(STAMP, "gi"))].map((m) => ({
    seconds:
      m[1] !== undefined
        ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
        : Number(m[4]) * 60 + Number(m[5]),
    index: m.index,
    length: m[0].length,
  }));
}

/** Distinct moments a comment points at. In "1:20 - 1:55" only the start counts. */
export function extractTimestamps(text: string, duration: number): number[] {
  const stamps = findStamps(text);
  const out = new Set<number>();
  stamps.forEach((s, i) => {
    const prev = stamps[i - 1];
    const isRangeEnd =
      prev &&
      s.seconds > prev.seconds &&
      RANGE_END.test(text.slice(prev.index + prev.length, s.index));
    if (!isRangeEnd && s.seconds < duration) out.add(s.seconds);
  });
  return [...out];
}

export const stripStamps = (text: string) =>
  text.replace(new RegExp(STAMP, "gi"), " ").replace(/\s+/g, " ").trim();

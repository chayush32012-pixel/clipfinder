const ID = /^[\w-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

/** Returns the video ID from a watch, youtu.be, /live or /shorts link, or null. */
export function parseVideoId(input: string): string | null {
  let url: URL;
  try {
    const text = input.trim();
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") id = parts[0];
  else if (HOSTS.has(url.hostname)) {
    if (parts[0] === "watch") id = url.searchParams.get("v");
    else if (parts[0] === "live" || parts[0] === "shorts") id = parts[1];
  }
  return id && ID.test(id) ? id : null;
}

export const isVideoId = (id: string) => ID.test(id);

export const youtubeLink = (id: string, seconds: number) =>
  `https://youtu.be/${id}?t=${Math.floor(seconds)}`;

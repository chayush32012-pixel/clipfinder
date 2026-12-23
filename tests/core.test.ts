import { describe, expect, it } from "vitest";
import { parseVideoId } from "../lib/links";
import { buildClips, groupMoments, parseChapters, type Comment } from "../lib/moments";
import { extractTimestamps, formatTime, parseIsoDuration } from "../lib/time";

let n = 0;
const c = (text: string, likes = 0, replies = 0, author = `a${n++}`): Comment => ({ author, text, likes, replies });
const HOUR = 3600;

describe("links", () => {
  const id = "dQw4w9WgXcQ";
  it.each([
    `https://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/watch?app=desktop&v=${id}&t=30s`,
    `youtube.com/watch?v=${id}`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/live/${id}?feature=share`,
    `  https://youtube.com/shorts/${id}  `,
  ])("accepts %s", (url) => expect(parseVideoId(url)).toBe(id));
  it.each([
    "", "hello", "https://vimeo.com/123", `https://youtube.com.evil.com/watch?v=${id}`,
    "https://youtube.com/watch?v=short", "https://youtube.com/@channel", `javascript:alert("${id}")`,
  ])("rejects %s", (url) => expect(parseVideoId(url)).toBeNull());
});

describe("time", () => {
  it("reads and writes times", () => {
    expect(parseIsoDuration("PT3H2M1S")).toBe(10921);
    expect(parseIsoDuration("P1DT2H")).toBe(93600);
    expect(formatTime(5025)).toBe("1:23:45");
    expect(formatTime(65)).toBe("1:05");
  });
  it.each<[string, number[]]>([
    ["1:23:45 lol", [5025]],
    ["at 75:30 and 12:05", [4530, 725]],
    ["best bit 1:20 - 1:55", [80]],
    ["1:20, 1:55", [80, 115]],
    ["watched at 10:30 pm", []],
    ["16:9 and 12:345 and 1:99", []],
    ["past the end 9:00:00", []],
  ])("extracts from %s", (text, out) => expect(extractTimestamps(text, 5 * HOUR)).toEqual(out));
});

describe("moments", () => {
  it("groups within 30 seconds, never wider", () => {
    const groups = groupMoments([c("10:00"), c("10:20"), c("10:40"), c("11:00")], HOUR);
    expect(groups.map((g) => g.comments.length)).toEqual([2, 2]);
  });
  it("counts one vote per person", () => {
    const g = groupMoments([c("5:00", 0, 0, "x"), c("5:01", 0, 0, "x"), c("5:02", 0, 0, "x")], HOUR);
    expect(g[0].comments).toHaveLength(1);
  });
  it("ranks by mentions, likes and replies", () => {
    const groups = groupMoments([c("1:00"), c("5:00", 50), c("9:00"), c("9:05"), c("9:10"), c("9:09"), c("9:08"), c("9:01")], HOUR);
    expect(groups.map((g) => g.at)[1]).toBe(300);
    expect(groupMoments([c("1:00"), c("5:00", 0, 40)], HOUR)[0].at).toBe(300);
  });
  it("cuts from 10s before to 45s after, inside the video", () => {
    const [a, b] = buildClips([c("0:04", 90), c("9:50", 9)], "", 600);
    expect([a.start, a.end]).toEqual([0, 49]);
    expect([b.start, b.end]).toEqual([580, 600]);
  });
  it("caps at ten and drops near-duplicates", () => {
    const many = Array.from({ length: 30 }, (_, i) => c(`${i * 2}:00 wow`, 10));
    const clips = buildClips(many, "", HOUR);
    expect(clips).toHaveLength(10);
    expect(buildClips([c("5:00", 50), c("5:35", 50)], "", HOUR)).toHaveLength(1);
  });
});

describe("chapters", () => {
  const description = "Links\n0:00 Intro\n(10:00) Boss fight\n3. 20:00 - Raid 2\nEnding | 30:00\nJoin at 9:00 sharp for more";
  it("parses common layouts", () => {
    expect(parseChapters(description, HOUR)).toEqual([
      { at: 0, title: "Intro" }, { at: 600, title: "Boss fight" }, { at: 1200, title: "Raid 2" }, { at: 1800, title: "Ending" },
    ]);
  });
  it("labels them Chapter and lists real moments first", () => {
    const clips = buildClips([c("25:00 huge", 30)], description, HOUR);
    expect(clips.map((x) => x.kind)).toEqual(["moment", "chapter", "chapter", "chapter", "chapter"]);
    expect(clips[1].at).toBe(1200);
  });
  it("returns nothing without comments or chapters", () => {
    expect(buildClips([c("great stream"), c("3:00")], "no chapters", HOUR)).toEqual([]);
  });
});

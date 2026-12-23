# ClipFinder

Paste a YouTube stream link and get the moments viewers point to, as playable clips.

## Run it

Needs Node 20.9 or later.

```sh
npm install
cp .env.example .env.local   # then add your keys
npm run dev                  # http://localhost:3000
```

- `YOUTUBE_API_KEY` (required): in the Google Cloud console, enable **YouTube Data API v3**, then create an API key.
- `ANTHROPIC_API_KEY` (optional): writes the clip titles and reasons. Without it, titles are quoted from comments.

Both keys are read on the server only. `npm test` runs the unit tests.

## Deploy to Vercel

1. In Vercel, choose **Add New > Project** and import this repository. Keep the detected Next.js settings.
2. Under **Environment Variables**, add `YOUTUBE_API_KEY` (and `ANTHROPIC_API_KEY` if you use it).
3. Choose **Deploy**. If you add or change a key later, redeploy for it to take effect.

Never commit a key to this repository.

## How clips are chosen

1. Read the video's details and up to 1,000 top comments (at most 11 of the 10,000 daily YouTube quota units per search).
2. Extract timestamps, ignoring any past the end of the video, and group them in windows of 30 seconds.
3. Score each group: 3 points per person, plus likes and replies on a log scale. A comment listing many timestamps splits its likes and replies between them.
4. Keep the top 10 groups that have two or more people, or one comment with 5+ likes, and are at least 45 seconds apart.
5. If fewer than 5 remain, fill the list with chapters, labelled "Chapter".

The rules are in `lib/moments.ts`. The AI prompt is in `lib/describe.ts`; a title is used only if the model cites a real comment for it.

## Before a public launch

Results are cached in memory for an hour, per server process, and there is no rate limiting. Add both a shared cache and a per-visitor limit, or one visitor can use up the daily quota.

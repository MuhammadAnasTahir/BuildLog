# Buildlog

**Paste a GitHub repo and see if it was really built during the hackathon.**

Buildlog reads a public repo's full history and checks that it all happened inside the event window: when the repo was created, when every commit was made, whether the code arrived gradually or in one dump, and whether the dates look rewritten. It gives a verdict with the evidence behind it, and a certificate when the project passes.

Built solo for Banao Express 2026 (team The Synthesizers) by Muhammad Anas Tahir.

- **Who it's for:** hackathon judges and organisers, who today scroll through commit lists by hand for every team. Teams can also check their own repo before submitting.
- **No login.** Public repos only.

![Buildlog result](public/og.png)

## The checks

| Check | Passes when | Weight |
|---|---|---|
| Repo created in the window | the repo was created at or after the start | high |
| Nothing before the start | every commit is dated at or after the start | high |
| Nothing after the end | no commit is after the end plus the grace period (a warning only) | low |
| No giant first commit | the first commit adds 60% or less of all added lines | high |
| No single code dump | no later commit adds more than 70% of all added lines | medium |
| Honest dates | author and committer dates are within 24 hours on every commit | medium |
| Steady progress | commits inside the window span 2 or more days, or 6 or more hours | low |

Every repo starts at 100. A flag takes off 30 (high), 15 (medium) or 5 (low). 80 or more is **Built during the hackathon**, 50 to 79 **Needs review**, below 50 **Likely built before**. Buildlog never accuses: each flag shows its evidence in one sentence, and the judge decides.

**What it reads:** up to 300 commits (for longer histories, the newest 100 and the oldest 200), and line counts for up to 40 of them: the first 10, the last 10 and the rest spread evenly. Lock files and merge commits aren't counted.

**What it can't see:** history that was force-pushed away, and code copied in from elsewhere through normal-looking commits.

## How it's built

- Vite, React, TypeScript and Tailwind CSS v4. Phosphor icons, `html-to-image` for the certificate, the built-in `Intl` APIs for time zones. No chart or date library.
- `api/check.ts`: a Vercel function that calls the GitHub REST API with `GITHUB_TOKEN` and caches each repo for 10 minutes. Without a token, the browser calls GitHub directly (60 requests an hour per visitor).
- `src/lib/checks.ts`: the checks, score and verdict as pure functions, separate from the UI.
- `src/data/example.json`: a saved result for "Try an example", which loads with no network call.
- Shareable links: `?repo=owner/repo&start=2026-12-17T22:00&hours=72&tz=Asia/Karachi` (or `end=` instead of `hours=`, and optional `grace=` in minutes) re-runs the same check.

## Run it locally

```bash
npm install
# optional: a fine-grained GitHub token with public, read-only access
echo GITHUB_TOKEN=your_token > .env.local
npm run dev
```

Check a repo from the terminal:

```bash
node scripts/check-repo.ts owner/repo 2026-12-17T22:00 72 Asia/Karachi
```

## Deploy

Import the repo on Vercel (it detects Vite and the `api/` function) and add `GITHUB_TOKEN` under Environment Variables. The token never reaches the browser.

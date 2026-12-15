<div align="center">

# lankHub

**A long-form personal notebook: writing, reading, listening.**

An ink-wash styled personal site built end-to-end with Next.js 16.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![License](https://img.shields.io/badge/License-MIT-green)](./LICENSE)

[简体中文](./README.md) · **English**

</div>

![Museum: the walkable 3D halls](docs/screenshots/museum.webp)

## What it is

A personal site meant to be actually used: publish articles, group them into
collections, let readers comment, keep an online résumé, and hang a playable
playlist ("清弦") beside it all. Ink-wash visuals; no ads, no paid content.

**The landing page is a walkable 3D museum (墨境)**: articles, poems, photos and
moments are arranged into exhibition halls — walk with WASD, look around with the
mouse, click an exhibit to read it. The lankHub wordmark in the top bar switches
between the museum and the regular site.

Live: <https://www.lankhub.xyz>

## Features

**Writing**

- TipTap rich text editor: drafts, publishing, cover, summary, collections
- Code blocks: syntax highlighting for 37 languages with copy button — **rendered
  on the server**, so the editor and highlighter never ship to the client
- Paste Markdown and tidy it up; wrap a multi-line selection into a single code block
- Publish a local Markdown file in one command (`npm run publish:article`) —
  images are compressed, uploaded, and the article is filed into a collection

**Reading**

- Layered ink-wash hero (snow / moon / seal / birds / lanterns), respects `prefers-reduced-motion`
- Article lists show **the last time the piece was edited**, not the publish date
- Nested comments, a photo-wall feed, an online résumé with a print view
- SEO out of the box: sitemap, robots, dynamic OpenGraph images

**Listening (清弦)**

- Artist-grouped card wall, bottom player bar, immersive full screen, scrolling
  lyrics with optional Chinese translation
- Playback URLs are resolved server-side and **probed before use**; a failing
  source falls through to the next one automatically
- Admin: search & add, batch auto-match, batch delete / unbind / favorite / refresh lyrics

**Admin**

- Dashboard, articles, collections, comments, users and permissions
  (two content permission slots: articles and moments)
- Résumé, moments, playlist management
- Destructive actions ask for confirmation: typing the title for articles,
  one click for songs and moments

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack) + React 19 + TypeScript 5 |
| Styling | Tailwind CSS 4, Noto Serif SC + Geist |
| Data | SQLite + Prisma 7 + better-sqlite3 |
| Auth | Auth.js v5 (password + email code, JWT session) |
| Editor | TipTap 3 (code highlighting, Mermaid, compressed image upload) |
| 3D | Three.js 0.187 (the "墨境" museum, lazily loaded on the client) |
| Email | Resend HTTP API (called directly, no SDK) |
| Deploy | PM2 + Nginx + Let's Encrypt |

## Quick start

```bash
git clone https://github.com/LanKnight/lankhub.git
cd lankhub
npm install            # also generates the Prisma client
cp .env.example .env   # fill AUTH_SECRET and site URLs
npm run setup          # create tables + seed the owner account
npm run dev            # http://localhost:3000
```

Only `DATABASE_URL` and `AUTH_SECRET` are required. Email and music are optional;
without them the site still runs (email features switch themselves off).

## Screenshots

**Article page**: server-rendered body, highlighted code, auto-generated outline

![Article page](docs/screenshots/article.webp)

**清弦**: artist-grouped cards with covers and track counts

![Playlist](docs/screenshots/music.webp)

**Site home (/home)**: where the lankHub wordmark takes you from the museum

![Site home](docs/screenshots/site-home.webp)

## Project layout

```
src/
├── app/            # pages and APIs (app/blog, app/music, app/admin, app/api)
├── museum/         # the 墨境 museum: scene, halls, interaction, styles (Three.js)
├── components/     # UI (editor / blog / music / layout …)
├── lib/            # utilities and domain logic (music/ = playback resolution)
└── generated/      # Prisma client (not committed)
prisma/             # schema, seed, data maintenance scripts
scripts/            # deploy, backup, article publishing, UI check scripts
docs/               # deployment guide, handover notes, music notes, article assets
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run setup` | Initialise the database (tables + seed) |
| `npm run update` | One-shot server deploy (backup → pull → build → swap) |
| `npm run backup` / `restore` | Back up / restore database and uploads |
| `npm run publish:article` | Publish a local Markdown article (`--update <slug>` rewrites it in place, keeping the URL) |
| `npm run db:push` / `db:generate` | Sync schema / regenerate the client |

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | SQLite path, e.g. `file:./dev.db` |
| `AUTH_SECRET` | ✅ | Session secret, `openssl rand -base64 32` |
| `NEXTAUTH_URL` | ✅ | Site URL for Auth.js |
| `NEXT_PUBLIC_SITE_URL` | ✅ | Public URL for sitemap / robots |
| `EMAIL_ENABLED` | — | Set `false` to disable email codes (password login still works) |
| `RESEND_API_KEY` / `EMAIL_FROM` | — | Leave empty to skip email features |

> Keep these in the project-root `.env` — Next.js loads it natively.
> `/etc/profile.d/` has no effect on PM2-managed processes.

## Deployment

Full self-hosted Linux guide — requirements, PM2, Nginx reverse proxy and rate
limiting, HTTPS and verification steps — lives in **[docs/DEPLOY.md](docs/DEPLOY.md)**.

In short: `npm run update` builds into `.next-new` first and only then stops,
swaps and restarts, so a running process never serves half-written chunks
(which would otherwise surface as `ChunkLoadError`).

## Disclaimer

- A **non-commercial personal demo project**; no paid features, no ads.
- Articles and comments are the author's personal views; sources are cited.
- Music streaming data comes from third-party public APIs. **No audio files are
  stored, produced, or redistributed here**; playback is streamed directly from
  the provider's CDN and all rights remain with the rights holders.
- Email verification codes are delivered by Resend (third party).
- The live site shows the full statement at `/disclaimer`; deployers are
  responsible for their own compliance.

## License

[MIT](./LICENSE) © 2026 LanKnight

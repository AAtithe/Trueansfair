# True and Fair campaign: working context

Read this first in every session. The campaign's knowledge lives in this repository, not in chat history. Chat context gets summarised and detail is lost; these files are the record.

## The goal

Amend paragraph 1.3 of the IFRS Conceptual Framework so that investor expectations are expectations of financial returns after compensating for any harm done.

## The headline ask (from 4 December 2026)

Institutional investors, one by one, sign a request for the IFRS Foundation, with IOSCO, to rerun the Global Investor Expectations Survey across every IOSCO member jurisdiction. That survey tests the 1973 Trueblood assumption about what users need (paragraph 1.8), and its results feed the 2027 agenda consultation.

## Where the knowledge lives

| File | What it holds | Update when |
|---|---|---|
| `docs/context/01-campaign.md` | Goal, theory of change, routes, the headline ask, campaign plan | Strategy changes |
| `docs/context/02-evidence.md` | Facts with sources: Framework text, Trueblood Report, survey, IASB process and dates, regulator remits, people | A fact is found, checked or corrected |
| `docs/context/03-decisions.md` | Decisions with the reasoning behind them, newest first | Any choice of direction, design or wording |
| `docs/context/04-open-questions.md` | Unverified items and inputs needed from the founder | Something is unknown, or gets resolved |
| `docs/context/05-instructions-log.md` | What the founder asked for, in order, with key words quoted | Every new instruction |
| `docs/context/06-anchor-list.md` | Ranked long list of 30 asset owners: method, reserves, research findings | Scores, access or tiers change |
| `docs/context/07-notion-workspace.md` | The team's Notion workspace: strategy, documents, workflows, jurisdiction ratings, Australia, gaps against this record | The Notion workspace is re-read |
| `docs/context/07-notion.md` | What the SVI Notion space holds (regulator route, jurisdictions, Australia), and where it conflicts with the CRM | Notion is pulled again |
| `docs/context/08-todo.md` | Master to-do list across the CRM, SVI and the campaign; mirrored on the Notion page "CRM link map and to-do list" | An item is done or found |
| `src/notion-stakeholders.js` | Notion stakeholders built for the CRM by `npm run build:notion`; loaded on each deploy | The Notion mirror changes |
| `docs/notion/` | Verbatim mirror of the True & Fair Notion space, pulled 7 December 2026; map in its README | Notion is pulled again |
| `docs/drafts/` | Outbound drafts (letters, requests) with status. Loaded into the Pending messages screen through `npm run build:outreach` | A draft is written, changed or sent; rebuild `src/outreach-data.js` in the same commit |
| `src/assistant-context.js` | The context files compiled for the in-app assistant | Any context file changes: run `npm run build:assistant` in the same commit |
| `docs/watch-log.md` | Weekly IFRS and IOSCO developments (watch agent) | Weekly |
| `CHANGELOG.md` | What changed in the CRM and content, by version | Every commit that changes behaviour or content |
| `public/playbook.js` | Argument, objections, survey data, legal argument, survey campaign plan, sources | Content shown in the app changes |
| `public/help.js` | Sidebar groups, the guide for each screen, How to task guides | A screen, button label or enforced rule changes; a new screen needs a menu slot and a guide here |
| `public/tour.js` | Click-through demos (send a letter, move to Acted, log a meeting): steps tied to real controls | Any control a demo points at changes; the browser tests run every demo |

## Rules for every session

1. Read this file and the context files before changing anything.
2. Every change updates `CHANGELOG.md` and the relevant context file in the same commit. Record new instructions in `05-instructions-log.md` and new decisions in `03-decisions.md`.
3. Facts carry a source link. Anything inferred or unverified is marked as such and listed in `04-open-questions.md`.
4. Never invent people, members, figures or dates. Demo records are marked (demo).
5. Keep personal details of the founder and team out of the repository.

## House style

British English. No em dashes. No emojis or icons. No bold inside sentences. Blunt, directive, coaching: explain the reasoning and give examples. The founder is a chartered-level accountant and tax adviser; do not explain basics.

## Technical notes

- Node 22. Postgres: Neon in production through `DATABASE_URL`, PGlite (in-process Postgres) locally and in tests. Dependencies: `pg`, `@anthropic-ai/sdk`, and `@electric-sql/pglite` for development. `npm run seed`, `npm run seed:reference`, `npm run build:outreach`, `npm run build:assistant`, `npm run build:notion`, `npm start`, `npm test`.
- Schema version 12 in `src/db.js`, recorded in `schema_meta`. Additive changes bump the version and upgrade in place under an advisory lock; anything older than `MIN_UPGRADABLE` is refused, never dropped.
- SQL uses `?` placeholders (numbered in `src/db.js`) and the date helpers `NOW`, `TODAY`, `daysAgo`, `weekOf`. Timestamps are UTC text. Queries are awaited; `db.tx` carries the transaction through the request.
- Previews share production's Neon database; `migrate` refuses to upgrade an existing database when `VERCEL_ENV=preview` unless `ALLOW_PREVIEW_MIGRATIONS=1`.
- Hosted on Vercel (project `trueandfair`), functions in London (lhr1) beside the Neon database. `src/server.js` default-exports the handler. Each build runs `seed:reference`, which only touches an empty database.
- This cloud session's environment has its own `DATABASE_URL` for an unrelated database. Run local commands with `env -u DATABASE_URL -u DATABASE_URL_UNPOOLED`.
- Sign-in: Neon Auth through `src/auth.js` (proxy at `/api/auth/*`, EdDSA token checked against the JWKS). The API takes identity from the token, never the body. Admin-only actions call `adminOnly()` in `src/api.js`. Tests sign their own tokens (`test/auth.test.js`).
- Team access (`member_events`, `#/profile`): a request after 30 minutes quiet is a sign-in (`touch` in `identify`); password events are logged from the auth proxy (`authEvent`); admins send reset codes (`POST /api/team/:id/password-reset`); members edit their own profile (`PATCH /api/me`). The log is for admins and the member only. Tests in `test/auth.test.js`.
- Guests (`isGuest` in `src/domain.js`) get contact fields blanked in every API response (`GUEST_HIDDEN_KEYS`), and are blocked from the inbox, contact writes, downloads and the Notion library.
- Open sign-up until `OPEN_SIGNUP_UNTIL` in `src/domain.js` (18 December 2026): verified strangers join as guests with `access_until`; tests set the env var to '' to close it.
- Domain constants in `src/domain.js`; API in `src/api.js`; front end in `public/` (no build step).
- Mail through Microsoft 365 in `src/mail.js` (Graph, application permissions). Off unless `MS_TENANT_ID`, `MS_CLIENT_ID` and `MS_CLIENT_SECRET` are set; setup in `docs/mail-setup.md`. Tests use a stand-in mailer (`test/mail.test.js`). `/api/mail/notify` and `/api/mail/cron` take no sign-in and check their own secrets.
- Browser tests (`test/e2e.test.js`, part of `npm test`, alone with `npm run test:e2e`): every screen on a phone (iPhone 13) and a desktop (1440 x 900) in Playwright's Chromium, against a seeded PGlite database and a stand-in assistant model. Checks width, script errors, touch and wheel scrolling, the assistant conversation, the phone menu and pop-up forms. Skipped, not failed, where Playwright is not installed; `E2E=0` skips it. Any change to `public/` must pass it on both screens.
- Controls enforced in the API, with tests: a message with [bracketed] fields cannot be marked ready or sent; only a ready message can be sent from the app, from the signed-in member's own mailbox, never twice, and not without an attachment it mentions; "acted" needs evidence and a second verifier (the signed-in member, never the owner); milestones close only with evidence; legal status steps need their evidence; a board item goes to Stuck only with a reason, and an item with updates is deleted only by an admin; a regulator is put on notice only with a final opinion supporting a breach.
- Work on branch `claude/jolly-fermat-ql8lsc`. No pull requests unless asked.
- Assistant (`src/assistant.js`, `public/assistant.js`): Claude Opus 5.5 through `@anthropic-ai/sdk`, our own tool loop, streamed as plain text from `POST /api/assistant`. Tools: `crm_read`, `crm_write` (allowlisted, through `createApi` as the signed-in member), web search and fetch, the Notion library, and live Notion through the asking member's own link. Env: `ANTHROPIC_API_KEY` only.
- Projects (`src/boards.js`, `#/projects`): Monday-style boards, groups, items and updates, held in the CRM only. No monday.com or other outside service, by founder instruction. Items link to a stakeholder, follow-up, outreach message and milestone (`GET /api/board-items?<field>=`), shown on each record's screen. Item done and follow-up done move together; a board never closes a milestone. Tests in `test/boards.test.js`.
- Notion (`src/notion.js`, `src/notion-routes.js`, `#/notion`): members link their own Notion in the app (OAuth with client ID and secret saved by an admin in `app_settings`, or a pasted integration secret). Tokens live in `notion_links` and are never returned. Sync pulls pages into `notion_pages`. `/api/notion/callback` is the one open route besides health. No Notion settings in Vercel, by founder instruction. Tests use a stand-in client (`test/assistant.test.js`).
- Meetings (`src/meetings.js` provider clients and matching, `src/meeting-routes.js` routes, `src/meeting-summary.js` Claude summaries, `#/meetings`): Fireflies, Granola, Zoom, Teams, Google Meet, webhook (`/api/meetings/inbound`, member key), paste, browser notetaker, Recall.ai bot. Only campaign meetings are stored. Open routes: `/api/meetings/inbound`, `/api/meetings/cron` (CRON_SECRET), `/api/meetings/callback`. Setup in `docs/meetings-setup.md`. Tests use stand-in APIs (`test/meetings.test.js`).
- A weekly scheduled task (Mondays, 06:36 London) researches IFRS and IOSCO developments and updates `docs/watch-log.md` and dates and sources in `public/playbook.js`.

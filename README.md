# True and Fair campaign CRM

One goal: amend paragraph 1.3 of the IFRS Conceptual Framework so that investor expectations are expectations of financial returns after compensating for any harm done.

Campaign knowledge, decisions and open questions live in `CLAUDE.md` and `docs/context/`. Changes are recorded in `CHANGELOG.md`.

## Run it

Node 22 or later.

```
npm install
npm run seed              # reference data and demo records, into a local Postgres (PGlite) in data/pglite
npm start                 # http://127.0.0.1:3000
npm test
```

With `DATABASE_URL` set, the app uses that Postgres database (Neon in production) instead of the local one. `npm run seed:reference` loads reference data only, with no demo records: use it for a live database.

## Deploy

Vercel, with the Neon integration supplying `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL`. Each build runs the migrations and loads reference data if the database is empty. Functions run in London (`vercel.json`), next to the database. `GET /api/health` confirms the database connection and whether sign-in is on.

## Sign-in

Neon Auth, email and password with an emailed verification code. The browser talks to `/api/auth/*` on this app, which forwards to Neon Auth. Every other API call carries a 15-minute token checked against Neon Auth's public keys. Access needs a verified email that matches an active team member; the first verified sign-in on a database with no admin becomes admin. Locally, sign-in is off unless `NEON_AUTH_BASE_URL` is set, and the "Working as" picker stands in for it. On Vercel, sign-in is mandatory.

Forgotten passwords are reset on the sign-in screen with an emailed code; an admin can send a member a code from their Team page but never sees or sets the password. Each member edits their own name, phone, location and note on My profile and changes their password there. Sign-ins (one per visit after 30 minutes quiet), refused sign-ins, password events and membership changes go to the access log (`member_events`), visible to admins and to the member themselves.

## What it tracks

- The route: milestones from proof points to the amendment. Milestones with a metric update themselves; closing one needs an evidence link.
- Seven workstreams: proof points, investors, insurers, coalition, jurisdictions, IOSCO, IFRS Foundation and IASB. Every stakeholder sits on one stage ladder. "Acted" needs evidence and a second person to verify it.
- Jurisdictions, ranked by governance seats (Monitoring Board, ASAF, IOSCO Board) multiplied by receptiveness.
- User evidence: the Global Investor Expectations Survey set against paragraph 1.8, the Board's own test of meeting the needs of the maximum number of primary users.
- Legal route: market regulators and audit regulators in each jurisdiction, their statutory public interest remit, counsel, opinion and conclusion. A regulator can only be marked as put on notice once a final opinion says a breach is arguable.
- Survey request: institutional investors signing the request for the IFRS Foundation, with IOSCO, to survey users across all IOSCO members. The headline ask.
- Engagement log, follow-ups, team check-ins, playbook, CSV import and export.

## Data

Jurisdictions, regulator names, statutory remits and milestones are reference data; check them before use. Team members and stakeholders marked (demo) are fictional. Playbook content lives in `public/playbook.js`. A weekly watch agent records IFRS and IOSCO developments in `docs/watch-log.md`.

Schema version 12 (version 4 was the first Postgres schema; 5 adds sign-in; 9 adds time-limited guest access; 10 Projects; 11 meetings; 12 the team access record and own profile). A database at another version is refused rather than overwritten.

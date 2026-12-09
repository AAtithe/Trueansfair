# Decisions

Newest first. Each says what was decided, why, and what it rules out.

## 9 December 2026 (SVI agents on the to-do list)

- SVI's three agents go on the master to-do list as build work, in SVI's order: monitoring, then the pack generator, then the civil society stack, each tested before the next. Why: the briefs and workflows are the only development work in Notion, and the first list carried only Agent 1's alerts.
- Recommended, not yet decided: Agent 1 stays in Notion; Agents 2 and 3 are built in the CRM. Why: Agent 1 is live and SVI owns it; the CRM already holds the inputs Agents 2 and 3 need and already enforces the human send that SVI's workflows call non-negotiable. Rules out building the same agent twice in two tools.
- The Notion sample template (Mobile App Launch and the rest) stays out of the mirror. Rechecked: no campaign content.

## 8 December 2026 (merge with the parallel Notion record)

- Two sessions brought Notion in on 7 and 8 December 2026: one wrote a summary (`07-notion-workspace.md`, released as 0.20.1), the other a verbatim mirror (`docs/notion/`) with its own summary (`07-notion.md`), checks and the Australian stakeholders. Both are kept. Why: the summary holds the ratings table and the stance on how the routes fit; the mirror keeps every word so nothing is lost; deleting either loses work. The mirror is source material, not fact: anything quoted goes through `02-evidence.md`, which carries the corrections.
- Where they differ, the checked version wins: Australia has no true and fair override (checked against the Act); Notion holds 65 stakeholders, not 66 (counted twice against the database).
- Versions: production's 0.20.1, 0.20.2 (test speed), 0.20.3 (menu fix) and 0.20.4 (live password reset) stand; the mirror became 0.20.5 and the stakeholders 0.21.0.

## 8 December 2026 (Australian stakeholders, second pass, Notion link page)

- Founder: "add the Australian stakeholders into the CRM".
- Loaded on every deploy, not by hand. `scripts/build-notion-stakeholders.js` builds `src/notion-stakeholders.js` from the mirror; `seed:reference` adds any name not yet in the CRM and refreshes entries nobody has worked (no owner, no activity, still identified, notes still from Notion). Why: production only changes through a deploy, the seed already does the same for anchors and drafts, and it means a re-pull of Notion reaches the CRM with one command. Rejected: a CSV through the Import screen (one-off, needs an admin, and goes stale).
- No owners set. Notion has none, and inventing them would make the CRM claim work nobody is doing. Influence from Notion's tier: Tier 1 is 5, Tier 2 4, Tier 3 3, Tier 4 2, untiered 3.
- Three new segments: Professional accounting body (jurisdictions workstream), Governance, legal or industry body, and Think tank or policy institute (both coalition). Why: 17 of the 65 had no honest home, and a professional body filed as "Auditor" would get the wrong ask. Financial regulators (APRA, the RBA) go under Government, not Securities regulator. Philanthropy and tax justice go under Civil society.
- Notes carry everything Notion holds, plus a "Checked 8 December 2026" line where Notion is stale (ASIC chair, ERA), and the Notion page link. Personal names appear only where they are a public role-holder (chair, chief executive); other contacts stay in Notion, because guests can read notes.
- Writing to Notion: one new page only, "CRM link map and to-do list" under True & Fair (https://app.notion.com/p/430dcb44d25281f4b8a0f458c10971c1), because the founder asked for it. SVI's existing pages were not edited; corrections are listed on the new page for SVI to make.
- Second pass run as four parallel checks rather than one long one, so each source got a full read and the founder's mail and files were searched read-only for campaign material only.
## 8 December 2026 (live password reset test)

- The live test stopped short of setting a new password. Why: completing it would have changed the founder's password to one chosen in this session. Requesting a code, refusing a wrong one and accepting the right one with check-verification-otp proves the same path without touching the account; the reset call itself is covered by the automated tests.
- Tested through the public sign-in endpoints, not the admin button, because the admin route needs a signed-in admin's token.

## 8 December 2026 (browser test speed)

- The phone browser test was made faster by sending fewer, longer finger drags, not by testing less. Why: a slow test fails at random under load, and a test that fails at random gets ignored or switched off. Every screen is still checked on the phone and desktop, and the scroll checks are as strict as before.
## 8 December 2026 (Notion workspace brought into the record)

- The team's Notion workspace is summarised in `docs/context/07-notion-workspace.md` and fed to the assistant, not copied page by page. Why: the repository is the record; a raw copy would carry stale status (Document B "pending Ipsos") and unchecked ratings in as if they were facts.
- The headline ask (survey rerun, 4 December 2026) stays the lead. The Notion three-ask structure for regulators (acknowledge, put on record, lead) is kept as the shape of the public interest legal route. Why: both land at the 2027 Request for Information, and Notion's Option C is the paragraph 1.8 question the survey asks. Two lead asks would split a small team.
- Notion ratings are treated as analytical only. A regulator is still put on notice only with a final legal opinion supporting a breach.
- Nothing was written back to Notion. Why: the instruction was to read it.

## 7 December 2026 (Notion pulled into the repository)

- Founder: "pull all of that context and as much info from Notion as possible".
- Mirror verbatim into `docs/notion/`, synthesise into `docs/context/07-notion.md`. Why: the mirror keeps every word so nothing is lost to summary; the synthesis is what the assistant and the team read, and it is where conflicts are called out. Only the synthesis goes into the assistant's context (`npm run build:assistant`): the full mirror is about 5,900 lines and would crowd out the campaign's own files. The assistant reaches the detail through the live Notion link instead.
- Only the True & Fair space was pulled. The workspace's Projects, Tasks, Meetings, Docs and Notes databases are Notion's sample template content and were left out.
- No raw meeting transcripts and no transcript share links in the repository. Why: a transcript is personal conversation data, and a Granola share link can open the full recording to whoever holds it.
- Notion is the SVI team's working copy and stays so. Nothing was written back to Notion. Why: the founder asked to pull, not to change SVI's records; edits there are theirs to make.
- CRM reference data (`src/seed.js`, the 19 legal-route jurisdictions) was not changed. Why: seeding only touches an empty database, and adding nine jurisdictions is a decision for the founder and the legal team, not an import side effect. Listed in open questions.
## 5 December 2026 (team access record, password reset, own profile)

- Founder: "on team section, tell me last logged in, let me password reset, allow change of own profile etc, go deep and log".
- A sign-in is a visit, not a request. Neon Auth tokens last 15 minutes and the app refreshes them silently, so the server never sees a single "sign-in" moment. A request after 30 minutes of quiet is logged as a new sign-in; signing out clears the clock. Why: logging every request floods the log and costs a database write per click; this records what a manager wants to know (when did they last come in, from where) at one write per visit. Cost: someone who leaves a tab open all day shows one sign-in.
- Password reset by code, never by an admin setting a password. Admins trigger the same emailed code the member can request themselves. Why: a password an admin has set is a password two people know, and the log could not then prove who acted. It also works without the Better Auth admin plugin, which Neon Auth does not expose.
- Password events are logged by the server as it forwards the call to Neon Auth, only when Neon Auth accepts it, and only for emails on the team. Why: the reset and change happen in Neon Auth, not the CRM; the proxy is the one place that sees them. Strangers asking for resets leave no trace, so the log cannot be used to fill the database.
- Refused sign-ins are logged once per member and reason every ten minutes. Why: an inactive member retrying, or another account using a member's email, is the signal worth seeing; repeated retries are noise.
- The access log is visible to admins and to the member themselves only. Why: it holds IP addresses and devices, which are personal data under UK GDPR. IP and device are blanked after 12 months and the event kept: enough to investigate a suspected misuse, not a permanent location history. Inferred retention period, not taken from a firm policy; see open questions.
- Own profile covers name, phone, location and a short note. Email stays admin-only because it is the sign-in identity (a change clears the binding). Role, focus and weekly target stay admin-only because they are accountability set by the manager, not self-description.
- Admin changes to a membership are logged in words with the admin's name. Why: when someone gains admin rights or is deactivated, the record should say who did it without asking.

## 8 December 2026 (menu fits the screen)

- The whole desktop menu, and Working as, must fit a 1440 by 900 screen without scrolling the sidebar, and a browser test enforces it. Why: a screen below the fold of the menu is a screen new members never find, which defeats the grouping. Fixed by tightening spacing, not by collapsing groups (rejected on 5 December for the same reason). If a future screen breaks the test, merge or retire a screen before shrinking the menu further.
- Changes to production go through a PR when the founder asks for one: raise, test (full suite and the Vercel preview build), merge only when both pass.

## 5 December 2026 (click-through demos)

- Demos for three tasks only: send a letter, move to Acted, log a meeting. Why: each is a sequence across a screen or a pop-up, ending in a control the CRM can refuse. Simple tasks stay as written steps: a demo costs upkeep every time its screen changes.
- The demo outlines real controls on real screens, not a recording or a sandbox. Why: people learn the screen they will use, and nothing drifts from the real layout without the browser tests failing.
- The demo never presses a control itself. The user presses it, or presses Next to read on. Why: the controls send mail, change stages and write the engagement log; a demo that acted would put false records in a live database shared with production. Steps that open the next screen or form (opening a record, pressing Acted) must be pressed to carry on.
- Built in the CRM (`public/tour.js`), no outside tour library. Why: no build step and no new dependency, matching the rest of the front end.
- Desktop pop-up forms got the phones' fixed height and sticky Save row, because the screen guide outgrew a 900-pixel screen once it carried the demo button.

## 5 December 2026 (navigation and How to)

- The sidebar is grouped by the job a screen does, not by data type: Start here, The case, The route, Relationships, Outreach, Delivery, Library and data. Why: a new member asks "where do I send a letter" or "where do I log a call", not "which table holds activities". Order inside each group follows the order of work (stakeholders, then the log, then meetings).
- "The route" in the menu is now labelled Milestones, under a group called The route that also holds Jurisdictions and Pipeline. Why: the old label named the screen after the whole strategy, which made it unclear what the screen held. The screen title is unchanged.
- One source for the menu and the guides (`public/help.js`). The sidebar is built from it, so a new screen cannot appear in the menu without a guide slot, and the guides cannot drift from the menu.
- Help sits where the work is: a slim bar at the top of each screen names its group and opens that screen's guide (purpose, when to use it, steps, the rules the CRM enforces). The ? key does the same on a keyboard. A separate How to screen holds task guides searchable by plain words. Why: people look for help at the moment they are stuck on a screen; a manual on a separate page is read once and forgotten.
- Guides name buttons exactly as the app shows them and state the enforced controls (evidence for Acted, bracketed fields, final opinion before notice). Nothing in the guides is new policy; each rule restates a control already enforced in the API.
- Rejected: collapsible menu groups. With 19 screens all groups fit open, and collapsed groups hide screens from people who do not yet know they exist.

## 5 December 2026 (Projects visuals)

- Founder: "Let's also improve visuals", read as the Projects screens.
- Keep Monday's colour meanings, change the tones. Why: the team reads grey, amber, red, green without training, but the neon originals clashed with the house palette and made the boards look like a different product. White text stays readable on every status colour.
- Priority is a tinted chip, status a solid block. Why: status is what a reviewer acts on; two solid colour columns side by side competed for attention.
- The timeline colours bars by status, not group. Why: the group is already the row heading; colour should carry the one thing a timeline is read for, whether work is on track.
- Logged changes are one per line with British dates. Why: an audit trail is read line by line; house style is British.

## 4 December 2026 (Projects improvements)

- Founder: "Improve", after Projects went live. Read as improving Projects, the work just shipped. Chosen to close gaps in control and daily use rather than add surface.
- A stuck item needs a named blocker, enforced in the API. Why: "Stuck" with no reason tells nobody what to fix; the blocker is the useful fact. It follows the CRM's existing pattern that state changes carry evidence (acted, milestones, legal steps). Only the move into Stuck needs it; edits to an item already stuck do not.
- The update thread is the audit trail: owner, due date, priority, group and name changes are logged with the member who made them. Why: when a deadline slips, the record should show who moved it and when, without asking. Notes are not logged; they change too often to be signal.
- An item with any update is deleted only by an admin. Why: once work has a history it is part of the campaign record, the same reasoning as archiving boards. Fresh items stay deletable by anyone so typos do not need an admin.
- Filters are kept in the browser for the session, not in the URL or the database. Why: they are a personal view, not shared state.
- My work buckets use weeks ending Sunday. Why: the team plans by the working week; Monday's own My work uses the same buckets.
## 4 December 2026 (browser tests)

- Browser tests run inside `npm test`, not as a separate optional step. Why: the founder asked for them as standard, and the last three faults (page width, reply placement, conversation scrolling) were all visible only in a browser.
- They skip, rather than fail, where Playwright is not installed, so the API tests still run anywhere. Playwright is not added as a dependency: this environment has its own copy and a second install would not find the browser.
- Phone scrolling is tested with raw touch events. Chromium's synthetic scroll gesture does nothing in a headless browser, which first produced false failures.
- "Felton" in the instruction is read as "desktop" (inferred from context; see open questions if wrong).
## 4 December 2026 (meeting notes)

- One register for every meeting, whatever recorded it. Each source (Fireflies, Granola, Zoom, Teams, Google Meet, webhook, paste, our notetaker) is normalised into the same record: title, date, attendees, summary, action items, transcript, link back to the tool. Why: "centrally integrated, tracked, and linked back". The tool stays the original; the CRM holds a copy and the link.
- Only campaign meetings are stored. A meeting from a linked tool is kept when an attendee is a campaign contact (email, or full name where the tool gives no email, as Google Meet does), an attendee's domain is a stakeholder's website domain, a stakeholder is named in the title, or the title carries a campaign keyword. Everything else is read in passing and never written. Why: the team's tools also record client work for the firm; client data must not enter a campaign database that guests can see. Same principle as Replies, which keeps only campaign threads. Cost: a campaign meeting with nobody known and a bland title is missed; add it by paste or webhook, or add the contact first.
- Keywords are narrow on purpose ("true and fair campaign", "IOSCO", "IFRS Foundation", "Conceptual Framework", "Trueblood", "investor expectations survey", "paragraph 1.3"). Plain "IFRS" and "true and fair" were rejected: the firm's client meetings say both.
- Pasted notes and our own notetaker are always kept: a member chose to add them.
- A meeting never moves a stakeholder by itself. Matching links it; a member reviews it and logs it with an outcome, through the same rules as Log engagement. Why: the transcript is evidence; deciding what it means is judgement. Action items become follow-ups only when ticked.
- Each member links their own tool, as with Notion. Fireflies and Granola keys, and Google refresh tokens, are stored in the database and never returned. Zoom and Teams use one campaign app (Zoom Server-to-Server OAuth saved by an admin on the screen; Teams through the existing Microsoft 365 app), and the member's link names their account. The webhook key is stored only as a SHA-256 hash.
- Our own notetaker comes in two forms. In the browser: live transcription through the browser's speech recognition (Chrome, Edge), then Claude writes the summary and action items; no new service, good for rooms. As a bot: joins Zoom, Teams and Google Meet calls as "True and Fair notetaker" through Recall.ai, chosen over building our own meeting bot because joining three platforms' calls reliably is a product in itself. (Unverified: a Recall.ai workspace is connected to the Claude environment used to build this; whether it is the firm's account is not checked.) Cost: Recall charges per recorded hour.
- Summaries of raw transcripts use the assistant's Anthropic key and model. Without the key, transcripts are stored and the summary is left for a person.
- The assistant can read meetings, add pasted notes, link stakeholders, log a meeting and create follow-ups from it. It cannot link tools, create webhook keys or send the bot.
- Guests cannot open meetings at all. Why: transcripts and attendee lists are free text and cannot be redacted field by field, the same reason the inbox and Notion library are closed to them; and a guest linking their own tool would feed the shared register.
- Meetings is schema version 11 and release 0.16.0. Why: Projects reached production first as version 10.

## 4 December 2026 (assistant replies)

- Assistant message classes are `from-user` and `from-bot`, never `assistant`. Why: `assistant` is the fixed bar container's class; reusing it pinned every reply to the bottom of the screen.
- Replies are rendered from light markdown into HTML on the page, with all text escaped first. Why: readable answers without letting model output or fetched web text inject markup.
- End-to-end checks use a stand-in model that streams with delays, because this session has no Anthropic key. A live check in production still needs a signed-in member.

## 4 December 2026 (phones)

- Phones (900 pixels and under) get a top bar and a Menu button instead of the sidebar. Why: 16 links wrapped across the top took most of the first screen before any content.
- Wide tables scroll sideways inside their card rather than being rebuilt as stacked cards. Why: it fixes every table at once with no change to the screen code, and keeps the columns the team already reads. Stacked cards for the busiest tables (stakeholders, engagement log) remain an option if sideways scrolling proves awkward in use.
- The assistant opens full screen on phones; on a phone the bar itself is the way in, as there is no Space key.
- Phone rules are kept last in the stylesheet. Why: the earlier phone block sat above the rules it meant to override, which is why the assistant bar sat 248 pixels off screen on phones.

## 4 December 2026 (Projects, in the CRM only)

- Founder: "I don't want it on their apps, I want it in here, not integrated". Projects are Monday-style boards held in the CRM. No monday.com account, token, mirror or app. This reverses the first build, which mirrored boards to monday.com; that code was removed before release and never reached production.
- "Copies alongside and works with it together" is read as working with the CRM's own records: items link to stakeholders, and linked items show on the stakeholder's page, where they can also be created. Inference; see open questions.
- Status and priority labels follow Monday's familiar defaults (Working on it, Stuck, Done; Low to Critical). Why: the team already reads them without training.
- Templates build only from text already in the record (the playbook plan). Why: rule 4, never invent owners, dates or figures.
- Founder said yes to linking items to follow-ups, outreach messages and milestones as well as stakeholders.
- An item and its follow-up share done: closing either closes the other, and reopening the item reopens the follow-up. Why: one piece of work should not be open in one place and done in another. Reopening a follow-up leaves the item alone, because there is no honest status to put it back to.
- A board never closes a milestone. Why: milestones close only with an evidence link, a control already in the API; a board item marked done is not evidence.
- An outreach message's status is shown on the item, never changed from it. Why: sending and marking sent are controlled steps with their own checks.
- Projects is schema version 10, not 9. Why: production had already shipped version 9 (guest access) while Projects was on a branch; reusing 9 would have left production's database without the Projects tables.
- Guests see and use Projects like the rest of the CRM, under the same rule: contact fields are blanked in every response. No extra restriction. Why: boards hold work, not contact details; keeping one guest rule is easier to reason about than one per screen.
- Boards are archived, not deleted, and only by an admin. Why: items and their updates are part of the campaign record.
- The assistant may add and update items and post updates, not delete items or archive boards.

## 4 December 2026 (guests and contact details)

- Guests see no contact details, at the founder's instruction. Done by blanking named fields in every API response rather than route by route. Why: a new screen or assistant tool cannot leak a field it forgot, and the assistant goes through the same API.
- Inbox and the team Notion library are closed to guests outright, not redacted. Why: free text (replies, signatures, notes) cannot be cleaned field by field.
- Free text written by the team (stakeholder notes, activity summaries, message bodies) is still visible to guests. Do not write anyone's email or phone number into those fields.

## 4 December 2026 (open sign-up)

- Open sign-up for two weeks, as the founder instructed, with four limits: email still verified, guests never admin, a fixed end date in code (18 December 2026, 23:59 UTC) rather than a promise to switch it off, and guest access ending on that date too, not just new sign-ups. Why: "log in for the next 2 weeks" means access for two weeks, not a permanent account opened in that window.
- Guests see everything a member sees, including contact names, emails and phone numbers. Not restricted, because the instruction was full login; the exposure is recorded as an open question.

## 4 December 2026 (one release branch)

- `claude/jolly-fermat-ql8lsc` is the only release branch: Vercel deploys production from it and it is the repository default. `main` is to be retired (founder's instruction). Why: two release branches invite a change merged into the wrong one.
- Changes reach production through a pull request merged by API; this session cannot push to the production branch directly.

## 4 December 2026 (release of assistant and Notion)

- Mail (Microsoft 365) reached production first as schema version 7, so the Notion tables become version 8. Why: a version number already live cannot be reused; production at 7 would otherwise skip the Notion tables.
- The assistant cannot reach the mail service endpoints or send mail (send, send-now, inbox replies). Sending stays a human act, as with Mark sent.

## 4 December 2026 (Notion linked by members)

- Founder: Notion linked by users, "i dont want it via vercel". Replaces the earlier choice of one integration token in a Vercel environment variable.
- Each member links their own Notion. Why: they choose what to share, writes happen in their name, and access ends when they unlink.
- Two link methods. Connect Notion (OAuth) is the normal route; the integration secret is the fallback that works before any admin set-up. Why: OAuth needs a public integration registered once; the fallback means nobody waits for that.
- The public integration's client ID and secret are saved by an admin on the Notion screen and stored in the database, not in Vercel. Why: the founder's instruction. Cost: the secret sits in Neon (encrypted at rest by Neon, never returned by the API) rather than in Vercel's secret store.
- Pull, not live-only. Sync copies pages into a shared library table. Why: "pull it all in"; the whole team and the assistant can search everything shared, including pages from members who are not online. What it rules out: the library is a copy, so it is only as fresh as the last sync.
- The library is shared across the team. Anything a member shares with their link becomes visible to every signed-in member. The screen says so.
- Unlinking keeps pulled pages. Why: they may already be referenced in CRM work; removal is a deliberate admin step, not built yet.

## 4 December 2026 (assistant, research agent, Notion)

- One assistant with two modes (Ask, Research), not two separate agents. Why: one conversation, one set of tools and controls to test. Research mode raises effort, lifts the step limit and adds sourcing rules.
- Space opens the bar only when focus is outside a field, button, link or dialog, so typing and keyboard navigation are unaffected.
- Writes go through `createApi` as the signed-in member, so every existing control applies and the record shows who asked. An allowlist on top keeps attestation and irreversible steps with people: no deletes, no send or ready, no acted, no legal or milestone changes, no team or import. Why: the controls exist so a second human checks evidence; an AI acting in a member's name must not become that second check.
- The model is told to write only when the member's own message asks, and that web and Notion text is material, not instructions. Why: a web page could otherwise try to steer a write.
- Messages API with our own tool loop, hosted in the Vercel function, rather than Anthropic Managed Agents. Why: the tools act on this app's own database through its own API in the same request; a hosted agent would need every call routed back here, a stateful session and runtime billing, for no gain.
- Notion through its REST API and an internal integration token, not Notion's hosted MCP server. Why: the hosted server needs per-user OAuth; an integration token is one setting, and the integration only sees pages shared with it.
- Context files are compiled into `src/assistant-context.js` (as with outreach drafts) rather than read from disk at run time. Why: Vercel bundles only traced imports; a generated module is guaranteed to ship, and the drift test catches a missed rebuild.
- Conversation kept in the browser tab only. Why: no new table, no retention question yet.

## 4 December 2026 (sign-in fixes)

- Previews refuse to upgrade an existing database. Why: it removes the outage risk in code, without waiting on a dashboard setting. Cost: a preview with a schema change fails to build until that change is released to production.
- Not done: having the proxy send a localhost origin so Neon Auth accepts sign-in without the domain on its list. It works technically but defeats a security control the provider put there; the right fix is the trusted-domain entry.
- Founder declined to give a Neon API key. The trusted domain stays a one-off console step.

## 4 December 2026 (messaging in and out of the app)

- Reverses "the CRM does not send email" from earlier today, on the founder's instruction. What made that decision right still holds and is kept: every message goes from a named person's own mailbox (Microsoft 365, not a bulk sending service), and a human reads it before it goes (only a message marked ready can be sent).
- Microsoft 365 through Graph, not a sending service such as Postmark or Resend. Why: the firm already runs on Microsoft 365; mail from the member's own mailbox lands as a personal note, sits in their Sent Items, and replies come back to them. A sending service would need a new domain set up and would read as bulk mail to a chief executive's assistant.
- Application permissions, limited by Exchange to the campaign mailboxes. Why: one admin consent instead of each member connecting their mailbox; the Exchange scope stops the app reaching anyone else's mail.
- The app keeps only campaign mail from an inbox: messages on a thread it sent, or from an address already in the CRM. Why: reading a mailbox is a privacy risk; storing only what the campaign needs keeps it proportionate under UK GDPR.
- A reply is logged as "conversation held" automatically, then a person records what it means. Why: the engagement is recorded at once and the follow-ups stop, but only a person can tell "interested" from a polite no.
- Rules out: sending as another member, sending a draft without the ready step, and follow-ups after a reply.

## 4 December 2026 (Pending messages)

- Drafts stay in `docs/drafts` as the source of truth and are loaded into the CRM, not written there. Why: the repository keeps the reasoning, sources and history; the CRM is where the team works the queue. Edits made in the CRM are kept and never overwritten by a deploy.
- The CRM does not send email. The team sends from their own mailbox and marks it sent. Why: a note to a chief executive must come from a named person's address, and the campaign has no sending domain set up. It also keeps a human check on every message before it goes.
- A message with unfilled brackets cannot be marked ready or sent. Why: a "[Name]" reaching a chief executive costs the relationship; the control is cheap.
- Marking sent drives the follow-up sequence in `docs/drafts/follow-ups.md` automatically, and a logged reply stops it. Why: the sequence only works if nobody has to remember it, and nothing is worse than a chaser after a reply.
- Rules out: deleting a sent message, editing what was sent, and letters chased on the email cadence.

## 4 December 2026 (follow-ups)

- Every follow-up adds one new thing: a signatory first, then a second line in the fund's own words, then a relevant development. No "just checking in".
- Two contacts to the chief executive, then switch to the working-level contact and close the loop with a revisit date. Why: a third chase to a chief executive loses the fund; the person who does the work usually wins it.
- Silence is not a decline: the CRM stage stays "contacted" with a revisit date; only a clear no is "Declined".
- Japan and Korea get 15 working days between contacts and letters; GIC and NBIM get one follow-up only.
- Allianz: one chase to Thallinger on 15 December, none after 23 December; from 12 January a fresh note to Tomas Kunzmann, not framed as a follow-up.
- If UN DESA has not introduced by 15 January 2027, tier 1 goes direct and UN DESA is told the same day.

## 4 December 2026 (tier 3 notes)

- Tier 3 notes are modular: a fund-specific opening in its own words, a common core identical across funds, and a fund-specific close. Why: cold notes survive only on the recipient's own words, and funds that compare notes should find the same request and figures.
- Three waves from 1 February 2027: UK first (survey country, strongest fit, shared regulator), then North America and Europe, then Asia-Pacific and Brazil (translations, formal letters).
- Caisse des Depots and FRR get one note to Olivier Sichel asking for two signatures.
- NBIM is offered an alternative: its own letter to the IFRS Foundation supporting the survey. GIC is asked for its view, not a signature.
- Pools are asked for advice on whether they can sign, not assumed to sign for partner funds.

## 4 December 2026 (sign-in)

- After the outage: a schema change goes to production straight after its preview, until preview deployments get their own Neon branch. Why: preview and production share one database, so a preview upgrade is a production upgrade.

- Neon Auth, already provisioned with the database, over a separate provider. Why: no new vendor, users sit in the same Neon project, and no client library is needed.
- Same-origin proxy (`/api/auth/*` to Neon Auth) rather than the browser calling Neon Auth directly. Why: a cross-site session cookie is blocked by Safari and increasingly by Chrome; a first-party cookie is not.
- The API trusts only a signed token checked against Neon Auth's public keys, never a user id from the browser. Why: the verifier and legal controls are worthless if anyone can claim to be someone else.
- Neon account does not equal access. Access needs a verified email that an admin has put on the team, bound to one Neon account on first sign-in. Why: Neon sign-up is open; without the binding, anyone who registers a teammate's address first walks in.
- Email verification is required by the app, whatever the Neon setting. Why: an unverified email proves nothing about who is signing in.
- First admin by first verified sign-in while no admin exists, not by an email in Vercel settings. Why: keeps the founder's address out of third-party configuration. The cost is a short window after deploy; the founder closes it by signing in first.
- Admin-only actions are those that change who has access, move data in or out in bulk, delete records, or make a public claim (milestone done, regulator raised). Day-to-day logging stays open to every member.
- Fail closed on Vercel: no Neon Auth configuration means no data, not open access.


## 4 December 2026 (tier 2 notes)

- Tier 2 goes direct from 19 January 2027, after the tier 1 deadline, so each note can name tier 1 signatories. Do not hold past end of January.
- For funds outside the eight survey countries (GPIF, AP7, La Caisse), the gap is the argument: their own investors have not been asked. Never imply a country was surveyed when it was not.
- La Caisse: the ask takes no position on materiality. If it says it only wants financially material information, the survey will show that.
- GPIF: letter as well as email, Japanese translation offered, 30 minutes; route through the ISSB Investor Advisory Group if anyone can introduce.

## 4 December 2026 (Ekvall note)

- Lead with consistency, not principle: AP4's policy already advocates "transparent and suitable reporting" from "all pertinent parties" and commits it to influencing policymakers. The request applies AP4's own policy to the accounts.
- Same sequencing as Aviva, CalPERS and ABP: follow-up to a UN DESA introduction, or direct if none by 15 January 2027.
- The wider Swedish route (AP2, AP3, AP7) is raised on a call only. The reported procurement fine is not mentioned; it is a reason to keep the ask to evidence.

## 4 December 2026 (ABP notes)

- No note to Wuijster as APG: he left on 1 March 2026. The target was always ABP, so the main note goes to Harmen van Wijnen with a handover to Herman Bril. Wuijster gets a short advice note at Anthos, because he held APG's GISD seat and knows the people. Anthos is not asked to sign.
- ABP is pitched on risk and return, its own second sentence ("stand a greater risk"), not on values. Why: 2026 commentary reads Bril's arrival as a turn towards returns.
- Ask UN DESA whether it knows Bril from his UN Joint Staff Pension Fund years: possibly a warmer route than the chair.

## 4 December 2026 (Frost note)

- Same sequencing as Aviva: follow-up to the UN DESA introduction, or direct if none by 15 January 2027.
- Lead with her July 2026 SEC letter: weaker disclosure shifts "the financial burden directly onto investors". Unpriced harm is the same shift, one level down. Why: it is her signed position, fully read, and in fiduciary language that survives US anti-ESG politics.
- The 2015 IASB letter is cited as a fact only, because it could not be read. The 2020 "too much of a U.S.-focus" line is held for the call until verified.
- Ask her for the handover to her own staff; do not go around her to the named contact.

## 4 December 2026 (Blanc note)

- The Blanc note waits behind the UN DESA introduction. It becomes the follow-up if UN DESA introduces us, or goes direct if there is no introduction by 15 January 2027. Why: there is no deadline at Aviva, unlike Allianz, and two unconnected approaches to one chief executive look disorganised.
- Lead with her BBC warning on uninsurable homes and Aviva's own flood research: a cost created by one party, carried by others, absent from the creator's accounts. Leave out the 115,000 homes figure because the Government disputes it.
- The Transition Plan Taskforce is framed as proof that market information can be specified; the survey asks the same question one level earlier.
- Aviva plc signs, not Aviva Investors. Asking her to raise the survey with the FCA or the UK Endorsement Board happens on a call only.

## 4 December 2026 (hosting and database)

- Host on Vercel with Neon Postgres, London region for both. Founder set up Neon inside Vercel. Chosen over SQLite on a persistent disk because Neon Auth is already provisioned, which gives named sign-in for the verifier and legal controls.
- Driver: `pg` over the pooled connection, not the Neon HTTP driver. Why: real transactions are needed for the stage, history and task writes.
- Tests and local runs use PGlite, not a second SQLite path. Why: one SQL dialect, so a test that passes is evidence the production query works.
- Timestamps stay as UTC text in the same format as before. Why: no change to the API, the front end or the date logic; moving to timestamptz is a later, separate change.
- The zero-dependency rule ends here: `pg` at runtime, PGlite for development. Accepted because a Postgres client is not something to hand-write.
- Each Vercel build loads reference data into an empty database, never demo records. Why: the live database starts with the campaign's research and nothing fictional.
- Anchor research flows to the live database only for untouched entries. Why: research keeps improving the long list, but once someone owns or contacts an organisation, the record is theirs.
- Schema version 4 is the first Postgres schema. SQLite versions 1 to 3 held only demo and reference data, which the seed recreates, so no data migration from SQLite is needed.

## 4 December 2026 (Thallinger note)

- Approach Thallinger directly in December, in parallel with the UN DESA route to Bate, not instead of it. Why: he is the only senior Allianz voice on record and leaves on 31 December; waiting for a chief executive introduction loses him.
- Open with his own verified Die Zeit words. The unverified 2025 post is not used.
- One ask: 20 minutes before year end. The real aims are internal sponsorship of the signature and a named handover (Kunzmann or Subran); his post-departure voice is raised only on a call.
- No mention of paragraph 1.3. The first ask is evidence.

## 4 December 2026 (UN DESA request)

- Ask UN DESA for introductions, not endorsement, and keep the paragraph 1.3 amendment out of the notes. Why: a UN body can back research into user needs far more easily than a standards change, and a first ask about evidence lowers the bar for each chief executive.
- Anchor the request in GISD's own 2020 recommendation (G20 to call on the IASB and FASB to integrate sustainability into accounting standards), so it reads as the Alliance's next step rather than ours.
- Double opt-in: forwardable notes under 150 words, so UN DESA writes nothing itself.

## 4 December 2026 (anchor list)

- Anchor long list is tiered before it is scored: current GISD asset owners first, former GISD asset owners second, because access through UN DESA outweighs fit on paper. Founder's instruction.
- ABP is the target, not APG: APG holds the GISD seat but manages ABP's money; only the asset owner can sign as one.
- Allianz and Aviva count as asset owners (insurance balance sheets) and also feed the insurer workstream.
- ISSB Investor Advisory Group membership scores access 3, the same as former GISD, because it is a direct channel into the IFRS Foundation.
- Score = 2 x fit + access + jurisdiction weight. Fit counts double because a signature from an owner with no public stance on externalities will not persuade the IASB.

## 4 December 2026 (later)

- Ipsos remains the research partner for any rerun or expansion, whoever commissions it. Why: continuity of method makes every new wave comparable with the first.
- Fallback route: if regulators do not pick up the survey, expand it country by country with Ipsos, self-funded by countries or partners. Run a second wave in parallel now rather than waiting, because new country data strengthens the ask and the fallback is already moving if the answer is no. Decision point 31 December 2027.
- GISD Alliance is approached through UN DESA, which sits on the steering group, before any cold approach to members.
- With no anchor asset owners, the first job is a ranked long list of 30, not outreach.

## 4 December 2026

- The headline ask is the survey request, not the paragraph 1.3 amendment. Why: asking for evidence is a low-cost yes for investors anxious about transition; it builds the signatory base; it targets the Board's own paragraph 1.8 test. Rules out leading investor conversations with the full amendment.
- The IFRS Foundation is the commissioner, IOSCO the supporter. The Financial Stability Board is approached as a supporter only. Why: one owner of paragraph 1.8, one clear ask.
- Investor targets: 25 signatories and $2,000bn by 31 March 2027, ahead of the Request for Information. Replaces the earlier $1,000bn investor letter. Targets are working numbers for the founder to confirm.
- Investor networks are recorded as stakeholders (segment Investor network) with no fabricated activity.
- Trueblood: frame as the report's own admission that user needs were unknown, not as an attack on the nine men. Use "elite", not "middle class": the members were the profession's senior figures.
- Survey: lead with the 70% information finding, not the 35% expectation finding. Use the eight-country limit as the reason for the broader survey.
- Legal route: a regulator is marked as put on notice only where a final opinion concludes a breach is arguable (enforced in the API). Audit regulators are the sharper target.
- Knowledge is kept in the repository (`CLAUDE.md`, `docs/context/`, `CHANGELOG.md`), updated in every commit.

## Earlier

- The campaign is built around one goal (paragraph 1.3) with seven workstreams and one stage ladder, after the founder said the first build was over-focused on voluntary business action.
- "Acted" requires evidence and verification by someone other than the owner. Milestones close only with evidence.
- A weekly watch agent tracks IFRS and IOSCO developments rather than relying on memory.

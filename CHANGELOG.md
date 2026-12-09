# Changelog

Newest first. Each entry says what changed and why. Context and reasoning live in `docs/context/`.

## 0.21.1 (9 December 2026): SVI's agent build programme on the to-do list

Content only; no code or schema change.

- `docs/context/08-todo.md` gains an "Agent build" section: SVI's three agents (monitoring, jurisdiction pack generator, civil society stack) with their test plans, the build items for each, and the workflow steps the CRM should carry. One founder decision added: where each agent runs.
- The "app development" pages in Notion (Mobile App Launch, Website Redesign, Define MVP feature scope) were checked again and are Notion's sample template, not campaign work; recorded so nobody chases them.
- The merge item is ticked: PR #12 is in production.

## 0.21.0 (8 December 2026): Australian stakeholders from Notion, second pass, link map

Release to production to load the stakeholders; no schema change.

- The 65 Australian organisations from SVI's Notion are now CRM stakeholders (jurisdiction Australia, stage Identified, no owner). They load on every deploy from `src/notion-stakeholders.js`, built from the mirror by `npm run build:notion`: new names are added, entries nobody has worked are refreshed, anything the team has touched is left alone. Influence follows Notion's tier. Notes hold Notion's type, tier, area of work, campaigns, notes, a public role-holder where named, any correction found on 8 December 2026, and the link to the Notion row.
- Three new stakeholder segments: Professional accounting body, Governance, legal or industry body, and Think tank or policy institute, each with its own ask.
- Second pass over Notion and the founder's other sources: the three Australian Word documents and the one Notion comment thread are now mirrored; nothing else was missed. Facts checked against primary sources, with corrections in `02-evidence.md`: Australia has no true and fair override, the IFRIC net zero summary, SEBI and ASIC chairs, External Reporting Australia's Act, the XRB and ANC ratings.
- `docs/context/07-notion.md` lists six conflicts between Notion and the CRM that need a decision. New `docs/context/08-todo.md` is the master to-do list; the assistant reads both.
- Notion page "CRM link map and to-do list" under True & Fair links every Notion page to its repository mirror and CRM screen, lists the corrections and carries the to-do list.

## 0.20.5 (8 December 2026): Notion mirrored in the repository

- The True & Fair space in SVI's Notion is mirrored into `docs/notion/`: the Campaign Plan (strategy, documents A to D, workflows, key reference material, agent briefs, monitoring agent spec, 10 monitoring alerts), 27 jurisdiction pages with their ratings table, 65 Australian stakeholders, the to-do list, SVI's outstanding questions and the one meeting record. Text verbatim except emojis removed and em dashes replaced.
- New context file `docs/context/07-notion.md`: how SVI's regulator route fits the investor survey ask, the jurisdiction comparison against the CRM's legal route, Australia's position, and five conflicts found (Document B marked blocked although the survey is out; two definitions of the rating scale; stale regulator heads; a blank meeting record; unactioned alerts).
- The campaign assistant now reads `07-notion.md` as part of its context.
- Open questions, decisions and the instructions log updated from the pull. No app behaviour changed.
## 0.20.4 (8 December 2026): password reset tested live; expiry corrected

- Password reset tested on the live site (trueandfair.vercel.app) on 8 December 2026. A reset code requested for the founder's address arrived in 26 seconds from Neon Auth, a wrong code was refused ("Invalid OTP") and the real code was accepted. No password was changed. A request for an address with no account got the same answer, so the screen does not reveal who has an account.
- Corrected: codes expire after 10 minutes, not 15. The sign-in screen, the admin's Send password reset box and the How to guide now say 10.

## 0.20.3 (8 December 2026): the whole menu fits a desktop screen again

- Fixed: adding My profile (0.20.0) pushed Import and export, and Working as, below the bottom of a 1440 by 900 desktop screen, so they could only be reached by scrolling the sidebar. Spacing in the sidebar is tightened so all 19 screens and Working as fit. Phones are unchanged.
- New browser test: on desktop, the last menu link and Working as must sit inside a 900-pixel-high screen. The next screen added to the menu fails the test until the menu still fits.
## 0.20.2 (8 December 2026): faster phone browser test

- The phone browser test ran every screen in about 144 seconds, slow enough to time out under load (it failed once on 5 December and passed on rerun). Now about 34 seconds; the whole browser suite falls from about 170 to 74 seconds.
- Cause: the swipe helper sized its finger moves from the total distance, not one swipe, so a 2000px scroll back to the top was 5 swipes of 34 moves each, on every screen.
- Fix, in `test/e2e.test.js` only: moves sized per swipe (120px each); scroll back up only as far as the page went down, plus a margin; swipes start near the edge the finger moves away from, with room checked only on the side it moves to, so each scroll is one swipe. The assertions are unchanged: every screen still has to scroll down by a real finger drag and come back to exactly the top.


## 0.20.1 (8 December 2026): the team's Notion workspace in the record

- New context file `docs/context/07-notion-workspace.md`: the Notion "True & Fair" workspace read through the connector. Strategy (three asks to regulators, accounting integrity frame), the four document templates, workflows and agents, the 1 to 4 rating scale with all 27 jurisdictions, Australia in detail, and where it conflicts with this record.
- Evidence: the Bompas KC opinion, the true and fair override, the Hutley SC opinion and the SVI practitioner guide, all marked unverified.
- Open questions: eleven gaps found in Notion (tier 1 over its own cap, Document B marked stale, unchecked ratings, unreviewed alerts, coalition names).
- The assistant now reads the Notion summary with the other context files.

## 0.20.0 (5 December 2026): team access record, password resets and own profile

Schema version 12 (additive; version 11 upgrades in place). Release to production before any preview: previews do not upgrade the shared database.

- Last signed in and last active for every member. The Team screen has an Access table (status, last signed in, last active, number of sign-ins) and each card says when the person last signed in. A request after 30 minutes of quiet counts as a new visit and is logged as a sign-in; ordinary requests write nothing. Team pulse flags "Never signed in" and "Not seen for 30 days" where sign-in is on.
- Access log (new table `member_events`): sign-ins with IP address and device, first sign-ins and guest joins, refused sign-ins with the reason (inactive, guest access ended, email linked to another account), sign-outs, password reset codes sent by an admin, resets requested and completed from the sign-in screen, password changes, profile edits, members added, and every admin change to a membership in words ("role Analyst to Lead; admin rights granted") with the admin who made it. Admins see the whole log on the Team screen and each member's on their page; a member sees their own; nobody else sees anyone's. IP and device are blanked after 12 months; the event stays.
- Password reset. Sign-in screen: "Forgot your password?" sends a code (Neon Auth Email OTP) and "Set a new password" takes the code and a new password, then signs in. Admins: "Send password reset" on a member's page emails them a code. Nobody, admin included, sees or sets another person's password. Two clicks within two minutes are refused.
- My profile (`#/profile`, in the menu and beside Sign out). Each member edits their own name, phone, location and a short note on what they do on the campaign, changes their password (with "Sign out my other devices") and reads their own sign-in record. Email, role, focus, target, admin rights and access stay admin-only, enforced in the API. Guests never see phone or email.
- Member pages show the profile, last signed in, last active and sign-in count; Edit and Send password reset show to admins only.
- Browser tests now cover the member page and My profile on phone and desktop (21 screens).
- My profile is in the menu under Delivery, after Team, with its own screen guide; How to has three new guides: reset a password, change your profile or password, and check who has signed in.

## 0.19.0 (5 December 2026): click-through demos for three tasks

- Click-through demos for the three tasks where people get stuck: Prepare and send a letter, Move a stakeholder to Acted, and Log a meeting. Each step outlines the real control on the real screen, says what it does and why, and moves on when you press it or press Next. On a phone the explanation docks at the bottom of the screen.
- The demo never presses anything for you. Nothing is sent, moved or logged unless you do it yourself, so a demo can be run on a live record safely.
- Start a demo from the Click-through demos card at the top of How to, Show me on the three task guides, or the screen guide on Pending messages, Stakeholders and Meetings. End it with End demo or Escape. It carries on across screens and pop-up forms.
- Where a step does not apply it is skipped (no bracketed fields left, no action items). Where the screen has nothing to work on it says so: nothing due today points you to Upcoming; no meetings yet points you to Add notes; a stakeholder already at Acted shows its evidence card.
- Pop-up forms on desktop now stay within the screen with Save or Close always visible at the bottom, as on phones.
- Fixed: the bar at the top of each screen (0.18.0) could fail to draw on the very first screen after loading, showing "Something went wrong". The browser tests now fail any screen that shows that message.
- Browser tests run all three demos from start to finish on phone and desktop, and check that each step finds its control and keeps its explanation on screen.

## 0.18.0 (5 December 2026): grouped menu and a How to helper

- The sidebar is in seven groups by job: Start here (Overview, How to), The case (Playbook, Survey and evidence, Legal route), The route (Milestones, Jurisdictions, Pipeline), Relationships (Stakeholders, Engagement log, Meetings), Outreach (Pending messages, Replies), Delivery (Follow-ups, Projects, Team), Library and data (Notion, Import and export). Hover a screen or a group heading for what it is for.
- The route screen is listed as Milestones in the menu, under the group The route.
- Every screen opens with a slim bar showing where it sits (for example "Relationships / Stakeholders") and How this screen works. The guide says what the screen is for, when to use it, how to work it, and the rules the CRM enforces there, with links to the task guides for that screen. On a keyboard, press ? for the same guide.
- New How to screen (`#/help`): 16 task guides (add a stakeholder, log a call, move to Acted, send a letter, deal with a reply, get meeting notes in, close a milestone, track a regulator, use the assistant and more), searchable in plain words; a first-week plan; a daily routine; and a map of every screen by group. Links of the form `#/help?guide=send` open one guide.
- On phones the screen guide opens at its top, not scrolled to its last link.
- The Projects guide includes the 0.17.0 rules: Stuck needs a named blocker, filters apply to every view, deleting an item with history is admin only.
- Menu and guides come from one file, `public/help.js`.
- Browser tests cover the How to screen on phone and desktop, the seven groups, the bar and guide on a screen, the ? key, and search.

## 0.17.0 (5 December 2026): Projects, sharper controls, filters and a visual pass

No schema change; works on schema version 11.

- Visuals. Status and group colours keep Monday's meanings (grey, amber, red, green) in deeper tones that sit with the navy, brass and paper of the rest of the CRM. Priority is a tinted chip rather than a solid block, so status leads the eye.
- Board cards show % done, the status bar, counts and the owner. Totals across boards are coloured tiles that stay two by two on a phone. My work is a list that reads on a phone, not a cramped table.
- Main table: stakeholder as a one-line chip, updates as a count badge.
- Timeline: bars coloured by status, overdue bars ringed in red, months labelled in full (Dec 2026), today marked and labelled, and a key.
- Dashboard: a progress headline (% done and the status bar), status cards with a coloured top edge; empty groups left out.
- Item panel: details on the left, updates and activity on the right on wide screens. Each update shows its author's initials; logged changes read one per line with dates as "3 Dec 2026".

- Stuck needs a blocker. Setting an item to Stuck asks what is blocking it, and the reason goes into the item's updates. The API refuses Stuck without one, from the screens and the assistant alike.
- Full activity log. Every change to owner, due date, priority, group or name now writes a line to the item's updates, with who made it, not only status changes. Notes edits log nothing.
- Deleting an item with a history (any update) is admin only. Everyone else marks it done. A fresh item with no history can still be deleted by anyone, to clear typos.
- Board filters: search (name, notes, stakeholder, owner), person (Me, Unassigned or a member), status (including Overdue) and Hide done. They apply to all four views and hold while you work on the board; "Showing N of M items" says when a filter is on.
- Phones: board tables scroll sideways instead of squeezing the item column to nothing (the general phone table rule had overridden the board table's width).
- My work is grouped by when items are due: Overdue, Today, This week, Next week, Later, No date, with weeks ending Sunday. Previously a flat list cut at 12.
## 0.16.1 (4 December 2026): scrolling fixed; browser tests on phone and desktop as standard

- Fixed: on phones the assistant conversation grew taller than the screen instead of scrolling, so you could not scroll up to earlier messages and the top ran off screen. The conversation now scrolls up and down inside its box on phone and desktop, with the text box fixed at the bottom.
- Fixed: the phone menu now closes the moment you tap a link.
- New standard test suite in a real browser, on a phone and a desktop, run with every `npm test`:
  - every one of the 19 screens fits the width and has no script errors;
  - every long screen scrolls down and back up, by finger swipe on the phone and mouse wheel on desktop;
  - the assistant reply appears inside the conversation, never over the text box, is formatted, and the conversation scrolls to the first message and back to the last;
  - the page scrolls again once the assistant is closed;
  - the phone menu reaches its last link, navigates and closes;
  - pop-up forms keep Save on screen; desktop keeps the sidebar and the bar beside it.
## 0.16.0 (4 December 2026): meeting notes in one register, and our own notetaker

- New Meetings screen (`#/meetings`). Notes from Fireflies, Granola, Zoom, Microsoft Teams and Google Meet, from any other tool through a webhook (Otter, Fathom, tl;dv, Zapier, Make), and pasted notes, land in one register: title, date, attendees, summary, action items, transcript and a link back to the tool.
- Only campaign meetings are kept: an attendee who is a campaign contact or from a stakeholder's domain, a stakeholder named in the title, or a campaign keyword. Client and internal meetings are read during sync and never stored.
- Each meeting is linked to its stakeholders automatically, with the reason shown; link or remove by hand. Review it, then log it to the engagement log with an outcome (one entry per stakeholder, dated the day of the meeting, same stage rules as Log engagement) and tick action items to make follow-ups. Engagement entries and follow-ups link back to the meeting; the stakeholder record has a Meetings card.
- Our own notetaker. Record a meeting: the browser transcribes live (Chrome, Edge) and Claude writes the summary and action items. Send the notetaker bot: it joins a Zoom, Teams or Google Meet call as "True and Fair notetaker" (Recall.ai), and the notes are written when the call ends.
- Each member links their own tools on the screen. Admin set-up for Zoom, Google and the bot is on the same screen; Teams uses the Microsoft 365 app. Steps in `docs/meetings-setup.md`. Keys never leave the server; the webhook key is stored only as a hash.
- Linked tools sync daily (`/api/meetings/cron`, 06:47 UTC).
- The assistant can read meetings, add notes, link stakeholders, log a meeting and create follow-ups from it. It cannot link tools or send the bot.
- Schema version 11: `meetings`, `meeting_stakeholders`, `meeting_links`, `meeting_bots`, `meeting_oauth_states`, and `meeting_id` on activities and tasks. Versions 4 to 10 upgrade in place.
- Guests cannot open meetings, link tools or add notes: transcripts and attendee lists are free text that cannot be redacted, the same reason the inbox and Notion library are closed to them.
- On phones the Meetings forms stack in one column, under the 0.15.1 phone layout.
- Built from each vendor's documentation and tested against stand-ins (16 new tests). Not yet tested against live accounts: see `docs/context/04-open-questions.md`.

## 0.15.2 (4 December 2026): assistant replies show in the conversation

- Fixed: replies from the assistant did not appear in the conversation. Each reply was tagged with the same style name as the bar itself, so it was drawn fixed to the bottom of the screen, on top of the text box, instead of in the conversation. Replies now sit in the conversation on phone and desktop.
- Replies are formatted: headings, bold, bullet and numbered lists, quotes and clickable links. Tool use shows as small progress lines ("Reading CRM", "Searching the web") above the answer.
- A typing indicator shows while the assistant works; the conversation scrolls to the latest line as the reply streams in.
- Your messages and the assistant's are clearly told apart, on a shaded conversation background.

## 0.15.1 (4 December 2026): works on phones

- Fixed the fault behind "looks crap on mobile": on narrow screens one wide table or chart widened the whole page (up to 1,400 pixels on a 390-pixel phone), so the browser zoomed everything out. The page now stays the width of the phone on all 18 screens; wide tables scroll sideways inside their card.
- Phones get a slim top bar with a Menu button. The 16 screens open as a full-height list and the menu closes when you pick one. Desktop keeps the sidebar.
- The assistant bar sits at the bottom of the phone. Tapping it opens the conversation full screen, sized to stay above the on-screen keyboard. On desktop, Space still opens it.
- Fields and buttons are at least 44 pixels high, and fields use 16-point text so iPhones do not zoom in when you tap one.
- Forms in pop-ups fit the screen, with Cancel and Save always visible at the bottom.
- Tidied for small screens: stats strips in two columns, stage stepper as a three-column grid, screen tabs as a sideways strip, the legal chain in one column, toasts full width.

## 0.15.0 (4 December 2026): Projects, Monday-style boards in the CRM

- New Projects screen. Boards made of coloured groups and items, each item with owner, status (Not started, Working on it, Stuck, Done), priority (Low to Critical), start and due dates, a linked stakeholder, notes and an update thread. Edit in place in the main table; type in "+ Add item" to add.
- Four views of every board: Main table, Kanban (drag cards between statuses), Timeline (bars by group, today marked) and Dashboard (status counts, progress by group, workload by owner, overdue and stuck).
- Projects home: My work (every open item assigned to you across boards) and totals across all boards.
- Works with the CRM. An item can link to a stakeholder, a follow-up, an outreach message and a milestone, chosen on the item.
  - Stakeholder pages and outreach messages show their Project items, and "Add to a board" there creates an item already linked.
  - Follow-ups show which board they are on. Marking an item done closes its follow-up and reopening the item reopens it; ticking the follow-up closes the item, with a line in its updates.
  - Milestones on The route show how many project items work towards them and how many are done. A board never closes a milestone: that still needs an evidence link.
- Templates: a blank board (This week, Next, Done) or the survey request campaign plan, built from the eight plan steps in the playbook with no owners, dates or statuses invented.
- Status changes write an entry to the item's updates.
- Everything lives in the CRM database. No outside service: a monday.com mirror was built and then removed on the founder's instruction before release.
- Archiving a board is admin only.
- The assistant can read boards and add or update items and post updates. It cannot delete items or archive boards.
- Schema version 10: `boards`, `board_groups`, `board_items`, `board_updates`. Version 4 to 9 databases upgrade in place. (Built as version 9 on a branch; renumbered on merge because production had already used 9 for guest access.)

## 0.14.1 (4 December 2026): guests cannot see contact details

- Guests (open sign-up, not kept on by an admin) get every response with contact details blanked: email, phone and mailbox fields, for investor contacts and the team alike. Contact records show only name, role, decision maker and opted out; contact notes are hidden.
- Guests cannot add or change contacts, cannot open the inbox, cannot download files, and cannot read the team Notion library, in the app or through the assistant. The assistant reads the CRM as the guest, so it sees the same blanked records.
- Ticking "Keep on the team" makes a guest a full member and the details show again. Admins are never guests.

## 0.14.0 (4 December 2026): open sign-up for two weeks

- Until 23:59 UTC on 18 December 2026, anyone with a verified email can sign in. They join as a guest (role "Guest (open sign-up)"), never as admin, and their access ends at the same moment. After that the rule returns to team members only.
- Email verification is still required. Guests cannot do admin-only actions (team, import, export, deletes, closing milestones, raising regulators).
- To keep a guest after the window, an admin ticks "Keep on the team" on their Team record. To close sign-up early, set `OPEN_SIGNUP_UNTIL` to an empty value in Vercel and redeploy.
- The sign-in screen says sign-up is open and until when. `/api/health` reports `open_signup_until`.
- Schema version 9: `team_members.access_until`.

## 0.13.0 (4 December 2026): members link their own Notion; pull it into the CRM

- Released with 0.12.0 through PR #2 into the production branch, after a clean-install test run (56 pass). Production upgraded to schema version 8; health reports the assistant on; Notion and assistant endpoints refuse unsigned requests. The PR's Vercel preview failed by design: previews may not upgrade the shared database.

- New Notion screen. Each member links their own Notion inside the CRM. Nothing is set up in Vercel; `NOTION_TOKEN` and `NOTION_PARENT_PAGE_ID` are gone.
- Two ways to link. Connect Notion: the member clicks, picks pages on Notion's own screen, and comes back linked. It needs a one-off admin set-up on the same screen (the campaign's public Notion integration: client ID and secret, stored in the database). Integration secret: works with no admin set-up; the member pastes an internal integration secret, checked with Notion before it is saved.
- Sync now pulls every page the member's link can see into the team's Notion library, with database properties (status, dates, people) as text. Only new and changed pages are read, 25 per request, and the screen repeats until it is up to date. Syncing starts straight after linking.
- The library is searchable on the screen and by the assistant for every member. Live Notion tools (search, read, create, append) use the asking member's own link, so pages are created in their name and only where they have access.
- Tokens and the client secret never leave the server. OAuth uses a one-time state that expires after 15 minutes; expired OAuth tokens are refreshed when Notion provides a refresh token. Unlinking removes the token at once; pages already pulled in stay in the library.
- Schema version 8: `app_settings`, `notion_links`, `notion_oauth_states`, `notion_pages`. Version 4 to 7 databases upgrade in place.
- Fixed before release: the Notion screen failed when opened directly, because two helpers were defined after the app started.

## 0.12.0 (4 December 2026): campaign assistant, research agent and Notion connector

- A bar fixed to the bottom of every screen. Press Space anywhere outside a field to open it; Escape closes it; Enter sends, Shift+Enter for a new line. The conversation stays in that browser tab and Clear wipes it.
- Two modes. Ask: quick answers, updates and drafts. Research: deeper work that searches and reads the web, checks names, dates, figures and quotes against sources, links each fact, and compares the findings with our context files.
- It answers from the context files (`docs/context/01, 02, 03, 04, 06`), the playbook and a live CRM snapshot. `npm run build:assistant` rebuilds `src/assistant-context.js` from the context files; the test suite fails if the two drift.
- Reads the CRM: any screen's data except exports and individual team records (they carry check-ins).
- Writes the CRM, as the signed-in member, through the same API and controls as the screens: stakeholders, stage moves, contacts, engagement log, follow-ups, outreach drafts, jurisdictions. It cannot delete, send or mark sent, mark a message ready, move anyone to acted, change legal reviews or milestones, import, or change the team. Those stay with a person.
- Notion connector: search, read, create pages and append to pages the integration has been shared with. Needs `NOTION_TOKEN`; `NOTION_PARENT_PAGE_ID` sets where new pages go by default. Without the token the Notion tools are switched off and the assistant says so.
- Tool activity shows in the reply in [square brackets], so the member sees every read and write as it happens.
- Runs on Claude Opus 5.5 through the Anthropic API (`ANTHROPIC_API_KEY`), with server-side fallback on a refused request. Without the key the bar shows and explains that an admin must set it.
- `/api/health` now reports `assistant` and `notion`.

## 0.11.0 (4 December 2026): messaging in and out of the app

- Merged into `main` through PR #1, after a clean-install test run (42 pass) and a production smoke test.

- Send now: a message marked ready goes from the signed-in member's own Microsoft 365 mailbox (Microsoft Graph). Follow-ups 1 and 2 go as replies on the original thread. On success the engagement is logged, the stakeholder moves to contacted and the next follow-up is drafted, carrying the address and attachments forward.
- Each message has To, Cc and attachments. A message that says something is attached cannot be sent without one. Opted-out contacts are refused. A send is claimed first so it cannot go twice; a failure returns the message to ready with the reason.
- Replies screen: replies are picked up from team inboxes daily, on demand, or within a minute with change notifications. Only campaign threads and known campaign addresses are kept. A real reply is logged as an inbound conversation and stops the follow-ups; out-of-office replies are marked automatic and change nothing. Each reply can be classified (interested moves to engaged, agreed to committed) and answered on the same thread.
- Attachments library on the Pending messages screen: admins add the request and survey summary once (PDF, Office or image, 3 MB each).
- Mark sent stays for letters, LinkedIn and anything sent outside the app.
- Off until Microsoft 365 is connected: see `docs/mail-setup.md`. No new dependency.
- Schema version 7: address, thread and attachment columns on messages; `documents`, `inbound_messages`, `mail_mailboxes`. Versions 4 to 6 upgrade in place.


- New screen, Pending messages (`#/outreach`): every drafted outbound message in one queue, grouped by send date and wave, with tabs for due now, upcoming, sent, cancelled and all. 32 messages loaded: the UN DESA introduction request, the tier 1 and tier 2 notes, the Kunzmann note for January, and the 20 tier 3 notes.
- Each message shows the bracketed fields still to fill. A message cannot be marked ready or sent while any remain.
- Mark sent (after sending it from your own mailbox) logs the engagement, moves the stakeholder from identified to contacted, sets a follow-up task and drafts the next follow-up on the same thread, using the fund's prepared lines where there are any. Three follow-ups, then a task to park. Formal institutions (GPIF, Pension Fund Association, NPS) run on 21 days; GIC and NBIM get one follow-up only.
- Logging any reply against a stakeholder cancels its pending follow-ups the same day.
- Sent messages are read-only apart from notes, and cannot be deleted. Drafts loaded from `docs/drafts` are cancelled, not deleted.
- Source of truth stays in `docs/drafts`. `npm run build:outreach` rebuilds `src/outreach-data.js`; the test suite fails if the two drift. Each deploy adds new drafts and refreshes drafts nobody has touched; anything edited, marked ready, sent or cancelled in the CRM is left alone.
- Schema version 6: `outreach_messages`. Version 4 and 5 databases upgrade in place.

## 0.9.3 (4 December 2026): previews cannot upgrade the shared database

- A preview deployment refuses to upgrade an existing database and its build fails instead. Why: preview and production share one Neon database, and a preview upgrade took production down for six minutes earlier today. Set `ALLOW_PREVIEW_MIGRATIONS=1` on Preview once Neon preview branches are on.
- Sign-in still needs `https://trueandfair.vercel.app` on Neon Auth's trusted domains. Confirmed by test: Neon Auth answers INVALID_ORIGIN for the production origin and accepts localhost. Presenting a localhost origin from the proxy was considered and rejected as getting around Neon's control; adding the domain through the Neon API was declined (no API key). It stays a console step.

## 0.9.2 (4 December 2026): follow-up notes

- Draft in `docs/drafts/follow-ups.md`: follow-up sequence for non-responders across all three tiers. Three contacts 10 working days apart, each adding one new thing; the third goes to the working-level contact and closes the loop. Exceptions for formal institutions, GIC and NBIM, UN DESA introductions, and Allianz after Thallinger leaves.
- Second verified lines prepared for each tier 1 and tier 2 fund; tier 3 follow-ups lean on signatories and the country point.

## 0.9.1 (4 December 2026): tier 3 notes

- Draft in `docs/drafts/tier3-notes.md`: 20 notes for the 21 tier 3 asset owners (Caisse des Depots and FRR share one decision-maker), in three waves from 1 February 2027. Each note opens with the fund's own verified words, then a common core.
- Corrections from research: BCI's chief executive is Gordon Fyfe; the NYC "universal owners" quote was not found and is replaced by the Comptroller's July 2026 SEC letter; NZ Super quote updated to the current chief executive's September 2026 keynote; CalSTRS quote sourced to its investment policy.
- All 21 tier 3 anchor entries carry the addressee in post and tone cautions.

## 0.9.0 (4 December 2026): sign-in with Neon Auth

- Named sign-in through Neon Auth (Managed Better Auth): email and password, with an emailed code to verify the address. The browser only talks to this app; `/api/auth/*` is forwarded to Neon Auth, so the session cookie is first-party.
- Every API call carries a short-lived token (15 minutes) that the server checks against Neon Auth's public keys. `/api/health` stays open and reports whether sign-in is on.
- Access is for the team only. A Neon account gets in only when its verified email matches an active team member. On first sign-in the member is bound to that account; a second account using the same email is refused. Deactivating a member cuts access on their next request.
- First admin: while no active admin exists, the first verified sign-in becomes admin. Sign in straight after this deploy.
- Who did it comes from the sign-in, not the form: engagement logs, stage moves, follow-ups and check-ins are recorded against the signed-in member. "Checked by" on an acted claim is the signed-in member, and the relationship owner still cannot check their own claim. The "Working as" picker is replaced by the signed-in name and a sign-out button.
- Admin only: adding and editing team members, import, export, deleting stakeholders and legal reviews, creating milestones, closing a milestone as done, and moving a regulator to raised or beyond.
- On Vercel, a deployment without Neon Auth configured serves no data (503). Locally and in tests, sign-in is off unless `NEON_AUTH_BASE_URL` is set.
- Schema version 5: `team_members.is_admin` and `team_members.auth_sub`, and case-insensitive unique emails. Version 4 databases upgrade in place.
- No new dependency: token checks use Node's own crypto.
- First live sign-in refused by Neon Auth with "Invalid origin": the production domain is not yet on Neon Auth's trusted-domain list. Console setting, no code change.
- Live in production from 17:51 UTC on 4 December 2026, after a six-minute outage caused by the preview build upgrading the shared database first.


## 0.8.5 (4 December 2026): tier 2 notes

- Draft in `docs/drafts/tier2-notes.md`: direct notes to GPIF (Uchida), AP7 (Bergstrom), La Caisse (Emond) and Aware Super (Stewart), each built on the fund's own verified words. Leaders confirmed in post.
- Tier 2 anchor entries updated with people in post, survey-country status and tone cautions.

## 0.8.4 (4 December 2026): direct note to Ekvall

- Draft in `docs/drafts/ap4-ekvall-note.md`: email and LinkedIn versions to Niklas Ekvall, AP4, built on AP4's Sustainability Policy of 11 December 2025 (read in full). Ekvall confirmed in post from the August 2026 half-year report. All five tier 1 notes now drafted.

## 0.8.3 (4 December 2026): ABP notes and Wuijster correction

- Ronald Wuijster left APG on 1 March 2026 and has led Anthos Fund & Asset Management since 10 August 2026. The UN DESA request named him for ABP; corrected to Harmen van Wijnen, chair of ABP's executive board.
- Draft in `docs/drafts/abp-notes.md`: main note to van Wijnen (handover to Herman Bril, ABP investments) and a short advice note to Wuijster at Anthos.
- ABP quote verified on page 5 of its March 2024 policy; anchor entry updated with the people now in post.

## 0.8.2 (4 December 2026): direct note to Frost

- Draft in `docs/drafts/calpers-frost-note.md`: email and LinkedIn versions to Marcie Frost, CalPERS, built on her own 28 July 2026 letter to the SEC (read in full). Sequenced behind the UN DESA introduction, with a direct send if none by 15 January 2027.

## 0.8.1 (4 December 2026): direct note to Blanc

- Draft in `docs/drafts/aviva-blanc-note.md`: email and LinkedIn versions to Dame Amanda Blanc, Aviva plc, built on her September 2026 warning that new homes may become uninsurable. Sequenced behind the UN DESA introduction, with a direct send if none by 15 January 2027.

## 0.8.0 (4 December 2026): Postgres on Neon, deployable to Vercel

- Data layer moved from SQLite (`node:sqlite`) to Postgres. Production uses Neon through `DATABASE_URL`; local runs and tests use PGlite, the Postgres engine running in-process, so tests exercise the production SQL dialect.
- Schema version 4, the first Postgres schema, recorded in a `schema_meta` table. Migrations run under an advisory lock. A database at an older or newer version, or with campaign tables and no recorded version, is refused and nothing is dropped.
- Every API route now awaits its queries. Transactions follow the request, so the stage change, its history row and any follow-up task commit or fail together, as before.
- Behaviour unchanged: the same seed gives the same figures on every screen as the SQLite build. Search stays case-insensitive. Tied rows on the dashboard now sort by name or id instead of database order.
- `src/server.js` exports a request handler for Vercel and still listens when run locally. New `/api/health` checks the database.
- `vercel.json` pins functions to London (lhr1), the Neon database's region.
- `npm run seed:reference` loads reference data only (jurisdictions, regulators, milestones, investor networks, anchor long list) with no owners and no demo records. Vercel runs it as the build command (`vercel.json`); it does nothing once the database has data.
- On a database that already has data, the build refreshes anchor entries nobody has worked yet (identified, no owner, no activity), so research edits to `public/anchors.js` reach the live record. The team's own records are never touched.
- Node engines pinned to supported majors so Vercel does not jump versions unannounced.
- Live on `trueandfair.vercel.app` from 4 December 2026.
- First dependencies: `pg` (runtime) and `@electric-sql/pglite` (development only).

## 0.7.2 (4 December 2026): direct note to Thallinger

- Draft in `docs/drafts/allianz-thallinger-note.md`: email and LinkedIn versions to Gunther Thallinger, Allianz SE, with sender notes. Must land before he leaves the board on 31 December 2026.

## 0.7.1 (4 December 2026): UN DESA introduction request

- Draft in `docs/drafts/un-desa-introduction-request.md`: covering email to UN DESA, forwardable notes for the five tier 1 GISD chief executives, one-page request text.
- Allianz and Aviva researched: fit raised to 4 (scores 18), own-balance-sheet assets added, notes in the draft rewritten in their own words. Allianz flagged as urgent: the board member on record leaves on 31 December 2026.

## 0.7.0 (4 December 2026): anchor long list

- Ranked long list of asset owners on the Survey and evidence screen (`public/anchors.js`), linked to live CRM stages.
- Tiering: current GISD Alliance asset owners first (CalPERS, AP4, Allianz, Aviva, ABP via APG), then former GISD asset owners (GPIF, CDPQ, Aware Super, AP7), then the rest by score.
- Full list of 30 researched from public sources: assets, best public statement on externalities or universal ownership, network memberships, cautions. Score = 2 x fit + access + jurisdiction weight.
- All 30 loaded into the CRM as reference stakeholders, not yet approached. Reserves and findings in `docs/context/06-anchor-list.md`.

## 0.6.1 (4 December 2026): fallback route and GISD access

- Two milestones: a second Ipsos wave of three self-funded countries by September 2027, and a decision point on 31 December 2027 (regulators commit, or self-funded expansion becomes the main route). Milestones now 19.
- GISD Alliance entry notes the warm route through UN DESA on the steering group.
- Survey campaign plan: anchor five from zero, GISD through UN DESA, Ipsos as the proven instrument, expand anyway.
- Context files updated with the funding, Ipsos and fallback decisions.

## 0.6.0 (4 December 2026): survey request becomes the headline ask

- Added the survey request: institutional investors sign a request for the IFRS Foundation, with IOSCO, to survey primary users across every IOSCO member jurisdiction. New action type, two metrics (signatories, assets), `/api/survey-request`, and a panel on the Survey and evidence screen.
- Added the Investor network segment and nine real networks as reference entries (GISD Alliance, PRI, IIGCC, AIGCC, Ceres, ICGN, CFA Institute, Corporate Reporting Users' Forum, UNEP FI). Nothing is logged against them.
- Milestones re-sequenced to 17: 25 signatories and $2,000bn by 31 March 2027; IFRS Foundation commits to the survey by June 2028.
- Institutional investor ask rewritten around the survey request.
- Added the repository knowledge base: `CLAUDE.md`, `docs/context/` and this changelog, so campaign knowledge survives beyond chat history.

## 0.5.0 (4 December 2026): Trueblood origin

- Playbook section on the Trueblood Report (1971 to 1973) as the source of paragraph 1.3: nine members, all men, all at US institutions; the report's own admission that user needs were not known; its dropped objective on activities affecting society.
- New objection response to "paragraph 1.3 reflects decades of consensus".

## 0.4.0 (4 December 2026): user evidence and legal routes

- Survey and evidence screen: Global Investor Expectations Survey against paragraph 1.8, with expectation and location charts by country.
- Legal route screen: market and audit regulators per jurisdiction, statutory remit, counsel, opinion, conclusion. Status gates enforced in the API.
- Schema version 3 (legal_reviews table), upgrading version 2 in place.
- India, Singapore, Colombia and Spain added as jurisdictions (19 in total).
- README rewritten.

## 0.3.1: route map label fix

## 0.3.0: rebuilt around the paragraph 1.3 goal

- One goal, seven workstreams, one stage ladder. Jurisdictions as first-class records with governance seats. Milestones with self-tracking metrics. Evidence and second-person verification for "acted". Playbook from the research agent. Weekly watch agent.

## 0.1.0: first CRM

- Stakeholders, contacts, engagement log, follow-ups, team check-ins, pipeline, CSV import and export.

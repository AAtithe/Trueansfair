# To-do list

The master list of what is outstanding across the CRM, SVI's Notion and the campaign, built on 8 December 2026 from the Notion pull, the second-pass checks and `04-open-questions.md`. Mirrored in Notion on the page "CRM link map and to-do list" under True & Fair (https://app.notion.com/p/430dcb44d25281f4b8a0f458c10971c1). Tick an item here (and in Notion) when it is done, with the date and the evidence; move the detail to the relevant context file.

Owners are suggestions: Founder, SVI (Jeremy, Ewa and team), Admin (a CRM admin), Build (the next build session).

## This week: decisions only the founder can make

- [ ] Founder: agree one target line with SVI. Notion aims at the Framework's definition of primary users; the CRM aims at paragraph 1.3 without widening the users. Recommendation: the paragraph 1.3 line, because the survey evidence supports it and it is the smaller ask. (`07-notion.md`, conflict 1)
- [ ] Founder: tell SVI that Australian law has no true and fair override (s.297 with s.295(3)(c) is disclosure only), so the Australian core narrative, coalition brief and research summary need rewording before any regulator sees them. (`02-evidence.md`)
- [ ] Founder: decide the legal route list. Add Indonesia and Malaysia (SVI Tranche 1)? Swap France's audit row to the ANC and New Zealand's to the XRB? Add professional accounting bodies as a legal route type? (`07-notion.md`, conflict 5)
- [ ] Founder: set the follow-up cadence by audience: regulators three weeks (SVI Workflow 1), investors 14 days (CRM). Build changes the CRM default once decided.
- [ ] Founder: give owners to the Australian Tier 1 and Tier 2 stakeholders now in the CRM (AUASB, AICD, Treasury, Centre for Policy Development; ACSI, APRA, ASX, ASFI, BRLF, Governance Institute, IGCC, Law Council, RIAA). Nobody owns any of the 65.
- [ ] Founder: name who reviews SVI's weekly monitoring alerts and how fast. Ten Australian alerts from October are still at New.
- [x] Founder: merge the pull request into production so the 65 Australian stakeholders and the three new segments go live. Done 8 December 2026: PR #12 merged (https://github.com/AAtithe/Trueansfair/pull/12).
- [ ] Founder: decide where each SVI agent runs (see "Agent build" below). Recommendation: Agent 1 stays a Notion Custom Agent (it is live and SVI owns it) and the CRM reads its alerts; Agents 2 and 3 are built in the CRM, because the CRM already holds the stakeholders, jurisdictions and drafts, and already enforces the human send (only a ready message, from the member's own mailbox, never twice).

- [ ] Founder: Tier 1 is seven jurisdictions against SVI's own cap of four or five. Which five?

## Ask SVI (Jeremy, Ewa, Ben)

- [ ] Document B (investor evidence pack): Notion says it waits for the Ipsos results; the report was published in November 2026. Who writes it and by when?
- [ ] The jurisdictions ratings spreadsheet (column AD, France ANC) and the civil society Excel sheet. Not in the firm's systems; ask Ben for copies or guest access to SVI's SharePoint.
- [ ] The 3 June 2026 Jeremy and Ewa meeting: export from Granola, or paste into the CRM's Meetings screen.
- [ ] Rating scale: one definition. The Jurisdictions database and Key Reference Material disagree on 2 and 4; France (ANC) and New Zealand (XRB) are rated 4 with no statute wording found to support it.
- [ ] Fix stale facts in Notion: SEBI chair (Tuhin Kanta Pandey), ASIC chair on the stakeholder row (Sarah Court), "Sara" on the jurisdiction page, ERA now an Act, the IFRIC net zero summary, the s.297 override wording.
- [ ] Tiers for ASIC, FRC, AASB, CA ANZ, CPA Australia and IPA (blank in Notion), and a stakeholder record for External Reporting Australia.
- [ ] Ewa's to-do (13 October 2026): endorsing body as a filterable field; public interest statements with efficient-markets wording per jurisdiction.
- [ ] SVI's open questions: Russia FL 39-FZ wording (needs a Russian reader); France ANC statute rating; New Zealand "2?Yes implicit?"; SVI's email address before any document is sent; where jurisdiction material lives.
- [ ] Roles for the two unnamed-role contacts in Notion (Justice and Equity Centre, Amnesty Australia), or remove the names.
- [ ] Which 20 jurisdictions counsel is testing, and who runs the legal work.

## Outreach and drafts

- [ ] Rework drafts that repeat the GISD line "integrate sustainability into accounting standards" (CalPERS, ABP, AP4, Aviva, Allianz, UN DESA notes) to the accounting integrity frame.
- [ ] Review drafts that open with climate quotes (Keva, NYCRS, NBIM, three follow-ups) for the same reason.
- [ ] Decide who sends each tier 1 note and from which address; the signature blocks are still in brackets.
- [ ] Upload the request for signature and the survey summary to the attachments library.
- [ ] ALERT-10 (CA ANZ, IASB ED/2025/1): the parallel summary judged it a false trigger (hedge accounting, unrelated to the campaign). Close it in Notion with that reason unless SVI sees a hook.

## Data and evidence checks

- [ ] Monitoring Board membership: check the IFRS Foundation's published list; the CRM and Notion disagree on the US, Belgium and Turkey.
- [ ] Confirm External Reporting Australia actually started on 1 December 2026.
- [ ] The Accounting Paradox: confirm the publication date and ISBN on the publisher's page.
- [ ] Existing open items carried from `04-open-questions.md`: Allianz, Aviva, CalPERS quote checks; ABP, AP4, tier 2 and tier 3 facts; investor targets; second-wave funding; recording consent; Neon and mail set-up.

## Agent build (from Notion: Agent Briefs and Workflows)

Notion's development work is SVI's three agents, built in order, each tested before the next. Source: `docs/notion/campaign-plan/agent-briefs.md` and the three agent pages, `workflows.md`. The Projects, Tasks, Docs and Meetings databases ("Mobile App Launch", "Website Redesign", "Define MVP feature scope") are Notion's sample template from 15 July 2026, checked again on 9 December 2026: three projects and three tasks, none about the campaign. Nothing to carry over.

Agent 1, Monitoring (live in Notion since 16 October 2026, Australia only):
- [ ] SVI: finish the test plan. Step 1 (sample alert on the ASIC 2023 greenwashing speech) and step 3 (manual cross-check of each body's website after two weeks of live running) have no recorded result. Ten alerts sit at New, so step 2 has run but nobody has reviewed it.
- [ ] SVI: the spec's own open questions: who reviews alerts and how fast; ERA and other scope additions; how often to watch legislative reform consultations.
- [ ] SVI: expand beyond Australia only once validated; it needs new Stakeholders records and an instruction update, not a new database.
- [ ] Build: bring alerts into the CRM (already listed below) so an alert can start Workflow 1 against the stakeholder record.

Agent 2, Jurisdiction pack generator (not started; build after Agent 1 is validated):
- [ ] Build: in the CRM assistant, a pack action on a stakeholder: Section 2 of Document A, a two-page carrier briefing, and a draft email saved as a Pending message (never sent by the agent). Inputs: the jurisdiction record, the target person, the carrier, the trigger alert, Document A sections 1, 3, 4 and 5. Needs the jurisdiction fields below first.
- [ ] Build: the quality checks as rules on the draft: cites the body's own statute; no climate-advocacy words (climate emergency, net zero, ESG, sustainability transition) without the accounting completeness ground; ask small enough to need no ministerial sign-off; Section 2 ratings match the jurisdiction record.
- [ ] SVI: test on Australia and ASIC, then three to five bodies across securities regulator, FRC equivalent and professional body. An SVI reader scores each cold: would send, would edit, would rewrite. Target: would edit.
- [ ] Founder: Document A sections 1, 3, 4 and 5 must reflect the agreed target line before any pack is generated.

Agent 3, Civil society stack (not started; build third):
- [ ] Build: profiling brief per organisation (current work, consultations in the last 90 days, senior staff statements, active, adjacent or distant) stored on the stakeholder record. Test on five Australian Tier 1 and Tier 2 organisations first.
- [ ] Build: message matching to one of four asks (roundtable, consultation submission, survey distribution, use of the legal argument), with the same framing check as Agent 2. Tier 1 sent personally; Tier 2 and 3 may send a lightly edited draft (SVI Workflow 2, step A3).
- [ ] Build: the weekly coalition dashboard (contacted, responded, amplifying, gone quiet, submitted in the last 30 days) as a CRM screen or a section of Pipeline, and the alignment flag that lines organisations up against an open consultation (Workflow 2, B2 and B3). Needs Agent 1's alerts in the CRM.
- [ ] SVI: run the whole stack for four weeks before using it on a live consultation window.

Workflow steps the CRM should carry whichever way the agents are built:
- [ ] Build: follow-up prompt after outreach at three weeks for regulators and civil society (Workflows 1 and 2), against the CRM's 14 days for investors, once the founder sets the cadence.
- [ ] Build: log public signals of engagement (speeches, submissions, working group updates) against the stakeholder record.
- [ ] Build: Tier 1 cap check: warn when more than five jurisdictions are Tier 1 (Workflow 3, step 5).

## Build (next sessions)

- [ ] Jurisdiction fields for SVI's data: tranche, the four 1 to 4 ratings, the IPSOS, FSB and GAIL flags, hooks. Then load all 27 Notion jurisdictions.
- [ ] Document tracking (A to D per jurisdiction) and SVI's ask level (A, B, C) per regulator.
- [ ] A home for monitoring alerts in the CRM, or a link from the Notion database; add the Australian bodies to the weekly watch.
- [ ] Coalition records: UNDP, A4S, ACCA, ICAEW, Pensions for Purpose, and SVI as secretariat.
- [ ] Australia dates on the route: ERA, the end of modified liability for years after 31 December 2027, reasonable assurance from 2028 to 2030, Treasury's assurance review.
- [ ] Add Bompas KC (January 2024, not for circulation) and the corrected true and fair law to `public/playbook.js` once the founder has agreed the target line.
- [ ] Refresh the Notion mirror after SVI's next edits (`docs/notion/README.md`), rebuild with `npm run build:notion`, and update the link map page.

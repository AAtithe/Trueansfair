# Open questions

## Needed from the founder

- Neon Auth: switch on "Revoke sessions on password reset" (Neon console, Auth, Settings, Sign-in with Email; off by default) so a reset signs out every other device. Not checked whether the production project has it on.
- Neon Auth emails are branded "neon-charcoal-ocean" (the Neon project name), not True and Fair, and arrive from auth@mail.myneon.app with the firm's outside-sender warning. Team members may take a reset email for phishing. Rename the app or edit the email template in the Neon console (Auth settings). Seen in the live test of 8 December 2026.
- Not yet tested live: the admin's Send password reset button (needs an admin signed in), and whether the access log records the reset request (needs a look at Team, Access log).
- Access log retention: IP address and device are blanked after 12 months (inferred). Confirm against the firm's data retention policy.
- The legal team's list of 20 jurisdictions (19 loaded as a working set) and who runs the legal work. Needed before the legal countries outreach can be drafted. Notion (pulled 7 December 2026) holds SVI's research on 27 jurisdictions, Tranche 1 Australia, France, India, Indonesia, Malaysia, Spain and UK; it is not the counsel list. Confirm with Jeremy which 20 counsel are testing, and whether the CRM should add Belgium, Hong Kong, Indonesia, Malaysia, Mexico, Netherlands, Russia, Switzerland and Turkey (see `07-notion.md`).

## From the Notion pull (7 December 2026)

- Document B (investor evidence pack) is marked in Notion as waiting for the Ipsos results, which were published in November 2026. Confirm with SVI who updates it and by when.
- Rating scale: the Jurisdictions database and Key Reference Material define 2 and 4 differently, and France (ANC) and New Zealand (XRB) are rated 4 although the reference page says no 4 has been found. One definition needed before ratings are quoted outside the team.
- Australia stakeholders: 65 organisations, none with an owner or contact made. ASIC, FRC, AASB, CA ANZ, CPA Australia and IPA have no tier. External Reporting Australia (commenced 1 December 2026 per Notion; not checked) has no record.
- Ten Australian monitoring alerts (22 to 25 October 2026) are all at status New. Who reviews them, and does ALERT-10 (CA ANZ, start Workflow 1) go ahead?
- The 3 June 2026 Jeremy and Ewa meeting exists only in Granola. Pull it into the CRM's Meetings screen or Notion.
- SVI's open questions for Jeremy and Ewa (`docs/notion/operations/outstanding-questions.md`): Russia's FL 39-FZ efficiency wording (needs a Russian reader), France's ANC statute rating blank, New Zealand's "2?Yes implicit?" rating, SVI's email address before any document is sent, and where jurisdiction-specific material should live.
- Ewa's to-do (13 October 2026): make "has an endorsing body" filterable, and research whether each jurisdiction has a public interest statement with efficient-markets wording.
- Three Australian Word files (core narrative v2, coalition brief, research summary) are named in Notion but not attached to the text pulled. Get copies.
- Two named people in the Australian stakeholder records have no role recorded (Justice and Equity Centre, Amnesty Australia). Confirm their roles or remove the names.
- Regulator heads in the Notion jurisdiction pages are as of September 2026. Tranche 1 checked on 8 December 2026 (`02-evidence.md`): SEBI and ASIC were out of date. The other 20 jurisdictions are unchecked.

## From the second pass (8 December 2026)

The working list of everything outstanding is `08-todo.md`. Items needing a decision:

- Target line: Notion aims at the definition of primary users; the CRM at paragraph 1.3 without widening the users. Founder to agree one line with SVI.
- Australia has no true and fair override (s.297 with s.295(3)(c) is disclosure only). SVI's three Australian documents need rewording.
- The 4 ratings for the XRB and the ANC: no statute wording on externalities found. The ANC's amended Article 1 (Legifrance) and the Financial Reporting Act 2013 s.12 text (legislation.govt.nz) could not be fetched; read them before relying on either rating.
- Legal route regulators differ from Notion's (France, New Zealand, US, Korea, Germany, South Africa, Colombia, Canada), and the CRM has no professional accounting body type in the legal route.
- Follow-up cadence: CRM 14 days, SVI Workflow 1 three weeks.
- Monitoring Board flags differ between CRM and Notion for the US, Belgium and Turkey.
- External Reporting Australia: legislated and scheduled for 1 December 2026; actual start not confirmed.
- SVI files and access go through Ben at SVI (chief executive, per his signature), who invited the founder to SVI's Notion on 4 and 7 December 2026. Not the same person as Ben the CRM admin, as far as the record shows; confirm.
- The Accounting Paradox: ebook 23 March 2026 and launch 24 March 2026 from the founder's mail; ISBN 9781788607131 only from an image file name. Confirm on the publisher's page.
- Mail: an Entra and Exchange admin at the firm to complete `docs/mail-setup.md` (app registration, admin consent, limiting the app to campaign mailboxes, Vercel variables). Assumed the firm's mail is on Microsoft 365; not checked against the tenant.
- Mail: the files to attach (the request for signature and the survey summary) need to be uploaded to the attachments library before the first send.
- Pending messages: who sends each tier 1 note and from which address. Every loaded message still has the signature block in brackets ([Your name], [Phone], [Email]), so none can be marked sent until that is decided.
- Confirm the investor targets (25 signatories, $2,000bn by 31 March 2027).
- The first five anchor asset owners: none yet. Long list of 30 built (`06-anchor-list.md`); founder to raise access scores where relationships exist.
- Allianz: check Thallinger's March 2025 LinkedIn post against the original before quoting.
- Aviva: check Blanc's "for sure" fragment against the BBC Big Boss Interview (29 September 2026) and the "one in nine" figure against Aviva's release of 18 February 2026, before sending the Blanc note.
- CalPERS: read the 2015 Conceptual Framework letter (the site refused automated download) and confirm whether the 31 December 2020 letter to the IFRS Foundation says the Framework "retains too much of a U.S.-focus".
- ABP: confirm van Wijnen and Bril in post on abp.nl; who now represents APG on the GISD Alliance; whether the UN DESA contact knows Bril.
- AP4: who runs the Swedish Investors for Sustainable Development seat on the GISD Alliance, and whether it reaches the other Swedish funds.
- Tier 2: AP7's GISD membership from a primary source; La Caisse's membership end date; Aware Super CIO (Simon Warner from December 2025) on the page; whether anyone can introduce us to GPIF through the ISSB Investor Advisory Group.
- Tier 3: whether an LGPS pool can sign for its partner funds; FRR executive board on the official page; whether NZ Super's chief executive is stepping down; CalSTRS letters to the IFRS Foundation (2020, 2021, 2023); Adam Matthews still at the Church of England Pensions Board; Railpen's CIO.
- Quotes taken from search extracts (NYC, AustralianSuper, UniSuper): check against the page before use.
- Second-wave funding: which countries or partners might self-fund an Ipsos wave, and Ipsos's per-country cost.
- The rest of an earlier cut-off message: "Does undermine the principle of".
- Meetings (0.15.0): which tools the team actually use, so set-up starts there. Each needs a person: Fireflies and Granola keys per member (Granola's API needs a Business or Enterprise plan, per its docs; not checked against the firm's plan); a Zoom admin to create the Server-to-Server app; a Microsoft 365 admin to add the Teams permissions and access policy; a Google Workspace admin to create the OAuth client; a Recall.ai key for the bot (which workspace, region and plan to use: not checked).
- Recording consent: recording and transcribing a call is processing of personal data. Confirm the campaign's line (tell participants at the start; the bot shows its name) and whether a privacy notice to stakeholders is needed.
- Unverified against a live account (built from the vendors' documentation on 4 December 2026, tested against stand-ins): that Zoom's account token downloads transcript files; that Teams Copilot notes are readable with application permission on a single meeting; Google refresh-token lifetime while the OAuth app is in testing; Recall.ai auth header wording.

- From the Notion workspace (8 December 2026):
  - Tier 1 jurisdictions: Notion names seven (Australia, France, India, Indonesia, Malaysia, Spain, UK) against its own cap of four to five. Which five?
  - Document B (investor evidence pack) is still marked "pending Ipsos results" although the report was published in November 2026. Who drafts it, and for Australia first?
  - 23 of 27 jurisdiction ratings are unchecked. France FRA statute, Malaysia FRA statute and US FRA statute are blank; Russia (no official English text), New Zealand (rated 2 then 4) and France are open with Jeremy and Ewa.
  - The rating scale says no 4 has been found, yet France and New Zealand carry a 4. Which is right?
  - Coalition named in Notion (UNDP, UN DESA, A4S, ACCA, ICAEW, Pensions for Purpose): confirm each has agreed to be named before it goes in outreach.
  - SVI's sending address for documents (Notion asks to confirm before any send).
  - Bompas KC opinion: may the campaign team see it, and can it be cited in CRM outreach drafts?
  - Is the Notion Jurisdictions database the "20 jurisdictions" legal team list (Notion holds 27), or a separate piece of work?
  - Resolved 8 December 2026: the 65 Australian stakeholders (Notion holds 65, not 66) load into the CRM from 0.21.0; Notion stays SVI's working copy.
  - 10 monitoring alerts in Notion are unreviewed. Alert 10 is a false trigger.
  - Meeting of 3 June 2026 (Jeremy and Ewa): transcript only in Granola, not processed.

## Go live (from 4 December 2026)

- Open sign-up until 18 December 2026 (0.14.0). Anyone who verifies an email sees the whole CRM, including investor contacts' names, emails and phone numbers. Contact details are now hidden from guests (0.14.1); free-text notes, activity summaries and message bodies remain visible, so keep personal contact data out of them. Guests can also use the campaign assistant, which runs on the paid Anthropic API key. Review the guest list on the Team screen before 18 December and tick "Keep on the team" for anyone staying.

- Move the Vercel project and the Neon database from the founder's personal Vercel team to the Williams Stanley team. Vercel's Hobby plan is for non-commercial use, and campaign records should not sit in a personal account. Not yet confirmed which plan the personal team is on.
- Preview and production deployments share one Neon database. Turn on Neon preview branches, or a preview deployment can change live data.
- Production deploys from branch `claude/jolly-fermat-ql8lsc`; every push to it goes live, including the weekly watch task. Pick the production branch deliberately.
- Neon free plan: confirm the restore window, and test one restore.
- Neon Auth trusted domain: confirmed needed. First sign-in on 4 December 2026 failed with "Invalid origin": Neon Auth only accepts sign-in and sign-up from origins on its trusted-domain list (localhost is pre-approved). Confirmed by test on 4 December 2026: production origin gets INVALID_ORIGIN, localhost is accepted. Founder to add `https://trueandfair.vercel.app` in the Neon console, Auth, Configuration, Domains. Source: https://neon.com/docs/auth/troubleshooting and https://neon.com/docs/auth/guides/configure-domains. Also turn on email and password sign-up, and verify at sign-up with verification codes.
- Neon preview branches: founder asked to turn them on (4 December 2026). Done in Vercel, not by API: Storage, neon-charcoal-ocean, Projects, menu next to trueandfair, Update Project Connection, tick Preview under Create database branch for deployment. Previews then get their own database branch and their own Neon Auth, and preview URLs are trusted automatically. Source: https://neon.com/docs/guides/vercel-native-integration-previews. Not yet confirmed done. Until then, previews refuse to upgrade the database (0.9.3); once on, set ALLOW_PREVIEW_MIGRATIONS=1 for Preview.
- First admin: the first verified sign-in after the 0.9.0 deploy becomes admin. The founder signs in first, then adds the team by email on the Team screen.
- Password reset is not built. A member who forgets their password needs it reset in the Neon console until it is.
- Neon sends verification codes from its shared email sender. A custom sender (own domain) is needed before inviting people outside the core team, or the codes may land in spam.
- Sign-in has been tested end to end against a local stand-in for Neon Auth and the documented endpoints; the live Neon Auth service has not yet been exercised by a real sign-in.
- Assistant: founder confirmed `ANTHROPIC_API_KEY` is set (4 December 2026). Not yet exercised against the live API: the build sessions had no key, so the request shape is covered by tests with a stand-in client only. First live question should be a simple read.
- The assistant and Notion work (schema version 8) is live: PR #2 merged into `claude/jolly-fermat-ql8lsc`, the branch Vercel deploys to production (confirmed from Vercel's deployment list, 4 December 2026). Founder asked to retire `main` (4 December 2026). Checked safe: it holds only the PR #1 merge commit, all of it already in production, no open pull requests, no protection. Not yet done: this session's GitHub access cannot delete branches (refused with 403). Founder to delete it on GitHub: the repository's Branches page, bin icon next to `main`.
- Connect Notion: an admin registers a public Notion integration (notion.so/profile/integrations, type Public), adds the redirect URI shown on the Notion screen (`https://trueandfair.vercel.app/api/notion/callback` in production), and saves the client ID and secret on the Notion screen. Until then members link with an integration secret. Not yet confirmed: whether Notion asks for company details or review before a public integration can be used by people outside the founder's workspace.
- Not yet exercised against the live Notion API; covered by tests with a stand-in for Notion.
- Assistant data flow: CRM records, the context files and questions go to Anthropic; Notion content goes to Notion and Anthropic. Add Anthropic and Notion to the data processing agreements and privacy notice. Team emails and check-ins are kept out of what the assistant reads.
- UK GDPR: legitimate interests assessment, privacy notice, retention rule, data processing agreements with Vercel and Neon.

## Resolved

- Second admin: the founder added Ben as admin through the Team screen on 4 December 2026. The campaign no longer depends on one admin account.

- First live sign-in: the founder signed up, verified by emailed code and became admin on 4 December 2026. The full Neon Auth flow (sign-up, code, token check against the JWKS) works in production.

- Neon Auth trusted domain added by the founder on 4 December 2026 (Better Auth, Configuration, Domains, branch main). Retest: a sign-in from `https://trueandfair.vercel.app` now reaches the password check (401 for an unknown account) instead of INVALID_ORIGIN.

- Sign-in live in production from 4 December 2026 (commit 8abd5e9). Production was down from about 17:45 to 17:51 UTC: the preview build of the sign-in branch upgraded the shared database to schema 5, and the version 4 production build refused it (a production build of b7711a5 also failed at seed). Fixed by deploying the sign-in build. Health returns 200 with sign-in on, the API returns 401 without a token, and the sign-in proxy reaches Neon Auth.
- Preview and production still share one database. Until Neon preview branches are on, any schema change must go to production in the same hour as its preview, or be held off the preview branch.

- Live on Postgres: production (`trueandfair.vercel.app`) deployed from commit 850cb7d on 4 December 2026. Health check, every read route and the CSV export return 200 from London against Neon, with no runtime errors. Writes are proven by the test suite and locally, not yet by a real entry in production.

- Neon region: London (lhr1), confirmed from the Vercel store record (4 December 2026).

- Route into GISD: UN DESA hosts the Alliance and sits on the steering group (4 December 2026).
- First survey: funded by two campaign funders, run by Ipsos. Ipsos continues as research partner (4 December 2026).

## To verify

- Paragraph 1.8 wording against the 2018 Framework text.
- Whether FASB SFAC 1 (1978) dropped Trueblood objective 12 entirely.
- Birth years of the Trueblood members other than Cyert and Edwards.
- Exact month of the 2027 Request for Information.
- Full Monitoring Board membership from a primary source.
- Governance seats for India, Singapore, Colombia, Spain.
- Statutory remit wording for the five mapped regulators (counsel) and for the other 33.
- Publication year of The Accounting Paradox: March 2026 per the launch invitation (see the second pass above); publisher page not yet checked.

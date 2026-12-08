# Notion mirror: True & Fair teamspace

A read-only copy of the True & Fair space in the Social Value International Notion workspace, pulled through the Notion connector on 7 December 2026. Notion stays the working copy for the SVI team; this mirror exists so the campaign's knowledge sits in the repository with everything else, survives chat summaries, and can be compared against the CRM.

What it means for the campaign, and what conflicts with the CRM's own records, is in `docs/context/07-notion.md`. Read that first.

## Map

| Notion | Here | What it holds |
|---|---|---|
| True & Fair / Campaign Plan | `campaign-plan/` | Operating manual: strategy, documents A to D, workflows, key reference material, agent briefs, monitoring agent spec, Monitoring Alerts (10 rows) |
| True & Fair / Jurisdictions (database, 27 rows) | `jurisdictions/` | One page per jurisdiction: regulators, statutes, 1 to 4 ratings, hooks. `index.md` has the ratings table |
| True & Fair / Stakeholders (database, 65 rows) | `stakeholders/` | Organisations, all Australia so far, with tier, type and status |
| True & Fair / To dos, Outstanding questions, Meeting transcripts | `operations/` | Open questions for Jeremy and Ewa, the to-do list, the one meeting record, and `comments.md` (the one comment thread in the space) |
| Word files on the Documents page | `attachments/` | Australian core narrative v2, coalition brief and research summary, as text (pulled 8 December 2026) |
| True & Fair / CRM link map and to-do list | not mirrored | Written by the build session on 8 December 2026: https://app.notion.com/p/430dcb44d25281f4b8a0f458c10971c1 |

## How it was converted

- Text kept verbatim, including the source's typos and unverified statements. Where the source says "to verify", so does the mirror.
- Emojis and icons removed. Em dashes replaced with hyphens or colons (house style). Curly quotes made straight.
- No personal email addresses or phone numbers were present except one generic organisational address (Per Capita). Raw meeting transcripts and the Granola transcript link were not copied.
- The root page holds one line, "A space for all our research and documents", and the links to the pages above.
- Second pass on 8 December 2026 found nothing else campaign-related in the workspace and no edits since the first pull.
- Left out on purpose: the workspace's Projects, Tasks, Meetings, Docs and Notes databases. They hold Notion's sample template content (for example "Website Redesign", "Mobile App Launch", July 2026), not campaign material.

## Refreshing

Notion changes after this date are not reflected here. To refresh, pull again through the Notion connector, overwrite these files, and record what changed in `CHANGELOG.md` and `docs/context/07-notion.md`. Then run `npm run build:notion`: the Australian (and any future) stakeholders reach the CRM on the next deploy. The CRM's Notion screen (`#/notion`) syncs pages into the team library separately; that sync and this mirror are independent.

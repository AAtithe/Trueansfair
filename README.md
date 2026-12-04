# True and Fair campaign CRM

One goal: amend paragraph 1.3 of the IFRS Conceptual Framework so that investor expectations are expectations of financial returns after compensating for any harm done.

Campaign knowledge, decisions and open questions live in `CLAUDE.md` and `docs/context/`. Changes are recorded in `CHANGELOG.md`.

## Run it

Node 22 or later, no dependencies.

```
npm run seed    # load reference data and demo records into data/crm.db
npm start       # http://127.0.0.1:3000
npm test
```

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

Schema version 3. A version 2 database is upgraded in place; anything older is refused rather than overwritten.

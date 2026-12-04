# True and Fair CRM

The relationship system for the True and Fair campaign: bringing the cost of harm into company accounts.

The case draws on Jeremy Nicholls, *The Accounting Paradox: How financial accounting is damaging the world (but can help repair it)*, Practical Inspiration Publishing, 2026. Costs a business imposes on society sit outside reported profit and are absorbed by communities and taxpayers. The existing true and fair requirement and IAS 37 constructive obligations can bring them back in without new legislation.

## What it covers

| Area | What it does |
| --- | --- |
| Stakeholders | Every organisation and individual we need to move, by group, influence (1 to 5) and stance (opposed to advocate). |
| Two tracks | Adoption: reporting entities, from identified to in the accounts to assured. Advocacy: regulators, standard setters, investors, auditors, politicians, civil society, human rights advocates, academics, media and the public, from identified to champion. |
| Engagement log | Every call, meeting, roundtable, consultation response, letter or event, with outcome. Logging moves the stage forward automatically when the outcome warrants it, and a next action becomes a follow-up. |
| Engagement score | 0 to 100, recency weighted over 90 days (30 day half-life), plus credit for stage reached. Hot, warm, cold. |
| Controls | In the accounts needs period, harm recognised and method. Assured needs an evidence link and a verifier who is not the relationship owner. Declining needs a reason. Opted-out contacts cannot be emailed, written to or messaged. |
| How we are doing it | Channel effectiveness: touches, reach and positive rate by channel. |
| Team | Weekly output against target, owned relationships, wins, overdue follow-ups, and check-ins recording wellbeing and workload. Flags: low wellbeing, stretched, check-in due, overdue. |
| Playbook | The argument and the specific ask for each audience. |
| Import and export | CSV import of target lists with row-level error reporting. CSV export of the record, without contact personal data. |

## Running it

Needs Node 22.5 or later. No dependencies to install.

```
npm run seed     # optional: fictional demo data, only into an empty database
npm start        # http://127.0.0.1:3000
npm test
```

Data lives in `data/crm.db` (SQLite). Set `CRM_DB`, `PORT` and `HOST` to change location and binding.

## Structure

```
src/domain.js    groups, tracks, stages, channels, outcomes, asks, engagement scoring
src/db.js        schema
src/api.js       REST API and business rules
src/server.js    HTTP server and static files
src/seed.js      fictional demo data
public/          front end, no build step
test/            API tests
```

## Before it holds real data

1. Authentication. There is no login. "Working as" is a convenience selector, not security. Put it behind the firm's single sign-on before any real contact is entered.
2. GDPR. Contacts are personal data. Record the lawful basis (legitimate interests assessment for campaign contact), a retention period and a subject access process.
3. Hosting and backup. SQLite suits a small team on one server. Back up `data/crm.db` daily.

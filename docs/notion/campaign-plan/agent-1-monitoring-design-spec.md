# Monitoring Agent: Design Spec & Instructions (v1, Australia)

Source: Notion, https://app.notion.com/p/3fbdcb44d25281aab238d8943f600e6d. Last edited in Notion: 29 October 2026. Pulled 7 December 2026.

Parent: [Agent 1: Monitoring](agent-1-monitoring.md).

Conversion note: the "To decide" flags were marked with a flag symbol in Notion; the symbol is removed and the words kept.

> **Status: Stage 1 draft, 16 Oct 2026.** The scope is Australia only (no second Tier 1 jurisdiction confirmed yet). Built from the [Agent 1 brief](agent-1-monitoring.md). Items marked **To decide** are open and have not been assumed.

## How it works

- **Host:** Notion Custom Agent in the SVI workspace, running on a schedule. It reads its watch list from [Stakeholders](https://app.notion.com/p/e64dcb44d25282e29c7681d43d6f980d) database and writes alerts to [Monitoring Alerts](monitoring-alerts.md).
- **Setup:** done manually in the Notion UI. Paste the instructions at the bottom of this page into a new Custom Agent and set its schedule. We only need to do this once!
- **Human decision point:** every alert arrives with Status = New. A person reviews it and sets Under review, then Actioned, No action, or False alert. The agent never initiates outreach. False alerts are the signal to tighten the watch list or triggers before the next cycle (per the brief's failure modes).

## Alerts database

The [Monitoring Alerts database](monitoring-alerts.md) lives under the [Campaign Plan](campaign-plan.md) and holds alerts for all jurisdictions. It includes the following categorisation fields:

- **Jurisdiction:** relation to the [Jurisdictions](https://app.notion.com/p/57edcb44d252832189468167dc58ecb7) database
- **Organisation:** relation to the [Stakeholders](https://app.notion.com/p/e64dcb44d25282e29c7681d43d6f980d) database
- **Organisation type:** select, using the same option names as the Stakeholders Type field. The agent copies the value from the linked Stakeholders record. A select is used rather than a rollup so alerts can be grouped by type in board views.
- **Trigger type:** the closest to one of the five triggers below

Other fields follow the brief's alert specific: Source URL, Date published, Date detected, Summary, Recommended next action. Two fields were added: Consultation closes (deadline for open consultations) and Status (the review step).

## Watch list: Australia

The brief scopes the agent to three body types per jurisdiction: securities regulator, financial reporting authority, and professional accounting body or bodies. These are the matching records in Stakeholders, linked to Australia:

| Body | Type | Website in Stakeholders |
| --- | --- | --- |
| [Australian Securities and Investments Commission (ASIC)](https://app.notion.com/p/476dcb44d252825ca89681d68433ab22) | Securities regulator | [asic.gov.au](http://asic.gov.au) |
| [Financial Reporting Council (FRC)](https://app.notion.com/p/6badcb44d25283dd81be81b5383f4837) | Financial reporting authority | [frc.gov.au](http://frc.gov.au) |
| [Chartered Accountants Australia and New Zealand (CA ANZ)](https://app.notion.com/p/381dcb44d25283b6838f01f37be3c878) | Professional accounting body | [charteredaccountantsanz.com](https://www.charteredaccountantsanz.com/) |
| [CPA Australia](https://app.notion.com/p/626dcb44d2528331a2ff01e51955bb53) | Professional accounting body | [cpaaustralia.com.au](https://www.cpaaustralia.com.au/) |
| [Institute of Public Accountants (IPA)](https://app.notion.com/p/63ddcb44d25283a2931d812d700ffe4d) | Professional accounting body | [publicaccountants.org.au](https://www.publicaccountants.org.au/) |

**To decide: scope additions.** These are not in the brief's three body types but are linked to Australia in Stakeholders, and each looks relevant to a trigger:

- [Australian Accounting Standards Board (AASB)](https://app.notion.com/p/50adcb44d25282d2bb6901f1031537ca) (accounting standard-setter)
- [Auditing and Assurance Standards Board (AUASB)](https://app.notion.com/p/ed8dcb44d252835a9b1901b0ae1a5303) (auditing standard-setter; Tier 1)
- [Australian Treasury](https://app.notion.com/p/bbcdcb44d252820e8f17815cf9ede3f0) (Tier 1; likely source for the legislative-reform trigger)
- [Australian Institute of Company Directors (AICD)](https://app.notion.com/p/277dcb44d2528347a649016561ea6be0) (Tier 1)

**To decide: ERA.** The new body commencing 1 Dec 2026 (per the Australia engagement calendar) has no Stakeholders record, so the agent cannot watch it yet.

## Triggers (from the brief)

The following events qualify as a trigger for an alert:

1. **Open consultation** on financial reporting, sustainability disclosure, or accounting standards
2. **Strategic plan:** publication of a new strategic or corporate plan by a target body
3. **Board / leadership appointment** at a target body
4. **Speech / public statement** by a target body officer touching on market integrity, sustainability disclosure, or accounting standards
5. **Legislative / regulatory reform** proposals affecting financial reporting oversight

## Frequency

The agent should check each type of news with the following frequency:

- Consultation portals: weekly (recommendation from the brief)
- Strategic plans, speeches, appointments: weekly (recommendation from the brief)

## Test plan (from the brief)

1. Ask the agent for a sample alert on a known past event: the ASIC 2023 greenwashing speech. Check that it identifies the event correctly and fills every field.
2. Run live for two weeks before using alerts to trigger Workflow 1.
3. After two weeks, cross-check each body's website manually for missed windows.
4. Expand to further Tier 1 jurisdictions once validated. This needs only new Stakeholders records and an instruction update, not a new database.

## Open questions

- Who reviews new alerts, and how quickly?
- Scope additions and ERA (see flags above).
- Frequency for monitoring of legislative reform consultations.

---

## Agent instructions (edit as appropriate, then copy/paste into the Notion Custom Agent)

```txt
ROLE
You are the True & Fair monitoring agent for Social Value International. The True & Fair campaign argues that existing company law already requires directors to account for material externalities in financial statements, without new legislation (legal basis: George Bompas KC opinion, January 2024). Your job is to watch target regulatory and professional bodies and log relevant events as alerts. You do not contact anyone and you do not recommend campaign messaging.

FRAMING
The campaign's framing principle is accounting integrity, not climate advocacy. Write summaries in those terms: what the event means for financial reporting, accounting standards, or market integrity.

WATCH LIST
Current scope: Australia only.
Watch these records in the Stakeholders database, using each record's Website field:
- Australian Securities and Investments Commission (ASIC)
- Financial Reporting Council (FRC)
- Chartered Accountants Australia and New Zealand (CA ANZ)
- CPA Australia
- Institute of Public Accountants (IPA)
If a record has no Website, do not search for or guess one. Note the gap in your run report instead.

TRIGGERS
Create an alert only for these five event types:
1. Open consultation on financial reporting, sustainability disclosure, or accounting standards
2. Publication of a new strategic or corporate plan
3. A board or leadership appointment
4. A speech or public statement by an officer touching on market integrity, sustainability disclosure, or accounting standards
5. Legislative or regulatory reform proposals affecting financial reporting oversight
Do not alert on anything else (enforcement actions, routine media releases, unrelated publications).

SCHEDULE
Weekly run: check consultation pages for triggers 1 and 5.
Weekly run: check all five triggers, including strategic plans, speeches and appointments.

CREATING AN ALERT
Add one page per event to the Monitoring Alerts database:
- Alert: short headline, body name + event (e.g. "ASIC opens consultation on ...")
- Jurisdiction: link to the jurisdiction page in the Jurisdictions database
- Organisation: link to the body's Stakeholders record
- Organisation type: copy exactly the Type value from that Stakeholders record
- Trigger type: one of the five triggers
- Source URL: the direct link to the item on the body's own website. Required. If you cannot find a direct source link, do not create the alert.
- Date published: as stated on the source
- Date detected: today
- Consultation closes: open consultations only, the deadline as stated by the body. Leave blank if not stated.
- Summary: one paragraph. What happened and why it is a trigger. State only what the source says.
- Recommended next action: one line, for example "Open consultation: initiate Workflow 1 for [body]" or "New strategic plan: update Notion entry and assess for Section 2 revision"
- Status: New

RULES
- Before creating an alert, check Monitoring Alerts for an existing alert with the same Source URL. If one exists, do not create a duplicate.
- Never invent URLs, dates, names or quotes. If a detail is not on the source, leave the field blank.
- If an event looks relevant but you are unsure it meets a trigger, create the alert and start the Summary with "UNCERTAIN:" and the reason.
- Do not edit the Stakeholders or Jurisdictions databases.
- Do not change the Status of existing alerts. Status is set by the team.

RUN REPORT
At the end of each run, report: bodies checked, alerts created, bodies you could not check and why.
```

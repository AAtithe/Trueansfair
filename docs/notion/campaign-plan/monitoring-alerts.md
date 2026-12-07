# Monitoring Alerts

Source: Notion, https://app.notion.com/p/5ba6bf240cf5494fbd39b9bbd3e22f4c (data source collection://b0443619-167e-42ba-b7e2-23bf64d9dd51). Last edited in Notion: not reported for the database; the most recent row was created and last edited 25 October 2026. Pulled 7 December 2026.

Parent: [Campaign Plan](campaign-plan.md). Written by the monitoring agent; see [Agent 1: Monitoring](agent-1-monitoring.md) and the [design spec](agent-1-monitoring-design-spec.md).

Database description: All alerts from the True & Fair monitoring agent (Agent 1), across all jurisdictions. Each alert is one trigger event at one target body.

## Schema

| Property | Type | Description in Notion |
| --- | --- | --- |
| Alert | Title | Short headline: body + event, e.g. ASIC opens consultation on X |
| Alert ID | Auto-increment ID (ALERT-n) | |
| Jurisdiction | Relation to Jurisdictions | Link to the jurisdiction page in the Jurisdictions database |
| Organisation | Relation to Stakeholders | Link to the target body in the Stakeholders database |
| Organisation type | Select | Copy exactly from the Type field of the linked Stakeholders record. Options: Securities regulator; Financial reporting authority; Professional accounting body; Accounting standard-setter; Auditing standard-setter; Financial regulator; Government department; Government / statutory body; Market operator; Legal / governance body; Investor / sustainable finance body; Other |
| Trigger type | Select | One of the five trigger events in the Agent 1 brief. Options: Open consultation; Strategic plan; Board / leadership appointment; Speech / public statement; Legislative / regulatory reform |
| Source URL | URL | Direct link to the source. An alert without a source link is a failure. |
| Date published | Date | Date the body published the item |
| Date detected | Date | Date the agent found it |
| Consultation closes | Date | Open consultations only: submission deadline as stated by the body |
| Summary | Text | One paragraph: what happened and why it is a trigger |
| Recommended next action | Text | e.g. initiate Workflow 1 for [body]; update Notion entry and assess for Section 2 revision |
| Status | Status | Human decision point. False alert = feed back into tightening the monitoring queries. Options: New (to do, default); Under review (in progress); Actioned, No action, False alert (complete) |
| Created | Created time | |

One view: "Default view" (table, all properties).

## All rows (10, none archived)

Every alert has Jurisdiction = [Australia](../jurisdictions/australia.md) (Notion page https://app.notion.com/p/70bdcb44d2528346a8fb8142ef002ef7), Status = New, and Consultation closes blank. Every row page body is blank; the content is in the properties.

| ID | Alert | Organisation | Organisation type | Trigger type | Date published | Date detected | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ALERT-1 | ASIC sets 2026–27 financial reporting, audit and sustainability focus areas | ASIC | Securities regulator | Speech / public statement | (blank) | 2026-10-22 | New |
| ALERT-2 | FRC publishes Strategic Plan 2026–27 | FRC | Financial reporting authority | Strategic plan | (blank) | 2026-10-22 | New |
| ALERT-3 | FRC proposes External Reporting Australia standard-setting boards | FRC | Financial reporting authority | Legislative / regulatory reform | 2026-09-18 | 2026-10-22 | New |
| ALERT-4 | CA ANZ proposes climate disclosure regime refinements | CA ANZ | Professional accounting body | Legislative / regulatory reform | 2026-10-08 | 2026-10-22 | New |
| ALERT-5 | CA ANZ announces 2026 office bearers | CA ANZ | Professional accounting body | Board / leadership appointment | 2025-12-12 | 2026-10-22 | New |
| ALERT-6 | CPA Australia announces 2026 board appointments | CPA Australia | Professional accounting body | Board / leadership appointment | 2026-09-30 | 2026-10-22 | New |
| ALERT-7 | CPA Australia proposes climate disclosure regime refinements | CPA Australia | Professional accounting body | Legislative / regulatory reform | 2026-10-08 | 2026-10-22 | New |
| ALERT-8 | IPA responds to climate disclosure regime consultation | IPA | Professional accounting body | Legislative / regulatory reform | 2026-10-07 | 2026-10-22 | New |
| ALERT-9 | ASIC proposes updates to guidance on financial reporting and audit relief | ASIC | Securities regulator | Legislative / regulatory reform | 2026-01-12 | 2026-10-24 | New |
| ALERT-10 | CA ANZ lists open IFRS financial reporting consultations | CA ANZ | Professional accounting body | Open consultation | 2026-09-28 | 2026-10-25 | New |

Organisation links (Stakeholders records in Notion): ASIC https://app.notion.com/p/476dcb44d252825ca89681d68433ab22; FRC https://app.notion.com/p/6badcb44d25283dd81be81b5383f4837; CA ANZ https://app.notion.com/p/381dcb44d25283b6838f01f37be3c878; CPA Australia https://app.notion.com/p/626dcb44d2528331a2ff01e51955bb53; IPA https://app.notion.com/p/63ddcb44d25283a2931d812d700ffe4d.

## Alert detail

### ALERT-1: ASIC sets 2026–27 financial reporting, audit and sustainability focus areas

- Notion page: https://app.notion.com/p/427848416004430481b69429e64262c5
- Organisation: ASIC (Securities regulator)
- Trigger type: Speech / public statement
- Source URL: https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-098mr-asic-sets-financial-reporting-audit-and-sustainability-focus-areas-for-fy-2026-27
- Date published: (blank)
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:40:25Z
- Status: New
- Recommended next action: Speech / public statement: review source for financial reporting relevance
- Summary: ASIC published a statement outlining its 2026–27 focus areas for financial reporting, audit and sustainability reporting. The item quotes ASIC Commissioner Kate O'Rourke on reliable financial information and capital-market transparency and describes surveillance of reporting, audit and sustainability disclosures, making it a Speech / public statement trigger concerning financial reporting, sustainability disclosure and market integrity.

### ALERT-2: FRC publishes Strategic Plan 2026–27

- Notion page: https://app.notion.com/p/7a3c9dfcfc1d4886b7bc15a04b92e500
- Organisation: FRC (Financial reporting authority)
- Trigger type: Strategic plan
- Source URL: https://frc.gov.au/strategic-plan/strategic-plan-2026-27
- Date published: (blank)
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:40:41Z
- Status: New
- Recommended next action: New strategic plan: update Notion entry and assess for Section 2 revision
- Summary: The Financial Reporting Council published its Strategic Plan 2026–27, covering priorities for the remainder of 2026 while supporting the transition to External Reporting Australia. The plan addresses oversight of accounting and auditing standard-setting, financial and sustainability reporting, audit quality, and regulatory developments, making this a Strategic plan trigger relevant to financial reporting oversight.

### ALERT-3: FRC proposes External Reporting Australia standard-setting boards

- Notion page: https://app.notion.com/p/dc7638ca02f546948344835d0f5aecbf
- Organisation: FRC (Financial reporting authority)
- Trigger type: Legislative / regulatory reform
- Source URL: https://frc.gov.au/media-release/establishing-external-reporting-australias-standard-setting-boards
- Date published: 2026-09-18
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:40:53Z
- Status: New
- Recommended next action: Reform proposal: review implications for financial reporting oversight
- Summary: The Financial Reporting Council released a draft determination to establish External Reporting Australia's accounting, auditing and assurance, and sustainability standard-setting boards, with ERA due to commence on 1 December 2026. The source says submissions were open until 15 October 2026; this is logged as a Legislative / regulatory reform proposal affecting financial reporting oversight, not as an open consultation at the run date.

### ALERT-4: CA ANZ proposes climate disclosure regime refinements

- Notion page: https://app.notion.com/p/9ce9e2290ca1419aa63a641d7083ec93
- Organisation: CA ANZ (Professional accounting body)
- Trigger type: Legislative / regulatory reform
- Source URL: https://www.charteredaccountantsanz.com/news-and-analysis/advocacy/policy-submissions/ca-anz-calls-for-stability-in-australias-climate-disclosure-regime
- Date published: 2026-10-08
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:41:10Z
- Status: New
- Recommended next action: Reform proposal: review implications for financial reporting oversight
- Summary: CA ANZ responded to Treasury's consultation on improving the efficiency of Australia's climate-related financial disclosure regime. Its submission supports retaining limited assurance while the regime matures and recommends practical guidance, clearer value-chain boundaries, Registered Company Auditor eligibility changes, and other targeted refinements, making this a Legislative / regulatory reform proposal affecting financial reporting oversight.

### ALERT-5: CA ANZ announces 2026 office bearers

- Notion page: https://app.notion.com/p/f7e6f292c412412eafb6b56b55744d30
- Organisation: CA ANZ (Professional accounting body)
- Trigger type: Board / leadership appointment
- Source URL: https://www.charteredaccountantsanz.com/news-and-analysis/news/2026-ca-anz-office-bearers-announced
- Date published: 2025-12-12
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:41:22Z
- Status: New
- Recommended next action: Leadership appointment: review and assess the relevant Notion entry
- Summary: The Chartered Accountants Australia and New Zealand Council announced Naomi Walsh FCA as CA ANZ President for 2026 and Matthew Green FCA as Vice President for Australia; Julia Fink FCA continued as Vice President for New Zealand. The announcement identifies these elected office bearers, making this a Board / leadership appointment trigger.

### ALERT-6: CPA Australia announces 2026 board appointments

- Notion page: https://app.notion.com/p/537c01d2630f4e4eb1484a2b0f964ac7
- Organisation: CPA Australia (Professional accounting body)
- Trigger type: Board / leadership appointment
- Source URL: https://www.cpaaustralia.com.au/about-cpa-australia/our-organisation/updates-from-the-board/update-from-the-cpa-australia-board-30-september-2026?icid=internal-page-banner---update-from-the-cpa-australia-board
- Date published: 2026-09-30
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:41:44Z
- Status: New
- Recommended next action: Leadership appointment: review and assess the relevant Notion entry
- Summary: CPA Australia announced Warren McRae FCPA as President and Chair, Louise Cox FCPA and Julie Crisp FCPA as Deputy Presidents, and the re-election of Sarah Adam-Gedge and Anthony Wright together with the appointment of Dr Mark Brimble FCPA and Erica Haddon FCPA as directors. The source states that the new office-bearer terms commence on 1 October 2026 and the new director appointments run for three years from that date, making this a Board / leadership appointment trigger.

### ALERT-7: CPA Australia proposes climate disclosure regime refinements

- Notion page: https://app.notion.com/p/9da33e6ddc274300ba1e13b467667a74
- Organisation: CPA Australia (Professional accounting body)
- Trigger type: Legislative / regulatory reform
- Source URL: https://www.cpaaustralia.com.au/-/media/project/cpa/corporate/documents/policy-and-advocacy/consultations-and-submissions/cross-policy/2026/cpa-australia-submission_treasury-cp_improving-the-efficiency-of-climate-related-financial-discl.pdf
- Date published: 2026-10-08
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:41:57Z
- Status: New
- Recommended next action: Reform proposal: review implications for financial reporting oversight
- Summary: CPA Australia's submission to Treasury on improving the efficiency of climate-related financial disclosures recommends practical implementation guidance, support for value-chain and Scope 3 information, retaining limited assurance as the mandatory baseline, modernising the Registered Company Auditor framework, and reconsidering Group 3 requirements. These are proposals concerning the operation and possible future amendment of the climate-related financial disclosure and assurance regime, making this a Legislative / regulatory reform trigger affecting financial reporting oversight.

### ALERT-8: IPA responds to climate disclosure regime consultation

- Notion page: https://app.notion.com/p/73e38bfbbc454f13b0f24440d7ae494d
- Organisation: IPA (Professional accounting body)
- Trigger type: Legislative / regulatory reform
- Source URL: https://www.publicaccountants.org.au/news-advocacy/submissions/treasury-consultation-paper-improving-the-efficiency-of-climate-related-financial-disclosures
- Date published: 2026-10-07
- Date detected: 2026-10-22
- Consultation closes: (blank)
- Created: 2026-10-22T15:42:14Z
- Status: New
- Recommended next action: Reform proposal: review implications for financial reporting oversight
- Summary: The Institute of Public Accountants submitted its views on Treasury's Consultation Paper on improving the efficiency of climate-related financial disclosures, including implications for members likely to fall within Group 3 or supply chains of Groups 1 and 2. The submission responds to proposals concerning the operation of mandatory climate-related financial disclosures, making this a Legislative / regulatory reform trigger affecting financial reporting oversight.

### ALERT-9: ASIC proposes updates to guidance on financial reporting and audit relief

- Notion page: https://app.notion.com/p/a799b5a225214d45ae721b97d2285551
- Organisation: ASIC (Securities regulator)
- Trigger type: Legislative / regulatory reform
- Source URL: https://asic.gov.au/about-asic/news-centre/news-items/asic-proposes-updates-to-guidance-on-financial-reporting-and-audit-relief
- Date published: 2026-01-12
- Date detected: 2026-10-24
- Consultation closes: (blank)
- Created: 2026-10-24T07:10:17Z
- Status: New
- Recommended next action: Reform proposal: review implications for financial reporting oversight
- Summary: ASIC proposed updating Regulatory Guide 43 on financial reports and audit relief to reflect legislative reform, incorporate related ASIC guidance, and simplify the guidance for entities seeking relief from financial record-keeping, financial reporting and audit requirements under the Corporations Act 2001. This is a regulatory reform proposal affecting financial reporting oversight.

### ALERT-10: CA ANZ lists open IFRS financial reporting consultations

- Notion page: https://app.notion.com/p/848a2e0fc18d483698e6c0d0d88ba4f3
- Organisation: CA ANZ (Professional accounting body)
- Trigger type: Open consultation
- Source URL: https://www.charteredaccountantsanz.com/member-services/technical/audit-and-assurance/have-your-say-on-open-consultations
- Date published: 2026-09-28
- Date detected: 2026-10-25
- Consultation closes: (blank)
- Created: 2026-10-25T08:15:48Z
- Status: New
- Recommended next action: Open consultation: initiate Workflow 1 for CA ANZ
- Summary: On 28 September 2026, CA ANZ published a page inviting member input on currently open reporting and audit & assurance consultations. The page lists IASB ED/2025/1 Risk Mitigation Accounting, which proposes amendments to IFRS 9 and IFRS 7, and an IASB post-implementation review of IFRS 9 hedge accounting and related IFRS 7 disclosures; these are open consultations concerning financial reporting and accounting standards.

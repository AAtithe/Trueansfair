# Documents

Source: Notion, https://app.notion.com/p/8dbdcb44d25283febef481129243e2d1. Last edited in Notion: 27 November 2026. Pulled 7 December 2026.

Parent: [Campaign Plan](campaign-plan.md).

## Campaign document set

Four documents make up the campaign's outreach toolkit. Three are complete as templates; one is pending data.

| Document | Audience | Register | Fixed sections | Variable per jurisdiction | Status | File |
| --- | --- | --- | --- | --- | --- | --- |
| A: Core narrative | Regulators and standard-setters | Policy memo | Sections 1, 3, 4, 5 | Section 2 (body-specific statutory analysis) | In progress | See Australia example below |
| B: Investor evidence pack | Investor and sustainable finance networks | Data-led | All | - | Pending IPSOS survey results from SVI | - |
| C: Coalition brief | Civil society (3 variants per jurisdiction) | Persuasive | Shared intro + shared close | Audience variant + jurisdiction-specific hooks | In progress | See Australia example below |
| D: Research summary | Academic and professional networks | Working paper | All except findings section | Section 3 (ratings table + body analysis) | In progress | See Australia example below |

> The Australia examples are outputs from the August 2026 drafting session.

---

## Document architecture

> Understanding which parts of each document are fixed and which change per jurisdiction is essential for efficient production.

> AI agents can be used to prepare briefing documents for specific jurisdictions. See the separate [Agent Briefs](agent-briefs.md) page to find out more.

### **Document A - Core narrative (for regulators & standard setters)**

Sections 1 (the problem and legal argument), 3 (accounting integrity framing), 4 (the ask), and 5 (coalition) are fixed across all jurisdictions.

Section 2 (findings) is entirely jurisdiction-specific: it covers the target body's statute, consistency rating, stated mission, and the specific pressure points identified in the research.

<u>When producing a new jurisdiction's Document A, only Section 2 needs to be drafted from scratch.</u>

> Australia example:
>
> Attachment: `TrueFair_CoreNarrative_Australia_v2.docx` (file held in Notion)

### **Document B - Investor evidence pack (for investors & sustainable finance networks)**

Data-led throughout. The structure is fixed but the content cannot be finalised until the IPSOS investor survey results are published. When results are available, the document should be drafted in a single session using the survey data as the primary source, supplemented by the IFRS Conceptual Framework primary users definition as the analytical counterpoint.

### **Document C - Coalition brief (for civil society actors)**

Three audience variants (governance / investor / accountability) share a common intro and close.

The middle section - the argument from the audience's own frame, and the specific ask - changes per variant. The jurisdiction-specific hooks (named bodies, named individuals, live campaigns the audience is running) are added at the outreach drafting stage by the civil society agent, not hardcoded into the template.

> Australia example:
>
> Attachment: `TrueFair_CoalitionBrief_Australia.docx` (file held in Notion)

### **Document D - Research summary (for academics & professional networks**

Sections 1 (introduction), 2 (methodology), 4 (structural observations), 5 (gaps and invitations), and 6 (conclusion and references) are fixed. Section 3 (findings) is jurisdiction-specific: it contains the ratings table and the detailed body-by-body analysis. The two-statute pattern explanation in Section 2 should be updated if a jurisdiction deviates from the pattern in a structurally significant way.

> Australia example:
>
> Attachment: `TrueFair_ResearchSummary_Australia.docx` (file held in Notion)

**Production sequence for a new jurisdiction:**

1. Complete the Notion jurisdiction database entry (research + ratings)
2. Populate the stakeholder database for the jurisdiction
3. Draft Document A Section 2 (jurisdiction pack generator agent, then human review)
4. Draft Document D Section 3 (jurisdiction pack generator agent, then human review)
5. Draft Document C audience variants (civil society agent, then human review)
6. Hold Document B until IPSOS results are available and jurisdiction is confirmed as an IPSOS survey country

---

## The practitioner guide

The [practitioner guide](https://www.socialvalueint.org/s/Are-Your-Financial-Statements-True-and-Fair-UK-company-guide-nnwc.pdf) is an SVI-authored document that is separate from the 4 campaign documents above. It argues that UK directors already have a legal duty under the Companies Act 2006 (s.393) to consider whether sustainability issues belong in financial statements, and that carbon costs can be recognised as a **balance sheet provision** under FRS 102 / IAS 37 where a constructive obligation exists.

**Role in the campaign:** It is the primary entry point for environmental and climate NGOs - the civil society sub-type not covered by the three coalition brief variants. It reframes NGO advocacy from "regulators should require this" to "your corporate targets could already do this, under existing law, and here is the mechanism."

**Key claims:**

- Directors can create a qualifying provision by making a sufficiently specific public commitment (creating a "constructive obligation" to third parties under IAS 37).
- Applies to current-year carbon costs, not future net-zero pledges (which do not qualify as provisions - confirmed by IFRS Interpretations Committee).
- A note to the accounts is a viable first step: signals intent without immediately hitting the P&L.
- In year two, two years of carbon costs may appear in a single P&L - a consequence directors must understand before committing.

**Limitations:**

- Auditor acceptance of social cost of carbon figures as a "reliable estimate" is not guaranteed and may be contested.
- Whether a board statement genuinely creates a "valid expectation" in third parties is a judgment call, not a mechanical test.
- Commercial implications for smaller companies (creditworthiness, dividend capacity) are not addressed in the guide.

**Jurisdictional gap:** The guide addresses UK law specifically (Companies Act 2006, FRS 102). For non-UK jurisdictions, the equivalent mechanism runs through the local companies act and the local equivalent of IAS 37. No formal legal opinion equivalent to the Bompas KC opinion has been produced for most jurisdictions. This gap should be investigated and logged per jurisdiction as part of the jurisdiction onboarding workflow.

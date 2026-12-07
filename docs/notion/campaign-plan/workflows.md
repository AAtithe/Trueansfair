# Workflows

Source: Notion, https://app.notion.com/p/505dcb44d25283b7867381665e826df9. Last edited in Notion: 27 November 2026. Pulled 7 December 2026.

Parent: [Campaign Plan](campaign-plan.md).

Three core workflows. Each is written as a numbered sequence with a human/agent marker on every step, decision criteria at each human handoff, and a "what good looks like" quality check at the end. Read these before building the agents — the workflow defines what the agent needs to produce, not the other way around.

---

## Workflow 1: Regulator outreach

The repeating unit of work is: **one jurisdiction → one target body → one outreach-ready pack.**

Do not begin this workflow without a live trigger from Workflow 1, Step 1. Outreach without a live window wastes relationship capital.

| Step | Action | Owner | Decision criteria |
| --- | --- | --- | --- |
| 1 | **Trigger check** — has the monitoring agent flagged a live window for this body? | Agent | Window types: open consultation; new strategic plan; board appointment; relevant public speech; legislative reform proposal. No window = do not proceed. |
| 2 | **Identify the right person** — agent searches board lists, speeches, working group rosters, consultation signatories and produces a shortlist with bios | Agent produces; human decides | Choose the senior technical director responsible for financial reporting or sustainability disclosure. Not the chair. The person whose name appears on consultation responses. |
| 3 | **Identify the local carrier** — agent maps coalition partner footprint and existing relationships in the jurisdiction | Agent produces; human confirms | Choose the partner with the warmest existing relationship to the target person or their team. If no warm relationship exists, note that and proceed with cold outreach from SVI. |
| 4 | **Generate jurisdiction pack** — agent drafts three outputs using Notion database entry + core narrative template | Agent | Three outputs: (1) jurisdiction-specific Section 2 for Document A; (2) two-page briefing note for the carrier; (3) draft outreach email from SVI to the target. |
| 5 | **Human review and edit** — read all three drafts; correct errors; an SVI representative edits the outreach email in SVI's voice | Human — non-negotiable | The email is ready when an SVI representative would sign it without further changes. Budget 20–30 minutes if the research is solid. If the draft requires a full rewrite, the Notion data entry is probably incomplete — fix it before re-running the agent. |
| 6 | **Send** — an SVI representative sends the outreach email personally | Human — non-negotiable | Named person, personal email, to a named person. Never scheduled, never automated. |
| 7 | **Log and monitor** — agent records outreach in tracker and sets a 3-week follow-up prompt; monitors target body for any public signal of engagement | Agent | Follow-up fires at 3 weeks if no response logged. Public signals to monitor: speeches, consultation submissions, working group updates referencing the question. |

**What good looks like:** The agent's draft outreach email is in a professional policy-memo register, references the target body's own statutory language, contains no climate-advocacy framing, and makes a specific low-friction ask (a bilateral conversation or written exchange). SVI edits, not rewrites.

---

## Workflow 2: Civil society activation

Two parallel tracks that must be co-ordinated. Track A runs per organisation; Track B runs continuously in the background.

### Track A — Activation (per organisation)

| Step | Action | Owner | Decision criteria |
| --- | --- | --- | --- |
| A1 | **Profile brief** — agent produces current-state brief: what the organisation is working on, recent consultations submitted, public statements by senior staff in last 90 days, alignment with campaign argument | Agent | Brief is ready when it answers: is this organisation currently active, aligned, and receptive? If all three: proceed. If any are unclear: flag for human judgment. |
| A2 | **Message matching** — given profile brief + organisation sub-type + relevant coalition brief variant, agent drafts outreach email | Agent produces; human edits | Draft must: use the organisation's own frame (not the campaign's); reference their current work specifically; make one of four asks (roundtable / consultation submission / survey distribution / use legal argument in own work). Must not use climate-advocacy language without grounding it in the accounting completeness argument. |
| A3 | **Send** — Tier 1 organisations: an SVI representative or named coalition partner sends personally. Tier 2–3: lightly edited agent draft is acceptable | Human sends | Tier 1 = personal email, no exceptions. Tier 2–3 = agent draft acceptable if it reads as personal and passes the framing check. |
| A4 | **Log and monitor** — agent records outreach; monitors for public signal of engagement; triggers follow-up at 3 weeks if no response | Agent | Public signals: social posts, consultation submissions, speeches, event participation. Log all signals against the stakeholder record in Notion. |

### Track B — Co-ordination (continuous)

| Step | Action | Owner | Notes |
| --- | --- | --- | --- |
| B1 | **Consultation calendar tracking** — monitoring agent flags when a regulatory consultation window is opening in a Tier 1 jurisdiction | Agent (monitoring) | Fed by Workflow 1 Step 1. This is the trigger for batch activation. |
| B2 | **Alignment flag** — civil society agent cross-references consultation calendar against each organisation's submission history and engagement cycle | Agent | Output: list of organisations due for activation to land in the consultation window, with recommended outreach timing. |
| B3 | **Batch activation decision** — human reviews alignment flag and decides which organisations to activate, in what order, and who sends | Human | This is the pincer movement decision. The goal is investor networks, pension funds, and academic voices reaching the regulator independently in the same window as the campaign's formal submission. |
| B4 | **Weekly dashboard** — agent produces one-page status across all active civil society relationships | Agent | Dashboard covers: contacted / responded / actively amplifying / gone quiet / submitted to relevant consultation in last 30 days. Reviewed weekly by the team. |

**Framing guardrail (both tracks):** Any draft using "climate emergency," "net zero," "ESG," or "sustainability transition" without grounding the language in the accounting completeness argument must be flagged before sending. This is not optional.

---

## Workflow 3: New jurisdiction onboarding

Run this workflow when promoting a jurisdiction from Tier 2 to Tier 1, or when beginning research on a new jurisdiction.

| Step | Action | Owner | Notes |
| --- | --- | --- | --- |
| 1 | **Research** — identify IOSCO representative, FRC equivalent, and primary professional accounting body. Apply 1–4 consistency rating framework to each. | Human (with agent assistance for source retrieval) | Use the iosco-notion-transfer skill for structured data transfer. Verify all ratings against primary sources. Flag uncertainty explicitly — do not resolve it by assumption. |
| 2 | **Notion entry** — populate jurisdiction database page using live schema | Human validates; agent transfers | Fetch live schema before every write. Follow verbatim transfer rule. Flag encoding artifacts. Never resolve substantive anomalies unilaterally. |
| 3 | **Stakeholder database** — identify and populate Tier 1–3 civil society organisations for the jurisdiction | Human leads; agent assists with profiling | Minimum fields: name, type, priority tier, area of work, website, current campaigns. Tier assignment based on leverage / access / timing criteria from Strategy page. |
| 4 | **Document set** — produce Documents A, C, D for the jurisdiction using jurisdiction pack generator agent | Agent drafts; human reviews | Follow production sequence in Documents page. Document B only if jurisdiction is an IPSOS survey country. |
| 5 | **Tier assignment review** — confirm Tier 1 designation against current team capacity | Human | Do not promote more than 4–5 jurisdictions to Tier 1 simultaneously. If capacity is at limit, log the jurisdiction as "Tier 1 pending" with a review date. |

**What good looks like:** The jurisdiction has a complete Notion database entry with verified ratings, a populated stakeholder database, a complete document set, and at least one identified live window in the engagement calendar.

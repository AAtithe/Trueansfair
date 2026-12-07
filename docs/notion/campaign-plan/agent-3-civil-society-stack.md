# Agent 3: Civil Society Stack

Source: Notion, https://app.notion.com/p/122dcb44d252831f98bd8139a7a62c7b. Last edited in Notion: 27 November 2026. Pulled 7 December 2026.

Parent: [Agent Briefs](agent-briefs.md).

## Purpose

Manages the civil society side of the pincer movement across 20+ organisations per jurisdiction. Three functions: profiling and prioritisation, message matching and outreach drafting, and timing co-ordination with the coalition dashboard.

Build third. The timing co-ordination function depends on the monitoring agent (Agent 1) being live first.

---

## What it produces

**Profiling brief (per organisation):** Current-state brief covering what the organisation is working on, recent consultations submitted, public statements by senior staff in last 90 days, and an alignment assessment (active / adjacent / distant relative to the campaign argument). Updates on a defined schedule.

**Outreach draft (per organisation):** Email that references the organisation's own current work, uses their frame not the campaign's, and makes a specific low-friction ask matched to their sub-type.

**Weekly coalition dashboard:** One-page status across all active civil society relationships: contacted / responded / actively amplifying / gone quiet / submitted to a relevant consultation in the last 30 days.

**What good looks like:** The profiling brief answers the question "is this organisation currently receptive?" without the team having to read anything. The outreach draft reads as if written by someone who has been following the organisation's work. The dashboard fits on one page and tells the team what needs attention this week.

**Failure modes:** Draft uses climate-advocacy framing without accounting completeness grounding (flag before sending). Profile brief is based on stale data (check monitoring frequency). Dashboard omits an organisation that has gone quiet (check logging from Track A Step 4).

---

## Inputs required

- Notion stakeholders database (name, type, Tier, area of work, current campaigns, website) — must be current
- Consultation calendar from the monitoring agent (Agent 1)
- Coalition brief variants (Documents C) for the relevant jurisdiction
- Tier assignments for all active organisations

---

## Build sequence and testing

1. Start with the profiling function only — run for 5 Australian Tier 1 and Tier 2 organisations
2. Validate each profile brief against what you know about the organisation from the stakeholder database
3. Add message matching once profiles are validated — test against one organisation from each sub-type
4. Have an SVI representative read each draft cold: "would edit" / "would rewrite" / "would send as-is." Same standard as Agent 2.
5. Add timing co-ordination and dashboard last — requires monitoring agent to be live
6. Run the full stack for 4 weeks before using for a live consultation window co-ordination

---

## Full prompt

> We are running a global regulatory pressure campaign (the True & Fair project, led by Social Value International) arguing that existing company law already requires directors to account for material externalities in financial statements — without new legislation. The legal basis is a January 2024 opinion by George Bompas KC on the "true and fair view" obligation.

> We are a two-person team. We cannot manage a large civil society coalition manually. We need an agent stack that lets us activate, time, and track engagement across 20+ civil society organisations per jurisdiction, across 4–5 Tier 1 jurisdictions simultaneously.

> **The strategic logic we are executing is a pincer movement.** Regulators receive pressure from two directions at once: formal submissions from us, and independent signals from investor networks, pension funds, governance bodies, and academic voices — all arriving in the same consultation window. The agents need to make that co-ordination possible for a two-person team.

> **Our civil society targets fall into four sub-types, each needing a different entry point:**

> 1\. Governance and directors' duty bodies — entry point is directors' liability and the connection to existing domestic legal opinions on climate risk and directors' duties

> 2\. Investor and sustainable finance networks — entry point is fiduciary duty and the gap between climate disclosure (which exists) and climate cost recognition in accounts (which doesn't)

> 3\. Corporate accountability NGOs — entry point is shareholder resolution leverage; these are background supporters only, not front-facing partners, to protect the campaign's regulatory positioning

> 4\. Academic and professional networks — entry point is the research itself, framed as a working paper inviting peer review, replication, and co-publication

> **Our stakeholder data lives in a Notion database.** Each organisation has: name, type, priority Tier (1–3), area of work, notes on current campaigns, and website.

> **We need the agent stack to do three things:**

> First, profiling and prioritisation: for each target organisation, produce a current-state brief covering what they are working on right now, what consultations they have submitted to in the last 12 months, what their senior people have said publicly in the last 90 days, and whether their current activity is aligned with, adjacent to, or distant from our argument.

> Second, message matching and outreach drafting: given the profile brief, the organisation's sub-type, and the relevant coalition brief variant, draft an outreach email that references the organisation's own current work, uses their frame not ours, and makes a specific low-friction ask. The draft must be good enough for SVI to edit rather than rewrite. It must not use climate-advocacy framing.

> Third, timing co-ordination and coalition dashboard: track consultation calendars of our Tier 1 regulatory targets alongside each civil society organisation's submission history and engagement cycle. Flag when a consultation window is opening and which organisations are due for activation to land in that window. Produce a weekly one-page dashboard.

> **Critical constraints:**

> \- Tier 1 civil society organisations receive a personal email from an SVI representative or a named coalition partner. The agent prepares it; a human sends it.

> \- Tier 2 and Tier 3 organisations can receive a lightly edited agent-assembled draft, but it must read as personal.

> \- Carrier identification is always a human decision. The agent maps the network; it does not choose.

> \- Any draft using "climate emergency," "net zero," "ESG," or "sustainability transition" without grounding it in the accounting completeness argument must be flagged for human review before sending.

> Please design the full civil society agent stack: the architecture across the three functions, the tool stack for a two-person non-technical team, the inputs each agent needs, the human decision points, and the order in which to build and test each component. Include how the civil society stack connects to the regulatory monitoring agent so that timing co-ordination is automatic rather than manual.

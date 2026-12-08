# Agent 1: Monitoring

Source: Notion, https://app.notion.com/p/5c9dcb44d25282fa97ca01f38541ee86. Last edited in Notion: 15 September 2026. Pulled 7 December 2026.

Parent: [Agent Briefs](agent-briefs.md).

## Purpose

Always-on background watcher. Monitors regulatory body websites and consultation portals in tier 1 jurisdictions and alerts the team when a relevant window opens. This is the trigger for Workflow 1 (regulator outreach) and the feed for Workflow 2 Track B (civil society timing co-ordination).

Build this first. It runs in the background, requires no Jeremy time to operate once live, and means you never miss a window.

---

## What it produces

An alert containing: the body name and jurisdiction, the trigger event type, the source URL, the date detected, a one-paragraph summary of the event, and a recommended next action (e.g. "open consultation - initiate Workflow 1 for \[body\]" or "new strategic plan - update Notion entry and assess for Section 2 revision").

**What a working alert looks like:** Specific, sourced, actionable. Names the body, links to the source, explains why it's a trigger, and tells the team what to do next.

**What a failure mode looks like:** Missing a published consultation because the monitoring query was too narrow. Firing a false alert on an unrelated publication. Producing an alert with no source link. If any of these occur, review and tighten the monitoring queries before the next cycle.

---

## Inputs required from Notion

- List of Tier 1 jurisdictions and their target bodies (name + website URL)
- Trigger event taxonomy (defined in the prompt below)
- Monitoring frequency (recommended: daily for consultation portals; weekly for strategic plan and speech monitoring)

---

## Build sequence and testing

1. Run the prompt in a new chat with Australia and one other Tier 1 jurisdiction as the test case
2. Ask the agent to produce a sample alert for a known past event (e.g. the ASIC 2023 greenwashing speech) - verify it identifies the event correctly and formats the alert as specified
3. Run live for two weeks before trusting it for workflow triggering
4. After two weeks, manually cross-check against each target body's website to verify no windows were missed
5. Expand to remaining Tier 1 jurisdictions once validated

---

## Full prompt

> We are running a global regulatory pressure campaign (the True & Fair project, led by Social Value International) arguing that existing company law already requires directors to account for material externalities in financial statements - without new legislation. The legal basis is a January 2024 opinion by George Bompas KC on the "true and fair view" obligation.

> We need to design a monitoring agent that tracks regulatory activity across our tier 1 jurisdictions and alerts us when a relevant window opens. The agent needs to be buildable by a two-person team that is new to AI workflows.

> The Tier 1 jurisdictions are currently: Australia, plus a few others to be confirmed. For each jurisdiction we have: the primary securities regulator (ASIC equivalent), the financial reporting authority (FRC equivalent), and the primary professional accounting body or bodies. These are documented in a Notion database.

> Relevant trigger events are: an open consultation on financial reporting, sustainability disclosure, or accounting standards; publication of a new strategic plan by a target body; a board or leadership appointment at a target body; a speech or public statement by a target body officer touching on market integrity, sustainability disclosure, or accounting standards; and legislative or regulatory reform proposals affecting financial reporting oversight.

> Design the monitoring agent: what it watches, how often, what constitutes a trigger, what the alert looks like, and what tool stack you would recommend for a two-person non-technical team. Include what inputs the agent needs from us to function, and where the human decision point sits after an alert fires.

**Subpage**

- [Monitoring Agent: Design Spec & Instructions (v1, Australia)](agent-1-monitoring-design-spec.md)

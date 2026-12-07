# Agent 2: Jurisdiction Pack Generator

Source: Notion, https://app.notion.com/p/807dcb44d25283e381bb8147dacb51f7. Last edited in Notion: 27 November 2026. Pulled 7 December 2026.

Parent: [Agent Briefs](agent-briefs.md).

## Purpose

Produces the outreach-ready jurisdiction pack when the team decides to approach a specific target body. Triggered by a monitoring agent alert (Workflow 1, Step 4). The pack is a first draft - the agent does the assembly; SVI provides the judgment.

Build second, after the monitoring agent is live and validated.

---

## What it produces

Three documents:

1. Jurisdiction-specific Section 2 for Document A (core narrative) - covering the body's statute, consistency rating, stated mission, and pressure points
2. Two-page briefing note for the local carrier
3. Draft outreach email from SVI to the named individual at the target body

**What a working output looks like:** The draft email is in a professional policy-memo register, references the target body's own statutory language, contains no climate-advocacy framing, and makes a specific low-friction ask. SVI edits, not rewrites. If the SVI reviewer is rewriting, the Notion data entry is probably incomplete - fix it and re-run.

**Failure modes:** Draft uses climate-advocacy language. Draft makes an ask that requires ministerial sign-off (too big). Draft does not reference the body's own statute. Section 2 ratings do not match the Notion database entry. If any of these occur, check the Notion data quality first before adjusting the prompt.

---

## Inputs required

- Notion jurisdiction database entry for the target jurisdiction (full content)
- Name, title, and bio of the target individual
- Name of the local carrier and their relationship to the target
- The trigger event that prompted the outreach (type + brief description)
- Current version of Document A Sections 1, 3, 4, 5 (the fixed sections, for context)

---

## Build sequence and testing

1. Run the prompt with Australia and ASIC as the test case - all data is already in Notion
2. Evaluate the draft email against the quality checklist: policy-memo register / statutory language cited / no climate-advocacy framing / specific low-friction ask
3. Have an SVI representative read the draft cold and score it: "would edit" / "would rewrite" / "would send as-is". Target is "would edit."
4. Run 3–5 test cases across different body types (securities regulator / FRC equivalent / professional body) before using on live outreach
5. Document any prompt adjustments needed between test cases

---

## Full prompt

> We are running a global regulatory pressure campaign (the True & Fair project, led by Social Value International) arguing that existing company law already requires directors to account for material externalities in financial statements - without new legislation. The legal basis is a January 2024 opinion by George Bompas KC on the "true and fair view" obligation.

> We need to design an agent that generates an outreach-ready jurisdiction pack when we decide to approach a target regulatory body. The pack has three components:

> 1\. A jurisdiction-specific Section 2 for our core narrative document (covering the target body's statute, consistency rating, and pressure points - the rest of the document is fixed across jurisdictions)

> 2\. A two-page briefing note for the local carrier (the trusted intermediary who will make the introduction)

> 3\. A draft outreach email from SVI to the named individual at the target body

> The agent's inputs are: the Notion database entry for the jurisdiction; the name and bio of the target individual; the name of the local carrier and their relationship to the target; and any live trigger event that prompted the outreach.

> The critical constraint is that the draft email must be good enough for SVI to edit rather than rewrite - meaning it must be in a professional policy-memo register, must reference the target's own statutory language, must not use climate-advocacy framing, and must make a specific low-friction ask (a bilateral conversation or written exchange, not a policy commitment).

> Please design the pack generator: the prompt architecture, the input format, the output structure, and the quality checks that determine whether a draft is ready for human review. Include how you would test it before using it on a live outreach.

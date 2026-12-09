# Instructions log

What the founder asked for, in order. Key words quoted.

1. Build a CRM for the True and Fair campaign: contacting stakeholders, people putting it in their accounts, how we do it, looking after the team, engagement.
2. Stakeholders: financial regulators, institutional investors, civil society, politicians, the public, human rights activists. "bring the cost of harm into accounts". Reference Jeremy Nicholls's The Accounting Paradox. "create a beautiful front end".
3. Screenshots requested.
4. Refocus: the first build was "over-focused on the voluntary part". The goal is to change paragraph 1.3 so "investor expectations are expectations of financial returns after compensating for any harm done". Early proof points, smaller-portfolio investors, institutional investors (no future returns), insurers (cannot insure). Pressure through countries and IOSCO to the IASB. "Obviously we'll all need transition".
5. Todo list, research agent, visuals.
6. When does the IASB agenda consultation launch; an agent to check periodically and update the CRM.
7. The survey (8,000+ people, 8 countries, 5,633 investors) evidences that paragraph 1.8 is not being met. Regulators worldwide are working with lawyers on 20 countries: market and audit regulators have a public interest remit (efficient markets); allowing accounts without the cost of harm breaches their own rules. "they're the big next 2 approaches".
8. Look at the Trueblood Report (1971 to 73) as the source of paragraph 1.3. Check: nine people, all American, all men; suspected middle class, middle-aged, middle income.
9. Headline focus: institutional investors individually sign up to request a rerun of the survey by IFRS, or IFRS and IOSCO, or the FSB, across all IOSCO members. Routes via UN DESA's GISD and similar networks. "that's the real focus of our campaign, and we need to get that buy-in in order to build into the agenda consultation."
10. Build a change log and context management into the repository so learning is retained beyond chat summarisation.
11. Facts supplied: no anchor asset owners yet. UN DESA hosts the GISD Alliance and is on the steering group. The survey was funded by two funders and run by Ipsos; "we would want to continue to run that". If regulators will not pick it up, "we'll try and add countries to it and get countries to self-fund or partners to self-fund". The 20 legal countries to follow.
12. Build the long list of 30 asset owners. "Start with the GISD asset owners first."
13. Research Allianz and Aviva next.
14. Draft the UN DESA introduction request for the tier 1 five.
15. Draft a direct note to Thallinger at Allianz.
16. Go-live items, "such as neonDB".
17. Neon set up inside Vercel, "as a linked project inside the vercel free section neon-charcoal-ocean". Asked to test the live site again.
18. "do the migration to Neon now".
19. "merge it into production and test live".
20. Raise PR (PR #1 already open for the branch; description updated instead).
21. Draft a direct note to Amanda Blanc at Aviva.
22. Draft a direct note to Marcie Frost at CalPERS.
23. Draft a direct note to Ronald Wuijster at APG (he left APG on 1 March 2026; redirected to ABP, with an advice note to him at Anthos).
24. Draft a direct note to Niklas Ekvall at AP4.
25. Draft notes for the tier 2 asset owners.
26. "add sign-in with Neon Auth now". Then, with production down after the preview upgraded the shared database: "push it to production now".
27. "turn on Neon preview branches now". Reported: sign-in fails with "Invalid origin".
28. "fix it so i dont have to do this" (the trusted domain and preview branches). Declined to provide a Neon API key.
29. Draft notes for the tier 3 asset owners.
30. Update the PR description.
31. Draft the follow-up notes for non-responders.
32. Signed in as admin. "push the preview guard to production".
33. "Draft the 20 legal countries outreach". Blocked on the list of 20; see open questions.
34. "where are all these outreaches saved? can we have a section with pending messages?" Built as the Pending messages screen, loaded from `docs/drafts`.
35. "allowing messaging in and direct from the app". Built through Microsoft 365; off until connected (`docs/mail-setup.md`).
36. "raise PR, test, then merge when all passes". PR #1 (already open) updated to 0.11.0, tested from a clean install (42 pass) and against production, merged into `main` on 4 December 2026.
37. "can you add in an AI chat bot now with a space bar opening in the bottom?" Built as the campaign assistant bar.
38. "add a research agent and a notionconnector. these shoud all be able to read and write". Built as Research mode and the Notion connector; CRM and Notion writes allowed within the controls in decisions.
39. "make it so that notion can be linked by users and then we can pull it all in, i dont want it via vercel". "API key linked" (the Anthropic key is set). Built as the Notion screen: per-member linking and sync into a team library.
40. "when thats all done, raise PR, test and merge when tests passed". PR #2 into the production branch `claude/jolly-fermat-ql8lsc`: 56 tests pass from a clean install, merged 4 December 2026, production live on schema version 8.
41. Ben refused as "not on the campaign team" when registering (expected: add him on the Team screen first).
42. "Raise PR run test merge and approved": nothing left to merge; tests run on production (56 pass).
43. "Can you make it so that anybody with any email can log in for the next 2 weeks?" Built as open sign-up until 18 December 2026.
44. "All merged ?" Yes, production at 47bde29.
45. "Restrict guests from seeing contact details".
46. "add Ben as an admin" (with his email; added through the Team screen, not the repository, to keep personal details out of it).
47. "They would also like to have Monday-style project management and a Monday-style app thing that copies alongside of it and works with it together. Check out the Monday website." Built as Projects (boards with table, kanban, timeline and dashboard views) and a two-way monday.com mirror linked by each member.
48. "No I'd like you to build it on bot intregate", clarified: "I don't want it on their apps, I want it in here, not integrated". monday.com mirror removed; Projects stays in the CRM only, linked to stakeholders.
49. "Yes please", to linking board items to follow-ups, outreach messages and milestones as well. Built.
50. "push it to production and test live". Merged into the production branch with Projects renumbered to schema version 10.
51. "retire main and push the release note to production". "this also looks crap on mobile and doesnt work, overhaul so works on mobile".
52. Confirmed: Ben added as admin.
53. "push it to production" (the second-admin record).
54. Mobile overhaul from 51 built and shipped as 0.15.1; `main` retirement left to the founder (this session cannot delete branches).
55. "the response doesnt come back in text box, run playwright and test it again, must look much better". Fixed and restyled as 0.15.2, tested end to end in Playwright on phone and desktop with a stand-in model.
56. "add in the ability to integrate Fireflies, Granola, any other meeting notes so that meeting notes can be centrally integrated, tracked, and linked back". Then, while building: "Also zoom, teams and google" and "Also to build own notetaker". Built as the Meetings screen (0.15.0): Fireflies, Granola, Zoom, Teams, Google Meet, a webhook for other tools, pasted notes, and our own notetaker in the browser and as a bot.
57. "Raise PR, test, then merge when all passes". Production had moved on to Projects at schema version 10, so meetings became schema version 11 and release 0.16.0; meetings closed to guests, as the inbox and Notion library are.
58. "Merge to main". `main` is retired by decision 54 and production is `claude/jolly-fermat-ql8lsc`, the repository default, so meetings (PR #5) merges there.
59. "Still doesn't work properly, can't scroll up and down, check desktop too. Add deep playwright as standard test for mobile and Felton" ("Felton" read as desktop). Fixed as 0.16.1; browser tests on phone and desktop added to `npm test`.
60. "Improve", after Projects went live. Taken as improving Projects: stuck needs a blocker, a full activity log, admin-only deletion of items with history, board filters, and My work grouped by due date (0.17.0).
61. "Let's also improve visuals". Taken as the Projects screens: colours in the house palette, board cards, timeline by status, dashboard headline, two-column item panel (0.17.0).
62. "Great, please merge". 0.17.0 (Projects controls, filters and visual pass) fast-forwarded into production.
63. "Can we group side bar, improve navigation to make it easier to use and understand the functions" and "Build in how too helper" ("how too" read as "how to"). Built as 0.18.0: the sidebar in seven groups by job, a bar on every screen saying where it sits with a guide for that screen (also on the ? key), and a How to screen with task guides, a first-week plan and a daily routine.
64. "Does the guide function like a click through demo?" Answered no: written steps only. Recommended demos for the three tasks with a sequence and a blocking control.
65. "Build click-through demos for those three". Built as 0.19.0: send a letter, move to Acted, log a meeting.
66. "Merge to production". Production had released its own 0.17.0 (Projects) meanwhile, so these became 0.18.0 and 0.19.0, merged with production and fast-forwarded into `claude/jolly-fermat-ql8lsc`.
67. "on team section, tell me lsat logged in, let me passwrod reset, allow change of own profile etc, go deep and log". Built as 0.20.0: last signed in and last active, an access log, admin-sent and self-service password reset, and My profile.
68. "Merge to production". Production had released 0.18.0 and 0.19.0 (grouped menu, How to, demos) meanwhile, so this became 0.20.0, merged with production and fast-forwarded into `claude/jolly-fermat-ql8lsc`.
69. "how can i give you all the information from a notion project?" Answer: connect the Notion connector, or export as Markdown and upload.
70. "Notion connected, read the True and Fair project". Read through the connector; summarised in `07-notion-workspace.md`, with facts, decisions and open questions in the other context files. "Pr raised?": no; none asked for.
71. "raise PR, test and merge". Production had released 0.15.1 to 0.20.0 meanwhile, so the Notion record became 0.20.1, merged with production, tested and merged into `claude/jolly-fermat-ql8lsc`.
72. "Fix the slow phone browser test then raise PR". Fixed as 0.20.2 (phone screens about 144 to 34 seconds); PR raised into production.
73. "Merge it". PR #10 (0.20.2) merged into `claude/jolly-fermat-ql8lsc`.
74. "pr raised?" No: the 0.18.0 and 0.19.0 merge went straight to production on "Merge to production".
75. "Raise PR, test, then merge when all passes". The branch held nothing production lacked; tested production 0.20.0 instead (104 of 104).
76. "Show me the Profile screen and guide, then raise PR". The screenshot showed the desktop menu overflowing after My profile was added; fixed as 0.20.3 and put through a PR.
77. "raise PR and merge". Production had released the Notion record as 0.20.1 (PR #8) meanwhile, and then the test speed-up as 0.20.2 (PR #10), so the menu fix became 0.20.3, merged with production and merged through PR #9.
78. "PR raised". No pull request existed and none could be raised: the branch and production held the same code after the merge. Production 0.20.0 confirmed live.
79. "test the password reset live". Tested on trueandfair.vercel.app: code delivered in 26 seconds, wrong code refused, real code accepted, no password changed. Expiry is 10 minutes, not 15; screens corrected (0.20.4).
80. "raise PR". Production had released its own 0.20.1 (Notion workspace, PR #8) meanwhile, so the live reset test and expiry fix were renumbered, merged with production and raised as a pull request.
81. "merge when all tests have passed" (PR #11). Production had released 0.20.2 and 0.20.3 (PRs #10 and #9) meanwhile, so this became 0.20.4, merged with production, tested in full and merged.
82. "now you have access to notion, can you pull all of that context and as much info from Notion as possible ?" Pulled the True & Fair space (Campaign Plan, 27 jurisdictions, 65 stakeholders, monitoring alerts, to-dos, open questions, one meeting) into `docs/notion/`, with the synthesis in `docs/context/07-notion.md`.
83. "anything we might have missed? can you also make a notion page so it shows how we have linked it all back and even have click through if possible? DO another run, multi agent, write to do list so nothing is missed". Second pass run as four parallel checks (Notion sweep, other sources, fact check, CRM comparison); Notion page "CRM link map and to-do list" created under True & Fair; master list in `08-todo.md`.
84. "add the Australian stakeholders into the CRM". The 65 Notion organisations load on each deploy from `src/notion-stakeholders.js` (0.21.0).
85. "raise PR". Production had released its own Notion record (0.20.1) meanwhile; merged it in, kept both summaries, renumbered the mirror (now 0.20.5), and raised the pull request into `claude/jolly-fermat-ql8lsc`.
86. "merge when all tests have passed". Production had released 0.20.2, 0.20.3 and 0.20.4 meanwhile; merged them in, the mirror became 0.20.5, tested, then PR #12 merged into `claude/jolly-fermat-ql8lsc`.
87. "what about the app development work and other items listed in notion?" The Projects and Tasks pages about app development are Notion's sample template (checked 9 December 2026); the real development work is SVI's three agents, now on the to-do list with their test plans (0.21.1).

# Open questions

## Needed from the founder

- The legal team's list of 20 jurisdictions (19 loaded as a working set) and who runs the legal work.
- Confirm the investor targets (25 signatories, $2,000bn by 31 March 2027).
- The first five anchor asset owners: none yet. Long list of 30 built (`06-anchor-list.md`); founder to raise access scores where relationships exist.
- Allianz: check Thallinger's March 2025 LinkedIn post against the original before quoting.
- Aviva: check Blanc's "for sure" fragment against the BBC Big Boss Interview (29 September 2026) and the "one in nine" figure against Aviva's release of 18 February 2026, before sending the Blanc note.
- CalPERS: read the 2015 Conceptual Framework letter (the site refused automated download) and confirm whether the 31 December 2020 letter to the IFRS Foundation says the Framework "retains too much of a U.S.-focus".
- ABP: confirm van Wijnen and Bril in post on abp.nl; who now represents APG on the GISD Alliance; whether the UN DESA contact knows Bril.
- AP4: who runs the Swedish Investors for Sustainable Development seat on the GISD Alliance, and whether it reaches the other Swedish funds.
- Tier 2: AP7's GISD membership from a primary source; La Caisse's membership end date; Aware Super CIO (Simon Warner from December 2025) on the page; whether anyone can introduce us to GPIF through the ISSB Investor Advisory Group.
- Quotes taken from search extracts (NYC, AustralianSuper, UniSuper): check against the page before use.
- Second-wave funding: which countries or partners might self-fund an Ipsos wave, and Ipsos's per-country cost.
- The rest of an earlier cut-off message: "Does undermine the principle of".

## Go live (from 4 December 2026)

- Move the Vercel project and the Neon database from the founder's personal Vercel team to the Williams Stanley team. Vercel's Hobby plan is for non-commercial use, and campaign records should not sit in a personal account. Not yet confirmed which plan the personal team is on.
- Preview and production deployments share one Neon database. Turn on Neon preview branches, or a preview deployment can change live data.
- Production deploys from branch `claude/jolly-fermat-ql8lsc`; every push to it goes live, including the weekly watch task. Pick the production branch deliberately.
- Neon free plan: confirm the restore window, and test one restore.
- Sign-in through Neon Auth is provisioned but not wired in. Until it is, Vercel's own deployment protection is the only gate. A custom domain would bypass that protection.
- UK GDPR: legitimate interests assessment, privacy notice, retention rule, data processing agreements with Vercel and Neon.

## Resolved

- Live on Postgres: production (`trueandfair.vercel.app`) deployed from commit 850cb7d on 4 December 2026. Health check, every read route and the CSV export return 200 from London against Neon, with no runtime errors. Writes are proven by the test suite and locally, not yet by a real entry in production.

- Neon region: London (lhr1), confirmed from the Vercel store record (4 December 2026).

- Route into GISD: UN DESA hosts the Alliance and sits on the steering group (4 December 2026).
- First survey: funded by two campaign funders, run by Ipsos. Ipsos continues as research partner (4 December 2026).

## To verify

- Paragraph 1.8 wording against the 2018 Framework text.
- Whether FASB SFAC 1 (1978) dropped Trueblood objective 12 entirely.
- Birth years of the Trueblood members other than Cyert and Edwards.
- Exact month of the 2027 Request for Information.
- Full Monitoring Board membership from a primary source.
- Governance seats for India, Singapore, Colombia, Spain.
- Statutory remit wording for the five mapped regulators (counsel) and for the other 33.
- Publication year of The Accounting Paradox.

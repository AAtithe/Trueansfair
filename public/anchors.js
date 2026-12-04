// Anchor long list for the survey request. Research artefact, researched 4 December 2026.
// Facts carry sources; scores are judgements for the founder to adjust.
// Score = 2 x fit + access + jurisdiction weight (max 20).
// Tier 1: current GISD Alliance asset owners (warm route through UN DESA). Tier 2: former GISD asset owners.
// Tier 3: the 21 highest scoring of the rest. Reserves are listed in docs/context/06-anchor-list.md.
// The `name` must match the CRM stakeholder name so the live stage shows.
const GISD = 'https://www.gisdalliance.org/GISDmembers';
const GISD_2020 = 'https://www.gisdalliance.org/sites/default/files/2020-09/Renewed,%20Recharged%20and%20Reinforced%20(GISD%202020)_vF.pdf';

export const ANCHORS = {
  method: 'Tier first: current GISD Alliance asset owners, reached through UN DESA on our steering group; then former GISD asset owners; then the rest. Within a tier, score = 2 x fit (public stance on universal ownership, externalities, system-level risk or accounting) + access (5 current GISD, 3 former GISD or a seat on the ISSB Investor Advisory Group, 2 public routes only) + jurisdiction weight (5 Monitoring Board, 4 ASAF, 3 survey country, 2 other). Raise access as relationships are found.',
  tiers: { 1: 'GISD member', 2: 'Former GISD', 3: 'Long list' },
  caveat: 'Researched 4 December 2026 from public sources. Assets are rough USD conversions. A quote shows fit, not support: nobody here has been approached. Insurer assets are own-balance-sheet investments (Aviva includes policyholder assets). Where a quote came from a search extract rather than the page itself, it is marked for checking.',
  list: [
    // Tier 1: current GISD asset owners
    { name: 'CalPERS', jur: 'US', country: 'United States', type: 'public pension fund', tier: 1, fit: 5, access: 5, weight: 5, aum_bn: 637,
      why: 'Current GISD member. The only owner found to have written to the IASB on the Conceptual Framework (2015) and on the Third Agenda Consultation. Founding ICGN member.', source: 'https://www.calpers.ca.gov/docs/2015-11-25-conceptual-framework-financial-reporting.pdf' },
    { name: 'ABP', jur: 'EU', country: 'Netherlands', type: 'public pension fund', tier: 1, fit: 5, access: 4, weight: 5, aum_bn: 620,
      why: '"It is not right that companies are able to shift the negative consequences of their operations ... to the environment and society." Policy, March 2024, page 5. Calls itself a universal owner. APG, its manager, holds the GISD seat.', source: 'https://www.abp.nl/content/dam/abp/documenten/beleggen/abp-sustainable-responsible-investment-policy.pdf', caution: 'Sign as ABP, the owner, reached through APG. Ronald Wuijster left APG on 1 March 2026 (now Anthos); APG Asset Management chief executive Alineke van den Berge-Blindenbach from 1 July 2026. ABP targets: Harmen van Wijnen (chair, executive board) and Herman Bril (investments from 1 January 2026, formerly CIO of the UN Joint Staff Pension Fund).' },
    { name: 'AP4 (Fjarde AP-fonden)', jur: 'EU', country: 'Sweden', type: 'national pension buffer fund', tier: 1, fit: 3, access: 5, weight: 5, aum_bn: 93,
      why: 'Holds the Swedish Investors for Sustainable Development seat on GISD. ICGN member. Systemic risk language. Enlarged by AP1 assets from January 2026.', source: 'https://www.ap4.se/globalassets/dokument/policyer/policyer-engelska/ap4-sustainability-policy-dec-2025.pdf', caution: 'Policy (December 2025) advocates "transparent and suitable reporting" from "all pertinent parties". Ekvall in post (August 2026). Reported procurement fine risk, February 2026: keep the ask to evidence.' },
    { name: 'Allianz', jur: 'EU', country: 'Germany', type: 'insurer', tier: 1, fit: 4, access: 5, weight: 5, aum_bn: 880,
      why: 'Board member Gunther Thallinger, 2026: "Governments must make other risks, just like carbon emissions, visible as market factors" and, on climate, "we face a systemic risk to society, and insurability becomes much more difficult." Co-chaired GISD 2019 to 2021. Still in the Net-Zero Asset Owner Alliance.', source: 'https://www.allianz.com/en/mediacenter/news/interviews/260824-we-are-thinking-too-narrowly-about-solutions.html', caution: 'Thallinger leaves the board on 31 December 2026: approach him this month. From January, Tomas Kunzmann (sustainability) and Ludovic Subran (group CIO).' },
    { name: 'Aviva', jur: 'UK', country: 'United Kingdom', type: 'insurer', tier: 1, fit: 4, access: 5, weight: 5, aum_bn: 408,
      why: 'Aviva Investors: stewardship to help "the market to price in externalities that are not yet internalised", including "the true cost of carbon". Amanda Blanc co-chaired the UK Transition Plan Taskforce and links extreme weather to the insurability of homes. About 85% of Aviva Investors\' money is Aviva\'s own.', source: 'https://www.avivainvestors.com/en-gb/views/aiq-short-reads/2022/08/redefining-stewardship/', caution: 'Sign as Aviva plc, not Aviva Investors. Working partner: Aviva Investors policy team.' },
    // Tier 2: former GISD asset owners
    { name: 'GPIF', jur: 'JP', country: 'Japan', type: 'public pension fund', tier: 2, fit: 5, access: 3, weight: 5, aum_bn: 2096,
      why: '"In order to ensure portfolio profitability, it is essential to reduce negative externalities." Former GISD member. Largest pension fund in the world.', source: 'https://www.gpif.go.jp/en/investment/GPIF_ESGReport_FY2023_E_01.pdf' },
    { name: 'AP7 (Sjunde AP-fonden)', jur: 'EU', country: 'Sweden', type: 'national pension fund', tier: 2, fit: 5, access: 3, weight: 5, aum_bn: 158,
      why: 'Former GISD seat holder. As a "long-term universal owner" it drives "the development of norms and standards that affect most companies" (translated).', source: 'https://www.ap7.se/app/uploads/2026/07/ap7-ars-och-hallbarhetsredovisning-2025.pdf' },
    { name: 'CDPQ (La Caisse)', jur: 'CA', country: 'Canada', type: 'public pension investor', tier: 2, fit: 2, access: 3, weight: 4, aum_bn: 397,
      why: 'Former GISD member. Backed the ISSB in 2023 and Canadian standards in 2024.', source: GISD_2020, caution: 'Frames disclosure as financially relevant only: expect resistance to the cost of harm wording.' },
    { name: 'Aware Super', jur: 'AU', country: 'Australia', type: 'superannuation fund', tier: 2, fit: 2, access: 3, weight: 4, aum_bn: 169,
      why: 'Former GISD member as First State Super. Survey country. Responded to Australian sustainability standards consultations.', source: GISD_2020, caution: 'Weak public wording; merger activity in 2026.' },
    // Tier 3
    { name: 'Railpen', jur: 'UK', country: 'United Kingdom', type: 'pension scheme', tier: 3, fit: 5, access: 3, weight: 5, aum_bn: 48,
      why: '"Railpen has long recognised its role as a universal owner." Signed the 2020 investor letter on Paris-aligned accounts. Sits on the ISSB Investor Advisory Group.', source: 'https://www.railpen.com/news-media/2026/railpen-launches-enhanced-systems-stewardship-strategy-for-2026-2030/' },
    { name: 'USS', jur: 'UK', country: 'United Kingdom', type: 'pension scheme', tier: 3, fit: 5, access: 2, weight: 5, aum_bn: 112,
      why: '"Working with other Universal Owners to address the systemic risks we face."', source: 'https://www.uss.co.uk/news-and-views/views-from-uss/2024/05/05282024_uss-is-a-universal-owner' },
    { name: 'Nest', jur: 'UK', country: 'United Kingdom', type: 'workplace pension scheme', tier: 3, fit: 5, access: 2, weight: 5, aum_bn: 84,
      why: 'Investment belief: "have a net positive impact on externalities that affect members\' investments and retirement outcomes." Millions of ordinary savers: the users the Trueblood group never met.', source: 'https://www.nestpensions.org.uk/schemeweb/dam/nestlibrary/nest-sara-2025-26.pdf' },
    { name: 'PFZW', jur: 'EU', country: 'Netherlands', type: 'pension fund', tier: 3, fit: 4, access: 3, weight: 5, aum_bn: 292,
      why: 'Reports on reducing adverse impacts. PGGM, its manager, sits on the ISSB Investor Advisory Group.', source: 'https://www.pfzw.nl/content/dam/pfzw/web/over-ons/zo-beleggen-we/transparant/PFZW-PAI-statement-FY2025.pdf' },
    { name: 'NZ Superannuation Fund', jur: 'NZ', country: 'New Zealand', type: 'sovereign pension fund', tier: 3, fit: 5, access: 2, weight: 4, aum_bn: 56,
      why: 'Then chief executive: "In the long term, those externalities all come home to roost" and "as long as capitalism denies externalities, our voluntary activities can\'t get us out of the bind".', source: 'https://www.nzsuperfund.nz/news-and-media/speech-to-riaa-nz-conference-august-2023-matt-whineray/', caution: 'Speaker has since left; check the successor\'s view.' },
    { name: 'CalSTRS', jur: 'US', country: 'United States', type: 'public pension fund', tier: 3, fit: 4, access: 2, weight: 5, aum_bn: 415,
      why: 'Wrote to the IFRS Foundation (2020, 2021) and the ISSB agenda consultation (2023). "The System\'s investments impact other facets of the global economy."', source: 'https://www.calstrs.com/legislative-regulatory-letters' },
    { name: 'New York City Retirement Systems', jur: 'US', country: 'United States', type: 'public pension funds', tier: 3, fit: 4, access: 2, weight: 5, aum_bn: 326,
      why: 'Describe themselves as "long-term universal owners" with a fiduciary duty to mitigate systemic risk. Opposed the SEC climate rule rescission in 2026.', source: 'https://comptroller.nyc.gov/services/financial-matters/pension/responsible-investing/climate-transition/', caution: 'Quotes from search extracts: check. New Comptroller since January 2026.' },
    { name: 'Pension Fund Association (Japan)', jur: 'JP', country: 'Japan', type: 'pension association', tier: 3, fit: 4, access: 2, weight: 5, aum_bn: 86,
      why: '"Corporate activities that harm society are not conducive to the sustainable enhancement of corporate value, and are not suitable for long-term investment."', source: 'https://www.pfa.or.jp/english/about/investments/files/pfa_statement_investment_FY2024.pdf' },
    { name: 'LGPS Central', jur: 'UK', country: 'United Kingdom', type: 'local government pension pool', tier: 3, fit: 4, access: 2, weight: 5, aum_bn: 133,
      why: '"Many of the systemic risks facing long-term investors cannot be addressed by any single institution acting alone." Takes part in standard-setting dialogue.', source: 'https://www.lgpscentral.co.uk/documents/2025-Annual-Stewardship-Report.pdf', caution: 'Whether a pool can sign for its partner funds is untested.' },
    { name: 'FRR (Fonds de reserve pour les retraites)', jur: 'EU', country: 'France', type: 'public reserve fund', tier: 3, fit: 4, access: 2, weight: 5, aum_bn: 24,
      why: 'Aims to get companies to "mitigate their main negative impacts on the environment and all stakeholders". PRI founding signatory.', source: 'https://www.fondsdereserve.fr/en/responsible-investment', caution: 'Shrinking fund; small.' },
    { name: 'Church of England Pensions Board', jur: 'UK', country: 'United Kingdom', type: 'pension fund', tier: 3, fit: 4, access: 2, weight: 5, aum_bn: 4.7,
      why: 'Signed the 2020 investor letter on Paris-aligned accounts. Moral voice far above its size.', source: 'https://cepb.foleon.com/pensions/responsible-investment-report-2025/' },
    { name: 'National Pension Service (Korea)', jur: 'KR', country: 'Korea', type: 'public pension fund', tier: 3, fit: 3, access: 3, weight: 5, aum_bn: 1147,
      why: 'Sits on the ISSB Investor Advisory Group and the IFRS Sustainability Alliance. Chairman pledged full ESG integration in 2026. Korea has a Monitoring Board seat.', source: 'https://fund.nps.or.kr/eng/riacvt/overview/getOHFE0001M0.do', caution: 'Weak public wording: frames responsible investment as long-run returns.' },
    { name: 'BCI', jur: 'CA', country: 'Canada', type: 'public pension investor', tier: 3, fit: 4, access: 2, weight: 4, aum_bn: 191,
      why: '"We use our position as a universal owner to engage with companies, partners, and policymakers."', source: 'https://www.bci.ca/?p=23305' },
    { name: 'Norges Bank Investment Management', jur: null, country: 'Norway', type: 'sovereign wealth fund', tier: 3, fit: 4, access: 3, weight: 2, aum_bn: 2200,
      why: 'Aims to "minimise negative effects on the environment and society". Commented on the IASB exposure draft on climate in financial statements (2024). ISSB Investor Advisory Group.', source: 'https://www.nbim.no/en/news-and-insights/consultations/', caution: 'Ethics framework paused by the Storting in 2025: politically sensitive; prefers its own letters to coalitions.' },
    { name: 'Caisse des Depots', jur: 'EU', country: 'France', type: 'public financial institution', tier: 3, fit: 3, access: 2, weight: 5, aum_bn: 368,
      why: '"Our role as asset manager is not neutral: it is a lever of influence" (translated). NZAOA founding member.', source: 'https://www.caissedesdepots.fr/sites/ms-cdc-fr/files/2026-07/CDC_RIR_2025_PRODUCTION_FR_MEL_e-access.pdf' },
    { name: 'New York State Common Retirement Fund', jur: 'US', country: 'United States', type: 'public pension fund', tier: 3, fit: 3, access: 2, weight: 5, aum_bn: 307,
      why: '"As a long-term owner that invests across all sectors of the economy." Comptroller re-elected November 2026.', source: 'https://www.osc.ny.gov/files/common-retirement-fund/pdf/esg-strategy-report.pdf' },
    { name: 'Border to Coast Pensions Partnership', jur: 'UK', country: 'United Kingdom', type: 'local government pension pool', tier: 3, fit: 3, access: 2, weight: 5, aum_bn: 160,
      why: 'Treats climate as a systemic risk to long-term value. Now 18 partner funds.', source: 'https://www.bordertocoast.org.uk/wp-content/uploads/2026/01/Border-to-Coast-Corporate-Governance-Voting-Guidelines-2026-final-external-1.pdf', caution: 'Pool signing for partner funds is untested.' },
    { name: 'Keva', jur: 'EU', country: 'Finland', type: 'public pension fund', tier: 3, fit: 3, access: 2, weight: 5, aum_bn: 86,
      why: '"Climate change and biodiversity loss are systemic risks, and we must take action to prevent their progression."', source: 'https://kevatyonantajalle.keva.fi/globalassets/2-tiedostot/kevas-responsibility-kpis-2025.pdf' },
    { name: 'ERAFP', jur: 'EU', country: 'France', type: 'public pension fund', tier: 3, fit: 3, access: 2, weight: 5, aum_bn: 62,
      why: 'Whole portfolio managed to a responsible investment policy founded on public service values. NZAOA member.', source: 'https://www.rafp.fr/en/about-us/about-us' },
    { name: 'Previ', jur: 'BR', country: 'Brazil', type: 'pension fund', tier: 3, fit: 3, access: 2, weight: 5, aum_bn: 56,
      why: 'Its chief investment officer was elected to the PRI Board in 2025. Assessed itself against IFRS S1 and S2. Brazil has a Monitoring Board seat.', source: 'https://relatorio.previ.com.br/2025/pdf/Previ_RA2025.pdf', caution: 'Brazil made sustainability disclosure optional in 2026.' },
    { name: 'GIC', jur: 'SG', country: 'Singapore', type: 'sovereign wealth fund', tier: 3, fit: 4, access: 2, weight: 3, aum_bn: null,
      why: 'Expects sustainability and returns to align "as market externalities are priced in". Survey country.', source: 'https://report.gic.com.sg/sustainability.html', caution: 'Does not disclose assets; rarely signs public letters.' },
  ],
};

// Anchor long list for the survey request. Research artefact: facts carry sources;
// scores are judgements for the founder to adjust. Score = 2 x fit + access + weight (max 20).
// Tier 1: current GISD Alliance asset owners (warm route through UN DESA). Tier 2: former GISD asset owners.
// Tier 3: everyone else, ranked by score.
const GISD = 'https://www.gisdalliance.org/GISDmembers';
const GISD_2020 = 'https://www.gisdalliance.org/sites/default/files/2020-09/Renewed,%20Recharged%20and%20Reinforced%20(GISD%202020)_vF.pdf';

export const ANCHORS = {
  method: 'Tier first: current GISD Alliance asset owners, reached through UN DESA on our steering group; then former GISD asset owners; then the rest. Within a tier, score = 2 x fit (public stance on universal ownership, system-level risk, externalities or accounting) + access (route in) + jurisdiction weight (5 Monitoring Board, 4 ASAF, 3 survey country, 2 other). Adjust access as relationships are found.',
  tiers: { 1: 'GISD member', 2: 'Former GISD', 3: 'Long list' },
  caveat: 'Provisional: GISD tiers from the Alliance members page (read 4 December 2026) and its 2020 report. The Alliance itself called in 2020 for the G20 to ask the IASB and FASB to integrate material sustainability disclosures into accounting standards. Assets and fit evidence for tier 3 are being researched; nothing here is a signal of support.',
  list: [
    { name: 'CalPERS', country: 'United States', type: 'public pension fund', tier: 1, fit: 3, access: 5, weight: 5, aum_bn: null, why: 'Current GISD member, chief executive on the Alliance.', source: GISD },
    { name: 'AP4 (Fjarde AP-fonden)', country: 'Sweden', type: 'national pension buffer fund', tier: 1, fit: 3, access: 5, weight: 5, aum_bn: null, why: 'Holds the Swedish Investors for Sustainable Development seat on GISD.', source: GISD },
    { name: 'Allianz', country: 'Germany', type: 'insurer', tier: 1, fit: 3, access: 5, weight: 5, aum_bn: null, why: 'Current GISD member; co-chaired the Alliance 2019 to 2021. Insurer: speaks to insurability as well as returns.', source: GISD },
    { name: 'Aviva', country: 'United Kingdom', type: 'insurer', tier: 1, fit: 3, access: 5, weight: 5, aum_bn: null, why: 'Current GISD member. Insurer in a Monitoring Board and survey country.', source: GISD },
    { name: 'ABP (via APG)', country: 'Netherlands', type: 'public pension fund', tier: 1, fit: 3, access: 4, weight: 5, aum_bn: null, why: 'APG Asset Management holds the GISD seat and invests for ABP. The signature must come from ABP, the asset owner.', source: GISD, caution: 'APG is the manager, not the owner: route through APG to ABP.' },
    { name: 'GPIF', country: 'Japan', type: 'public pension fund', tier: 2, fit: 3, access: 3, weight: 5, aum_bn: null, why: 'Former GISD member (2020 list). Describes itself as a universal owner.', source: GISD_2020 },
    { name: 'CDPQ', country: 'Canada', type: 'public pension investor', tier: 2, fit: 3, access: 3, weight: 4, aum_bn: null, why: 'Former GISD member (2020 list).', source: GISD_2020 },
    { name: 'Aware Super', country: 'Australia', type: 'superannuation fund', tier: 2, fit: 3, access: 3, weight: 4, aum_bn: null, why: 'Former GISD member as First State Super (2020 list). Survey country.', source: GISD_2020 },
    { name: 'AP7 (Sjunde AP-fonden)', country: 'Sweden', type: 'national pension fund', tier: 2, fit: 3, access: 3, weight: 5, aum_bn: null, why: 'Represented the Swedish investors seat on GISD in 2020.', source: GISD_2020 },
  ],
};

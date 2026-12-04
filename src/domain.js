// Campaign domain: who we engage, what we ask of them, and how progress is measured.
// Two tracks:
//   adoption  - reporting entities bringing the cost of harm into their own accounts
//   advocacy  - everyone whose support makes that normal: regulators, investors,
//               politicians, civil society, human rights groups, the public

export const SEGMENTS = {
  company: {
    label: 'Reporting entity',
    track: 'adoption',
    ask: 'Recognise material costs of harm in the financial statements, using the true and fair requirement and IAS 37 constructive obligations.',
  },
  regulator: {
    label: 'Financial regulator',
    track: 'advocacy',
    ask: 'Confirm that a true and fair view requires material costs of harm to be recognised, and say so in guidance and enforcement.',
  },
  standard_setter: {
    label: 'Standard setter',
    track: 'advocacy',
    ask: 'Clarify through interpretation or education material that IAS 37 already captures constructive obligations arising from harm.',
  },
  investor: {
    label: 'Institutional investor',
    track: 'advocacy',
    ask: 'Ask investee boards and auditors how costs of harm are reflected in reported profit, and vote accordingly.',
  },
  auditor: {
    label: 'Auditor',
    track: 'advocacy',
    ask: 'Challenge clients on unrecognised obligations for harm when forming the true and fair opinion.',
  },
  politician: {
    label: 'Politician',
    track: 'advocacy',
    ask: 'Champion the principle that profit should be stated after the cost of harm, reducing the burden that falls on taxpayers.',
  },
  civil_society: {
    label: 'Civil society',
    track: 'advocacy',
    ask: 'Use the true and fair argument in campaigns and submissions, and hold companies to account for harm left off the balance sheet.',
  },
  human_rights: {
    label: 'Human rights advocate',
    track: 'advocacy',
    ask: 'Connect do no harm duties to accounting recognition, so remediation obligations show up as liabilities.',
  },
  academic: {
    label: 'Academic',
    track: 'advocacy',
    ask: 'Build the evidence base and teach the next generation of accountants that harm is a cost.',
  },
  media: {
    label: 'Media',
    track: 'advocacy',
    ask: 'Explain to the public why reported profit can overstate value when harm is left out.',
  },
  public: {
    label: 'Member of the public',
    track: 'advocacy',
    ask: 'Sign up, share the argument and ask pension funds and MPs where they stand.',
  },
};

export const TRACKS = {
  adoption: ['identified', 'contacted', 'engaged', 'committed', 'in_accounts', 'assured'],
  advocacy: ['identified', 'contacted', 'engaged', 'supportive', 'champion'],
};

export const STAGE_LABELS = {
  identified: 'Identified',
  contacted: 'Contacted',
  engaged: 'Engaged',
  committed: 'Committed',
  in_accounts: 'In the accounts',
  assured: 'Assured',
  supportive: 'Supportive',
  champion: 'Champion',
  declined: 'Declined',
};

// Stages from which a stakeholder counts as a success for the track.
export const SUCCESS_STAGES = { adoption: ['in_accounts', 'assured'], advocacy: ['supportive', 'champion'] };

export const STANCES = ['opposed', 'sceptical', 'neutral', 'sympathetic', 'advocate'];

export const CHANNELS = {
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
  roundtable: 'Roundtable',
  event: 'Event or talk',
  webinar: 'Webinar',
  consultation: 'Consultation response',
  letter: 'Letter',
  linkedin: 'LinkedIn',
  media: 'Media piece',
  book: 'Book shared',
};

export const OUTCOMES = {
  no_response: { label: 'No response', weight: 1 },
  spoke: { label: 'Conversation held', weight: 4 },
  objection: { label: 'Objection raised', weight: 3 },
  interested: { label: 'Interested', weight: 8 },
  agreed: { label: 'Agreed to act', weight: 12 },
  declined: { label: 'Declined', weight: 0 },
};

export const RECOGNITION_METHODS = {
  provision: 'IAS 37 provision',
  contingent: 'Contingent liability note',
  impairment: 'Impairment of assets',
  true_and_fair: 'True and fair disclosure',
  other: 'Other',
};

export function trackFor(segment) {
  return SEGMENTS[segment]?.track ?? 'advocacy';
}

export function stagesFor(segment) {
  return [...TRACKS[trackFor(segment)], 'declined'];
}

export function stageIndex(segment, stage) {
  return TRACKS[trackFor(segment)].indexOf(stage);
}

// Engagement: recency-weighted value of interactions in the last 90 days, plus credit
// for how far along the track the stakeholder is. 0 to 100.
const HALF_LIFE_DAYS = 30;
const WINDOW_DAYS = 90;

export function engagementScore(stakeholder, activities, now = new Date()) {
  if (stakeholder.stage === 'declined') return { score: 0, band: 'cold' };
  let total = 0;
  for (const a of activities) {
    const age = (now - new Date(a.occurred_at)) / 86_400_000;
    if (age < 0 || age > WINDOW_DAYS) continue;
    const base = OUTCOMES[a.outcome]?.weight ?? 0;
    const inbound = a.direction === 'inbound' ? 1.5 : 1;
    total += base * inbound * Math.pow(0.5, age / HALF_LIFE_DAYS);
  }
  const stages = TRACKS[trackFor(stakeholder.segment)];
  const idx = Math.max(0, stages.indexOf(stakeholder.stage));
  total += (idx / (stages.length - 1)) * 30;
  const score = Math.min(100, Math.round(total));
  return { score, band: score >= 40 ? 'hot' : score >= 15 ? 'warm' : 'cold' };
}

// Priority to persuade: high influence and not yet on side.
export function priority(stakeholder) {
  const stanceGap = 4 - Math.max(0, STANCES.indexOf(stakeholder.stance ?? 'neutral'));
  return (stakeholder.influence ?? 3) * (stanceGap + 1);
}

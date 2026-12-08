// Campaign domain. One goal, seven workstreams, one stage ladder.
//
// The goal is a single sentence change to the IFRS Conceptual Framework. Everything else
// exists to create the pressure that gets it made: proof that it can be done, investors and
// insurers saying it must be done, and jurisdictions and IOSCO carrying that to the IASB.

// Open sign-up: until this UTC time, anyone with a verified email can sign in as a guest (not an
// admin) and their access ends at the same moment. Founder's instruction of 4 December 2026: "anybody
// with any email can log in for the next 2 weeks". OPEN_SIGNUP_UNTIL in the environment overrides it;
// set it to an empty string to close sign-up early.
export const OPEN_SIGNUP_UNTIL = '2026-12-18 23:59:59';
export function openSignupUntil() {
  const v = process.env.OPEN_SIGNUP_UNTIL ?? OPEN_SIGNUP_UNTIL;
  if (!v) return null;
  const end = Date.parse(v.replace(' ', 'T') + (v.endsWith('Z') ? '' : 'Z'));
  return Number.isNaN(end) || end <= Date.now() ? null : v;
}
// A guest is someone who joined through open sign-up and has not been kept on by an admin.
export const isGuest = (m) => Boolean(m?.access_until) && !m.is_admin;

// What guests may not see: contact details of the people the campaign deals with, and of the team.
// Values under these keys are blanked in every API response to a guest; contact records keep only
// who and what, not how to reach them.
export const GUEST_HIDDEN_KEYS = new Set(['email', 'phone', 'to_email', 'from_email', 'from_name', 'contact_email', 'contact_phone', 'mailbox', 'send_from', 'cc', 'bcc']);
// Areas guests cannot open at all: inbound mail (addresses, signatures, private replies), the
// team's Notion library (unstructured, may hold anything) and meetings (attendee emails, transcripts
// of private conversations; a guest's own linked tool would also feed the shared register).
export const GUEST_BLOCKED = [/^\/api\/inbox/, /^\/api\/notion\/(pages|page)$/, /^\/api\/meetings/];

// The team access log (member_events). Labels are what the Team screens show.
export const MEMBER_EVENTS = {
  signed_in: 'Signed in',
  first_sign_in: 'First sign-in; account linked',
  joined_guest: 'Joined as a guest through open sign-up',
  sign_in_refused: 'Sign-in refused',
  signed_out: 'Signed out',
  password_reset_sent: 'Password reset code sent by an admin',
  password_reset_requested: 'Password reset code requested',
  password_reset: 'Password reset with an emailed code',
  password_changed: 'Password changed',
  profile_updated: 'Profile updated',
  member_added: 'Added to the team',
  member_updated: 'Membership changed by an admin',
};
// A request after this long without one starts a new visit, logged as a sign-in. Tokens last 15 minutes
// and the app refreshes them while open, so 30 minutes idle means the person came back.
export const VISIT_GAP_MINUTES = 30;
// IP address and device are personal data: kept 12 months, then blanked. The event itself stays.
export const ACCESS_DETAIL_RETENTION_DAYS = 365;

export const accessEnded = (m) => Boolean(m?.access_until) && Date.parse(m.access_until.replace(' ', 'T') + 'Z') <= Date.now();

export const GOAL = {
  title: 'Amend paragraph 1.3 of the IFRS Conceptual Framework',
  current: 'Investors, lenders and other creditors decide on the returns they expect. Those expectations rest on the amount, timing and uncertainty of future net cash inflows to the entity, and on management\'s stewardship. Harm the entity causes but does not pay for sits outside that picture.',
  proposed: 'Investor expectations are expectations of financial returns after compensating for any harm done.',
  why: 'Returns that depend on uncompensated harm are not returns. They are transfers from society, and they are borrowed from the future returns of the same diversified investors.',
};

export const WORKSTREAMS = {
  proof: {
    label: 'Proof points',
    phase: 'evidence',
    summary: 'Businesses that have paid for harm, provided for it, or disclosed it.',
    acted: 'Compensated for harm, recognised a provision, or disclosed the cost of harm in its accounts',
  },
  investors: {
    label: 'Investor pressure',
    phase: 'evidence',
    summary: 'Asset owners and managers, large and small, asking why returns are reported before harm.',
    acted: 'Publicly called for returns after harm, signed the investor letter, or asked investees to report it',
  },
  insurers: {
    label: 'Insurers',
    phase: 'evidence',
    summary: 'The industry that cannot insure a world where harm is unpriced.',
    acted: 'Stated publicly that unpriced harm threatens insurability, or made a formal submission',
  },
  coalition: {
    label: 'Coalition',
    phase: 'evidence',
    summary: 'Civil society, human rights advocates, academics, auditors, media and the public.',
    acted: 'Public support, a consultation submission, or published work making the case',
  },
  jurisdictions: {
    label: 'Jurisdictions',
    phase: 'governance',
    summary: 'Governments, securities regulators, endorsement bodies and national standard setters.',
    acted: 'Formally asked the IASB, or raised it through the Monitoring Board, ASAF or IOSCO',
  },
  iosco: {
    label: 'IOSCO route',
    phase: 'governance',
    summary: 'IOSCO committees and the Monitoring Board, back to member governments.',
    acted: 'Raised the change in an IOSCO committee or at the Monitoring Board',
  },
  ifrs: {
    label: 'IFRS Foundation and IASB',
    phase: 'decision',
    summary: 'Board members, staff, Trustees and advisory bodies.',
    acted: 'Moved the change onto the agenda, research pipeline or a published consultation',
  },
};

export const SEGMENTS = {
  company: { label: 'Business', workstream: 'proof', ask: 'Show it can be done: compensate for harm, provide for it under IAS 37, or disclose it. Let us cite you.' },
  investor_institutional: { label: 'Institutional investor', workstream: 'investors', ask: 'Sign the request for the IFRS Foundation, with IOSCO, to survey primary users across every IOSCO member jurisdiction. Your beneficiaries were asked in eight countries; the Board should ask them everywhere.' },
  investor_network: { label: 'Investor network', workstream: 'investors', ask: 'Carry the survey request to your members, host the signing, and publish the signatory count.' },
  investor_portfolio: { label: 'Smaller portfolio investor', workstream: 'investors', ask: 'Ask your portfolio companies what they would report after compensating for harm, and publish the answers.' },
  insurer: { label: 'Insurer', workstream: 'insurers', ask: 'Say publicly that unpriced harm makes risk uninsurable, and back the change to paragraph 1.3.' },
  government: { label: 'Government', workstream: 'jurisdictions', ask: 'Ask the IFRS Foundation, through your Monitoring Board or IOSCO members, to amend paragraph 1.3.' },
  securities_regulator: { label: 'Securities regulator', workstream: 'jurisdictions', ask: 'Raise the change in IOSCO and with the Monitoring Board as a matter of investor protection.' },
  standard_setter: { label: 'National standard setter or endorsement body', workstream: 'jurisdictions', ask: 'Put the change to the IASB through ASAF and the agenda consultation.' },
  politician: { label: 'Politician', workstream: 'jurisdictions', ask: 'Press your government to back the change: harm left out of profit is a bill left for taxpayers.' },
  iosco: { label: 'IOSCO body', workstream: 'iosco', ask: 'Table the change in committee and carry it to the Monitoring Board.' },
  ifrs_body: { label: 'IFRS Foundation or IASB', workstream: 'ifrs', ask: 'Add a project to revisit paragraph 1.3 in the next agenda consultation.' },
  professional_body: { label: 'Professional accounting body', workstream: 'jurisdictions', ask: 'Tell your members that accounts which leave out material, reasonably estimable harm do not give a true and fair view, and put the question of what users need into your response to the agenda consultation.' },
  governance_body: { label: 'Governance, legal or industry body', workstream: 'coalition', ask: 'Brief directors that the true and fair duty already reaches material harm, and back a survey of what users actually need before the agenda consultation.' },
  think_tank: { label: 'Think tank or policy institute', workstream: 'coalition', ask: 'Publish the accounting integrity argument and submit to the agenda consultation: returns that depend on uncompensated harm are not returns.' },
  auditor: { label: 'Auditor', workstream: 'coalition', ask: 'Support the change publicly and challenge clients on unrecognised obligations for harm.' },
  civil_society: { label: 'Civil society', workstream: 'coalition', ask: 'Submit to the agenda consultation and use the argument in your campaigns.' },
  human_rights: { label: 'Human rights advocate', workstream: 'coalition', ask: 'Connect do no harm duties to the definition of return. Submit to the consultation.' },
  academic: { label: 'Academic', workstream: 'coalition', ask: 'Publish the evidence and the drafting. Give the change intellectual cover.' },
  media: { label: 'Media', workstream: 'coalition', ask: 'Explain why a profit figure before harm misleads everyone who relies on it.' },
  public: { label: 'Member of the public', workstream: 'coalition', ask: 'Ask your pension fund and your MP where they stand.' },
};

export const STAGES = ['identified', 'contacted', 'engaged', 'supportive', 'committed', 'acted'];
export const ALL_STAGES = [...STAGES, 'declined'];

export const STAGE_LABELS = {
  identified: 'Identified',
  contacted: 'Contacted',
  engaged: 'Engaged',
  supportive: 'Supportive',
  committed: 'Committed to act',
  acted: 'Acted',
  declined: 'Declined or opposed',
};

export const SUPPORT_STAGES = ['supportive', 'committed', 'acted'];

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
  introduction: 'Introduction made',
};

export const OUTCOMES = {
  no_response: { label: 'No response', weight: 1 },
  spoke: { label: 'Conversation held', weight: 4 },
  objection: { label: 'Objection raised', weight: 3 },
  interested: { label: 'Interested', weight: 8 },
  agreed: { label: 'Agreed to act', weight: 12 },
  declined: { label: 'Declined', weight: 0 },
};

export const ACTION_TYPES = {
  compensation: 'Compensation paid for harm',
  provision: 'IAS 37 provision recognised',
  disclosure: 'Note disclosure of cost of harm',
  public_statement: 'Public statement',
  letter_signed: 'Signed the campaign letter',
  survey_request: 'Signed the request to rerun the survey',
  consultation: 'Consultation submission',
  formal_request: 'Formal request to IASB or IFRS Foundation',
  committee_raised: 'Raised in committee (IOSCO, Monitoring Board, ASAF)',
  agenda: 'Added to IASB agenda or pipeline',
  publication: 'Research or article published',
  other: 'Other',
};

export const IFRS_STATUS = {
  required: 'IFRS required for listed companies',
  permitted: 'IFRS permitted',
  converged: 'Converged or local IFRS-based',
  not_used: 'Not used',
};

export const MILESTONE_STATUS = ['not_started', 'in_progress', 'at_risk', 'done'];

// Metrics a milestone can track automatically.
export const METRICS = {
  'acted:proof': 'Proof points that have acted',
  'acted:investors': 'Investors that have acted',
  'acted:insurers': 'Insurers that have acted',
  'acted:coalition': 'Coalition members that have acted',
  'acted:jurisdictions': 'Jurisdiction stakeholders that have acted',
  'acted:iosco': 'IOSCO bodies that have acted',
  'acted:ifrs': 'IFRS bodies that have acted',
  'support:investors': 'Investors supportive or better',
  aum: 'Investor and insurer assets behind the change (USD bn)',
  jurisdictions_acted: 'Jurisdictions with a formal action',
  survey_signatories: 'Institutional investors signed the survey request',
  survey_aum: 'Assets behind the survey request (USD bn)',
  legal_opinions: 'Regulator remits with a final legal opinion',
  legal_raised: 'Regulators formally put on notice',
};

// The public interest legal route. Market regulators and audit or accounting regulators
// each carry a statutory public interest remit. The argument: accounts that leave out the
// cost of harm misprice capital, so allowing them undermines the efficient markets those
// remits require.
export const LEGAL_BODY_TYPES = {
  market: 'Market regulator',
  audit: 'Audit and accounting regulator',
};

// Ordered. Each step needs the one before it to be real.
export const LEGAL_STATUS = {
  not_started: 'Not started',
  remit_mapped: 'Remit mapped',
  counsel_instructed: 'Counsel instructed',
  opinion_draft: 'Opinion in draft',
  opinion_final: 'Opinion final',
  raised: 'Put to the regulator',
  responded: 'Regulator responded',
};

export const LEGAL_CONCLUSIONS = {
  breach_arguable: 'Breach arguable',
  breach_strong: 'Breach strongly arguable',
  weak: 'Weak case',
  no_breach: 'No breach',
};

export const workstreamFor = (segment) => SEGMENTS[segment]?.workstream ?? 'coalition';
export const stageIndex = (stage) => STAGES.indexOf(stage);

// Engagement: recency-weighted value of interactions in the last 90 days, plus credit
// for stage reached. 0 to 100.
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
  total += (Math.max(0, stageIndex(stakeholder.stage)) / (STAGES.length - 1)) * 30;
  const score = Math.min(100, Math.round(total));
  return { score, band: score >= 40 ? 'hot' : score >= 15 ? 'warm' : 'cold' };
}

// Priority to persuade: high influence and not yet on side.
export function priority(stakeholder) {
  const stanceGap = 4 - Math.max(0, STANCES.indexOf(stakeholder.stance ?? 'neutral'));
  return (stakeholder.influence ?? 3) * (stanceGap + 1);
}

// How much a jurisdiction can move the IASB, 1 upwards.
export function governanceWeight(j) {
  return 1 + (j.monitoring_board ? 3 : 0) + (j.asaf ? 2 : 0) + (j.iosco_board ? 1 : 0);
}

export function jurisdictionPriority(j) {
  return governanceWeight(j) * (j.receptiveness ?? 3);
}

// ---------- pending messages ----------
export const MESSAGE_STATUS = { draft: 'Draft', ready: 'Ready to send', sending: 'Sending', sent: 'Sent', cancelled: 'Cancelled' };
export const MESSAGE_KINDS = {
  note: 'Note', introduction: 'Introduction request', advice: 'Advice request', follow_up: 'Follow-up', reply: 'Reply', legal: 'Legal route', other: 'Other',
};
export const MESSAGE_CHANNELS = ['email', 'letter', 'linkedin'];
// Ten working days between contacts (docs/drafts/follow-ups.md).
export const FOLLOW_UP_DAYS = 14;
// A message cannot be marked sent while it still carries a [placeholder].
export const PLACEHOLDER = /\[[^\]\n]{1,200}\]/;

const SIGN_OFF = 'With best wishes,\n\n[Your name]';

// The next contact in the follow-up sequence, from docs/drafts/follow-ups.md. step is 1, 2 or 3.
// lines are the fund's own "new things" (two per fund for tiers 1 and 2), when there are any.
export function followUpDraft(step, { subject, recipient, organisation, lines = [] }) {
  const thread = subject.startsWith('Re: ') ? subject : `Re: ${subject}`;
  const first = recipient.split(',')[0];
  if (step === 1) {
    return {
      subject: thread,
      body: [`Dear ${first},`, lines[0] ?? '[NEW THING: a name that has signed, or a second line in the fund\'s own words.]',
        'The request is short and asks for evidence, not for a change to any standard. I have attached it again. Would you, or a colleague, have 20 minutes in the next few weeks?',
        SIGN_OFF].join('\n\n'),
    };
  }
  if (step === 2) {
    return {
      subject: thread,
      body: [`Dear ${first},`, lines[1] ?? '[SECOND NEW THING: one sentence.]',
        'We aim to put the first signatures to the IFRS Foundation by 31 March 2027, before its next agenda consultation is drafted. If this sits better with a colleague, I would be grateful for a name. Otherwise ten minutes by phone would be enough.',
        SIGN_OFF].join('\n\n'),
    };
  }
  return {
    subject: `A request to ${organisation ?? '[fund]'} about what investors need from company accounts`,
    recipient: '[Working-level contact named in the draft]',
    body: ['Dear [working-level contact],',
      `I wrote to ${first} recently about a short request we are asking asset owners to sign. It asks the IFRS Foundation, with IOSCO, to survey what users of company accounts need, across every IOSCO member jurisdiction. Our 2026 survey of 5,633 investors in eight countries found that 70% want the cost of harm in company accounts. [Names] have signed so far.`,
      `I imagine it has not reached the right desk. Could you tell me who at ${organisation ?? '[fund]'} should consider it? I attach the request and the survey summary. I will not write again on this before [revisit date], so that it does not become a burden.`,
      SIGN_OFF].join('\n\n'),
  };
}

// Projects: Monday-style work boards held in the CRM. Status and priority labels follow Monday's
// familiar defaults so the team reads them without training.
export const BOARD_STATUS = { not_started: 'Not started', working_on_it: 'Working on it', stuck: 'Stuck', done: 'Done' };
export const BOARD_PRIORITY = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
export const GROUP_COLOURS = ['blue', 'green', 'purple', 'orange', 'red', 'teal', 'brass', 'grey'];

// ---------- meetings ----------
// Where meeting notes come from. Linked sources are pulled by sync; the others arrive by webhook,
// by paste, or from our own notetaker (in the browser, or a bot that joins the call).
export const MEETING_SOURCES = {
  fireflies: 'Fireflies',
  granola: 'Granola',
  zoom: 'Zoom',
  teams: 'Microsoft Teams',
  google: 'Google Meet',
  notetaker: 'Our notetaker (browser)',
  bot: 'Our notetaker (bot)',
  webhook: 'Webhook (Zapier, Make, other tools)',
  manual: 'Pasted notes',
};
export const MEETING_STATUS = { new: 'To review', reviewed: 'Reviewed', ignored: 'Not campaign' };
// A meeting from a linked tool is kept only if it is a campaign meeting: an attendee is a campaign
// contact or from a stakeholder's domain, a stakeholder is named in the title, or the title carries
// one of these words. Everything else (client work, internal meetings) is never stored.
// Narrow on purpose: the firm's client work also says "IFRS" and "true and fair view".
export const MEETING_KEYWORDS = ['true and fair campaign', 'true & fair campaign', 'iosco', 'ifrs foundation', 'conceptual framework', 'investor expectations survey', 'trueblood', 'paragraph 1.3'];
// Free mail domains never identify an organisation.
export const PUBLIC_MAIL_DOMAINS = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'live.co.uk', 'msn.com', 'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'btinternet.com', 'sky.com', 'linkedin.com', 'zoom.us', 'teams.microsoft.com', 'google.com'];

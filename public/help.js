// Navigation groups and the How to helper. One source for the sidebar, the screen guides
// ("How this screen works", or press ?) and the How to screen (#/help).
// Every step names a button or field exactly as the app shows it. When a screen changes, change its guide here.

// The sidebar, grouped by the job each screen does. Order inside a group follows the order of work.
export const NAV_GROUPS = [
  { key: 'start', label: 'Start here', blurb: 'Where the campaign stands and how to use the CRM.', items: [
    ['overview', '#/', 'Overview'],
    ['help', '#/help', 'How to'],
  ] },
  { key: 'case', label: 'The case', blurb: 'What we argue and the evidence behind it. Read before you speak to anyone.', items: [
    ['playbook', '#/playbook', 'Playbook'],
    ['evidence', '#/evidence', 'Survey and evidence'],
    ['legal', '#/legal', 'Legal route'],
  ] },
  { key: 'route', label: 'The route', blurb: 'Where pressure has to land, in what order, and how far each part has moved.', items: [
    ['route', '#/route', 'Milestones'],
    ['jurisdictions', '#/jurisdictions', 'Jurisdictions'],
    ['pipeline', '#/pipeline', 'Pipeline'],
  ] },
  { key: 'people', label: 'Relationships', blurb: 'The people we need to move, and every conversation with them.', items: [
    ['stakeholders', '#/stakeholders', 'Stakeholders'],
    ['activity', '#/activity', 'Engagement log'],
    ['meetings', '#/meetings', 'Meetings'],
  ] },
  { key: 'mail', label: 'Outreach', blurb: 'Letters going out and replies coming back.', items: [
    ['outreach', '#/outreach', 'Pending messages'],
    ['inbox', '#/inbox', 'Replies'],
  ] },
  { key: 'delivery', label: 'Delivery', blurb: 'What we promised, the work behind it, and the people doing it.', items: [
    ['tasks', '#/tasks', 'Follow-ups'],
    ['projects', '#/projects', 'Projects'],
    ['team', '#/team', 'Team'],
    ['profile', '#/profile', 'My profile'],
  ] },
  { key: 'data', label: 'Library and data', blurb: 'Shared documents in, target lists in, the record out.', items: [
    ['notion', '#/notion', 'Notion'],
    ['import', '#/import', 'Import and export'],
  ] },
];

// Look up the group and label for a route key, for the bar at the top of each screen.
export function placeOf(key) {
  for (const g of NAV_GROUPS) for (const [k, href, label] of g.items) if (k === key) return { group: g, href, label };
  return null;
}

// One guide per screen: what it is for, when to open it, how to work it, and the rules the CRM enforces.
export const SCREEN_HELP = {
  overview: {
    purpose: 'The state of the campaign on one page: the goal, the route map with live counts, milestones next in line, and the team.',
    when: 'First thing each day, and before any update to the founder or the team.',
    steps: [
      'Read the route map left to right: evidence and pressure, then governments and regulators, then the IASB decision. Each box shows engaged, supportive and acted counts.',
      'Click any box on the map to open that workstream in the Pipeline.',
      'Check Next milestones. Anything overdue is where to put effort this week.',
    ],
    rules: ['Counts are live from the CRM. If a number looks wrong, the fix is in the stakeholder record, not here.'],
  },
  help: {
    purpose: 'Task-by-task guides to every part of the CRM, a first-week plan and a daily routine.',
    when: 'When you are new, or when you know what you want to do but not where it is done.',
    steps: ['Type what you want to do in the search box, for example "send", "meeting" or "milestone".', 'Open a guide and follow the steps. Each one links to the screen it uses.', 'For sending a letter, moving a stakeholder to Acted and logging a meeting, press Show me for a click-through demo on the real screen.'],
    rules: [],
  },
  playbook: {
    purpose: 'The argument, the objections we will hear and how to answer them, the survey data, the legal argument and the survey request campaign plan, with sources.',
    when: 'Before any meeting or letter. Answer objections in the playbook words so the campaign speaks with one voice.',
    steps: ['Read the argument top to bottom once.', 'Before a meeting, reread the objections that stakeholder is likely to raise.', 'Use Open pipeline on a workstream card to go straight to the people in it.'],
    rules: ['Content is fixed in the code and sourced. Ask for a change rather than improvising a new line in a meeting.'],
  },
  evidence: {
    purpose: 'Our survey of users, set against the 1973 Trueblood assumption about what users need (paragraph 1.8).',
    when: 'When someone says investors only want financial returns. This is the answer, with numbers.',
    steps: ['Quote the headline figures with the sample size and who ran it, as shown at the top.', 'Use Open investor pipeline to see which investors have seen the evidence.'],
    rules: ['Quote the figures as shown. Do not round them up or restate them without the source.'],
  },
  legal: {
    purpose: 'The legal route: whether each market and audit regulator is breaching its own statutory public interest remit, jurisdiction by jurisdiction.',
    when: 'When counsel reports, a remit is found, or a next step falls due.',
    steps: [
      'Track a regulator: choose the jurisdiction and type, name the regulator.',
      'Paste the remit wording and its source to mark the remit mapped.',
      'Click a regulator in the grid to update its status, counsel, opinion link, conclusion and next step.',
      'Work the Next steps due list in date order.',
    ],
    rules: [
      'Each status step needs its evidence: remit wording to be mapped, an opinion link for a final opinion.',
      'A regulator is put on notice only with a final opinion that supports a breach.',
    ],
  },
  route: {
    purpose: 'The milestones to the amendment of paragraph 1.3, in three phases: evidence and pressure, governments and regulators, the decision.',
    when: 'Weekly, to see whether the campaign is on track, and when something is delivered.',
    steps: [
      'Add milestone, or Edit an existing one: title, order, workstream, owner, target date.',
      'Set Tracks automatically to have the milestone count itself from the data, with a target value.',
      'Click the project items link on a milestone to see the board work behind it.',
      'To close a milestone, Edit it, paste the Evidence link and set Status to done.',
    ],
    rules: ['A milestone closes only with an evidence link. A project board never closes a milestone.', 'Closing milestones is admin only.'],
  },
  jurisdictions: {
    purpose: 'The countries whose governments and regulators sit on the bodies that oversee the IFRS Foundation, ranked by governance weight and how receptive we judge them to be.',
    when: 'When deciding where to spend effort, and when a country moves.',
    steps: ['Read the list top down: the top is where effort buys most.', 'Open a jurisdiction to see its seats, our route in and its stakeholders.', 'Add stakeholder here creates a stakeholder already tied to that country.'],
    rules: ['Priority is governance weight (Monitoring Board 3, ASAF 2, IOSCO Board 1, plus 1) times receptiveness.'],
  },
  pipeline: {
    purpose: 'Every stakeholder in one workstream, laid out by stage from first contact to acted.',
    when: 'To see where a workstream is stuck and who to push next.',
    steps: ['Choose the workstream from the tabs.', 'Read the columns: a pile-up in one stage is the bottleneck.', 'Click a card to open the stakeholder and move them on from their record.'],
    rules: ['Stages change on the stakeholder record, where the evidence rules apply, not by dragging here.'],
  },
  stakeholders: {
    purpose: 'Everyone we need to move, across all seven workstreams, with stage, engagement, stance and influence.',
    when: 'Whenever you speak to, write to or research an organisation.',
    steps: [
      'Use the filters to narrow to a workstream, stage or owner.',
      'Add stakeholder for a new organisation or individual.',
      'Open a record. Everything about that relationship is done there: Log engagement, the stage steps, People, Follow-ups, Meetings and Add to a board.',
    ],
    rules: ['Moving to Acted needs a public evidence link and a check by someone other than the owner.', 'Moving to Declined needs the reason.'],
  },
  activity: {
    purpose: 'Every conversation logged across the campaign, newest first.',
    when: 'For a weekly review of who spoke to whom, or to check the history before a call.',
    steps: ['Filter by team member, channel or workstream.', 'Click a row to open the stakeholder.', 'To add an entry, open the stakeholder and use Log engagement.'],
    rules: ['Log from the stakeholder record so stage, engagement score and follow-ups update together.'],
  },
  meetings: {
    purpose: 'Notes from every campaign meeting in one register, linked to the stakeholders in the room.',
    when: 'After every meeting, before the day ends.',
    steps: [
      'Get the notes in one of four ways: Record a meeting (the browser transcribes), Send the notetaker bot to a Zoom, Teams or Google Meet call, Add notes by pasting, or link your notetaking tool on this screen so it syncs daily.',
      'Open the meeting. Check the stakeholders it linked and Link or Remove as needed.',
      'Tick action items and press Create follow-ups.',
      'Log for the linked stakeholders to put it in the engagement log, then Mark reviewed.',
    ],
    rules: ['Only campaign meetings are kept. Client and internal meetings are read during sync and never stored.', 'Tell everyone in the room before you record.'],
  },
  outreach: {
    purpose: 'Every drafted letter and message, waiting to go, grouped by send date.',
    when: 'Daily: start with Due now.',
    steps: [
      'Open a message. Fill every [bracketed] field and the address.',
      'Tick any attachment the letter mentions. Files are added in the Documents card at the foot of this screen with Add a file.',
      'Save and mark ready.',
      'Send now sends it from your own mailbox. If you sent it another way, use Copy text, send it, then Mark sent.',
    ],
    rules: [
      'A message with [bracketed] fields cannot be marked ready or sent.',
      'Only a ready message can be sent, from the signed-in member\'s own mailbox, never twice, and not without an attachment it mentions.',
      'Sending logs the engagement, moves the stakeholder to contacted and drafts the next follow-up.',
    ],
  },
  inbox: {
    purpose: 'Replies to campaign mail, picked up from team mailboxes.',
    when: 'Daily. A reply stops that fund\'s follow-ups the same day, so read it the same day.',
    steps: ['Check for replies to pull new mail.', 'Open each reply and press the outcome that fits, or Mark read.', 'Draft a reply to answer from the CRM.'],
    rules: ['Only campaign threads and known campaign addresses are kept.', 'Automatic replies (out of office) do not stop follow-ups.'],
  },
  tasks: {
    purpose: 'Every promise made in a conversation, with an owner and a due date.',
    when: 'Every morning: filter to Overdue and your name.',
    steps: ['Set the filters to Overdue and yourself.', 'Tick a follow-up when it is done.', 'New follow-up for anything not tied to a logged conversation.'],
    rules: ['Ticking a follow-up closes its linked project item, and the reverse.', 'Overdue promises damage trust with the people we are trying to persuade.'],
  },
  projects: {
    purpose: 'Boards for the work behind the campaign: groups, items, owners, status, priority and dates.',
    when: 'For any piece of work with more than three steps or more than one person.',
    steps: [
      'New board: start blank or from the survey request campaign plan.',
      'New item, or type in "+ Add item". Set owner, status, priority and dates in the table.',
      'Switch views: Main table, Kanban, Timeline, Dashboard. The filters (search, person, status, Hide done) apply to all four.',
      'Link an item to a stakeholder, follow-up, outreach message or milestone so it shows on that record too.',
    ],
    rules: ['Stuck needs a named blocker: what is blocking it, and who or what can clear it.', 'Item done and follow-up done move together.', 'A board never closes a milestone.',
      'Deleting an item with any history, and archiving a board, are admin only. Everyone else marks the item done.'],
  },
  team: {
    purpose: 'Output against target alongside wellbeing and workload, with flags where to step in.',
    when: 'Weekly, and before every one-to-one.',
    steps: ['Read the flags first, including Never signed in and Not seen for 30 days.', 'Open a member and Record check-in: wellbeing and workload on 1 to 5, wins, blockers, support needed, agreed actions.', 'Read the trend across check-ins, not the single point.',
      'Read Access for when each person last signed in and was last active. Admins: read the Access log for refused sign-ins.'],
    rules: ['Adding team members, admin rights and Send password reset are admin only.', 'The access log (IP address and device) is seen by admins and by each member for their own record, nobody else.',
      'A sign-in is a visit: a request after 30 minutes of quiet. IP and device are blanked after 12 months.'],
  },
  profile: {
    purpose: 'Your own details, your password, and your own sign-in record.',
    when: 'When you join, when your details change, and whenever you want to check nobody else has used your account.',
    steps: ['Edit your name, phone, Based in and What you do on the campaign, then Save profile.', 'To change your password: current password, the new one twice, keep Sign out my other devices ticked, Change password.',
      'Read Your sign-in record. A sign-in you do not recognise: change your password at once and tell an admin.'],
    rules: ['Email, role, focus, weekly target, admin rights and access are set by an admin.', 'Guests never see your phone or email.'],
  },
  notion: {
    purpose: 'Link your own Notion and pull the pages you share into the team library, where everyone and the assistant can search them.',
    when: 'Once to link, then whenever you add pages in Notion.',
    steps: ['Connect Notion, or paste an integration secret and Link Notion.', 'In Notion, share the pages you want with the link.', 'Sync now.'],
    rules: ['Your Notion token is never shown back. Guests cannot open the library.'],
  },
  import: {
    purpose: 'Bring in target lists as CSV, and take out the stakeholder record.',
    when: 'When a new target list arrives, or for a board pack.',
    steps: ['Choose a CSV file or paste the text. Required columns: name, segment.', 'Import, then read the result for rows that failed.', 'Download CSV for the export.'],
    rules: ['Jurisdictions named in the file must already exist.', 'Contact details are never exported. Imports and exports are admin only.'],
  },
};

// The first-week plan and the daily routine.
export const QUICK_START = [
  ['Read the goal', '#/', 'Overview shows the one change we want and the route to it. Know it well enough to say it in a sentence.'],
  ['Learn the argument', '#/playbook', 'Read the argument and the objections. You will hear every one of them.'],
  ['Know the evidence', '#/evidence', 'The survey is the answer to "investors only want returns". Know the headline figures.'],
  ['Find your people', '#/stakeholders', 'Filter Stakeholders to your name. These are your relationships.'],
  ['Clear your promises', '#/tasks', 'Follow-ups, filtered to Overdue and you. Clear them before you start anything new.'],
  ['Send what is due', '#/outreach', 'Pending messages, Due now. Fill, mark ready, send.'],
];

export const DAILY = [
  ['Follow-ups', '#/tasks?status=overdue', 'Overdue first, then due today.'],
  ['Replies', '#/inbox', 'Read and record every reply the same day.'],
  ['Pending messages', '#/outreach', 'Send what is due now.'],
  ['Meetings', '#/meetings', 'Review yesterday\'s notes, log them, create follow-ups.'],
  ['Log every conversation', '#/stakeholders', 'Open the stakeholder, Log engagement. If it is not logged, it did not happen.'],
];

// Task guides. Each is a question someone asks, answered in steps, with the screen it uses.
export const HOW_TOS = [
  { id: 'add-stakeholder', q: 'Add a stakeholder', screen: 'stakeholders', steps: [
    'Go to Stakeholders and press Add stakeholder.',
    'Name, segment, jurisdiction, influence, stance and owner. Assets only for investors and insurers.',
    'Save. The record opens. Add the people there under People.',
    'For many at once, use Import and export instead.',
  ] },
  { id: 'log', q: 'Log a call, email or meeting', screen: 'stakeholders', steps: [
    'Open the stakeholder and press Log engagement.',
    'Choose the channel and outcome, who it was with and whether we reached out or they came to us.',
    'Write what happened: what they said, what moved, the objection.',
    'Fill Next action and Due to create the follow-up in the same step.',
    'Log it. The engagement score updates and the stage may move on.',
  ] },
  { id: 'stage', q: 'Move a stakeholder to the next stage, or to Acted', screen: 'stakeholders', tour: 'acted', steps: [
    'Open the stakeholder and press the stage in the row of steps.',
    'For Acted: what they did, when, a one or two sentence summary, and the public evidence link.',
    'Someone other than the owner checks it. Signed in, that is you, and you cannot check a stakeholder you own.',
    'For Declined: give the reason.',
  ], why: 'Acted is the campaign\'s proof. One weak claim undermines every strong one, so it needs public evidence and a second pair of eyes.' },
  { id: 'send', q: 'Prepare and send a letter', screen: 'outreach', tour: 'send', steps: [
    'Go to Pending messages. Start with Due now.',
    'Open the message. Fill every [bracketed] field and the To address.',
    'If the letter mentions an attachment, tick it. Files go in the Documents card on Pending messages with Add a file.',
    'Save and mark ready.',
    'Send now sends it from your own mailbox. Or Copy text, send it yourself, and Mark sent.',
  ], why: 'Sending through the CRM logs the engagement, moves the stakeholder to contacted and drafts the next follow-up, so nothing is lost.' },
  { id: 'reply', q: 'Deal with a reply', screen: 'inbox', steps: [
    'Go to Replies and press Check for replies.',
    'Open the reply. Press the outcome that fits, or Mark read if it needs nothing.',
    'Draft a reply to answer it from the CRM.',
  ], why: 'A real reply stops that fund\'s automatic follow-ups the same day. Out of office replies do not.' },
  { id: 'meeting', q: 'Get meeting notes into the CRM', screen: 'meetings', tour: 'meeting', steps: [
    'In the room: Meetings, Record a meeting, Start recording. Tell everyone first. Finish and save when done.',
    'On a call: Send the notetaker bot with the meeting link. Notes are written when the call ends.',
    'From another tool: link it on the Meetings screen once, or Add notes and paste.',
    'Open the meeting, check the linked stakeholders, tick action items and Create follow-ups.',
    'Log for the stakeholders, then Mark reviewed.',
  ] },
  { id: 'followups', q: 'See what I owe people this week', screen: 'tasks', steps: [
    'Go to Follow-ups. Set the filters to Overdue and your name.',
    'Do the oldest first. Tick each when done.',
    'Then switch to Open to see what is coming.',
  ] },
  { id: 'board', q: 'Plan a piece of work on a board', screen: 'projects', steps: [
    'Go to Projects and press New board. Use the survey request plan template or start blank.',
    'Add items, each with an owner, status, priority and dates.',
    'Link items to the stakeholder, follow-up, message or milestone they serve.',
    'Use Kanban for the week, Timeline for dates, Dashboard for what is stuck. Setting an item to Stuck asks what is blocking it: name the blocker and who can clear it.',
  ] },
  { id: 'milestone', q: 'Close a milestone', screen: 'route', steps: [
    'Go to Milestones (The route). Press Edit on the milestone.',
    'Paste the Evidence link.',
    'Set Status to done and Save.',
  ], why: 'A milestone without evidence is a claim. Admin only, so the record of progress stays clean.' },
  { id: 'regulator', q: 'Track a regulator on the legal route', screen: 'legal', steps: [
    'Go to Legal route and press Track a regulator.',
    'Choose the jurisdiction and type, name the regulator.',
    'Paste the statutory public interest remit and its source.',
    'As counsel works, update the status, opinion link, conclusion and next step.',
  ], why: 'A regulator is put on notice only with a final opinion that supports a breach. That rule protects the campaign.' },
  { id: 'jurisdiction', q: 'Add or update a jurisdiction', screen: 'jurisdictions', steps: [
    'Go to Jurisdictions. Add jurisdiction, or open one and press Edit.',
    'Record its seats, how receptive it is and our route in.',
    'Add stakeholder here to add a regulator or ministry already tied to it.',
  ] },
  { id: 'checkin', q: 'Record a check-in with a team member', screen: 'team', steps: [
    'Go to Team and open the member.',
    'Record check-in: wellbeing and workload from 1 to 5, wins, blockers, support needed, agreed actions.',
    'Read the trend across check-ins before acting on one score.',
  ] },
  { id: 'reset-password', q: 'Reset a password', screen: 'team', steps: [
    'Your own: on the sign-in screen choose Forgot your password?, enter your email and Send reset code.',
    'Enter the code from the email and your new password twice, then Set password and sign in.',
    'Someone else\'s (admins): go to Team, open the member and press Send password reset. They then choose Forgot your password? and I have a code.',
  ], why: 'Nobody, admin included, sees or sets another person\'s password. Codes expire after 15 minutes; a second send within two minutes is refused.' },
  { id: 'profile', q: 'Change your profile or password', screen: 'profile', steps: [
    'Go to My profile (in the menu, or beside Sign out).',
    'Edit your details and Save profile.',
    'Change password with Sign out my other devices ticked.',
  ], why: 'Email, role, focus and target are set by an admin. Ask one if they are wrong.' },
  { id: 'access', q: 'Check who has signed in', screen: 'team', steps: [
    'Go to Team and read Access: last signed in, last active and number of sign-ins for each person.',
    'Admins: read the Access log below it for refused sign-ins, password events and membership changes.',
    'Open a member for their own log.',
  ], why: 'Someone not seen for a month is running relationships outside the CRM. A refused sign-in from an unfamiliar IP is someone trying an account: send that member a reset.' },
  { id: 'assistant', q: 'Ask the assistant to do something', screen: null, steps: [
    'Click the bar at the bottom of the screen. On desktop, press Space anywhere outside a field.',
    'Ask in plain words: "Who is overdue a follow-up?", "Log a call with ...", "Draft a reply to ...".',
    'It reads and writes the CRM as you, searches the web and the Notion library, and shows each step it takes.',
  ], why: 'It cannot link tools, send the notetaker bot, delete board items or archive boards. Check what it wrote before relying on it.' },
  { id: 'notion', q: 'Link Notion and pull pages in', screen: 'notion', steps: [
    'Go to Notion and press Connect Notion, or paste an integration secret and Link Notion.',
    'In Notion, share the pages with the link.',
    'Back in the CRM, Sync now.',
  ] },
  { id: 'import', q: 'Import a target list', screen: 'import', steps: [
    'Save the list as CSV with a header row. Required columns: name, segment.',
    'Optional: kind, jurisdiction, influence, stance, owner, aum_bn, website, notes and the contact columns.',
    'Go to Import and export, choose the file or paste it, press Import.',
    'Read the result. Fix failed rows and import them again.',
  ] },
  { id: 'answer', q: 'Answer an objection', screen: 'playbook', steps: [
    'Go to Playbook and find the objection.',
    'Use the answer as written, with its source.',
    'If it is about what investors want, add the survey figures from Survey and evidence.',
    'Log the objection in the engagement entry, so the pattern shows up across the campaign.',
  ] },
];

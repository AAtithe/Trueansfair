// Click-through demos: each step outlines a real control on the real screen, says what it does,
// and moves on when you press it (or press Next). The demo never presses anything for you, so
// nothing is sent, moved or logged unless you do it yourself.
//
// A step:
//   sel       CSS selector, or a list of [selector, text] pairs (the first one on screen wins)
//   text      what to say (ignored when sel is a list)
//   advance   'click' (moves on when the control is pressed) or 'next' (fields and areas)
//   must      the control has to be pressed to go on (it opens the screen or form the next step needs)
//   card      outline the card around the control, not the control itself
//   optional  skip the step if the control is not on screen (it does not apply to this record)
//   fallback  { sel, text } shown while the control is missing; moves on once the control appears
//   soft      if the control is not on screen, say missingText in the middle of the screen instead
//   skipIf    () => true to skip the step (for example, already on the record)
//   start     route to open when the demo starts
// A step with no sel is shown in the middle of the screen.
// When a screen changes, check its demo here: the browser tests run all three.

export const TOURS = {
  send: {
    title: 'Prepare and send a letter',
    start: '#/outreach',
    steps: [
      { sel: '#view tr.link[data-href^="#/outreach/"]', advance: 'click', must: true, skipIf: () => /^#\/outreach\/\d+/.test(location.hash),
        text: 'Open a message. Due now holds everything on or past its send date: start there.',
        fallback: { sel: '#view nav.tabs a[href$="show=upcoming"]', text: 'Nothing is due today. Press Upcoming to see what is next, then open a message.' } },
      { sel: '#view .notice.harm', advance: 'next', optional: true,
        text: 'Every [bracketed] field still in the letter is listed here. The CRM will not mark it ready or send it until this list is empty.' },
      { sel: '#msg-form [name=to_email]', advance: 'next', text: 'The recipient\'s email address goes here.' },
      { sel: '#msg-form [name=body]', advance: 'next',
        text: 'Replace each [bracketed] field with the real wording. Then read the whole letter once as the recipient will.' },
      { sel: '#msg-form .attach', advance: 'next',
        text: 'If the letter mentions an enclosure, tick it here. A letter that mentions an attachment it does not carry is refused.' },
      { sel: '#msg-form button[value=ready]', advance: 'click', optional: true,
        text: 'Save and mark ready. That is the second read: a draft cannot be sent.' },
      { sel: [['#send-now', 'Send now sends it from your own mailbox and it appears in your Sent Items. Only a ready message can go, and never twice.'],
        ['#send-form', 'Sent it another way, by post or from your own mailbox? Enter the date and press Mark sent.']], advance: 'next', card: true },
      { text: 'Done. Sending, or Mark sent, logs the engagement, moves the stakeholder to contacted and drafts the next follow-up. There is nothing else to record.' },
    ],
  },
  acted: {
    title: 'Move a stakeholder to Acted',
    start: '#/stakeholders',
    steps: [
      { sel: '#view tr.link[data-href^="#/stakeholders/"]', advance: 'click', must: true, skipIf: () => /^#\/stakeholders\/\d+/.test(location.hash),
        text: 'Open the stakeholder you have evidence for. Use the search box if the list is long.' },
      { sel: '#view .stepper', advance: 'next',
        text: 'The stage steps. A stakeholder moves along them as the relationship builds. Acted is the last: they did what we asked, in public.' },
      { sel: '#view .step[data-stage=acted]:not(.current)', advance: 'click', must: true, text: 'Press Acted.',
        fallback: { sel: '#view .acted-card', text: 'This stakeholder is already at Acted. The card shows what they did, the evidence and who checked it. Open another stakeholder to run the demo.' } },
      { sel: '#modal [name=action_type]', advance: 'next', text: 'What they did: a public statement, a provision in their accounts, a letter, and so on.' },
      { sel: '#modal [name=action_summary]', advance: 'next',
        text: 'One or two sentences on exactly what they said or did. Write it so a sceptic could check it against the source.' },
      { sel: '#modal [name=evidence_url]', advance: 'next',
        text: 'The public source: annual report note, letter, statement or minutes. Required. No link, no Acted.' },
      { sel: [['#modal [name=verified_by]', 'Who checked it. It cannot be the owner of this stakeholder: one weak claim undermines every strong one.'],
        ['#modal .signed-who', 'You are the checker. You cannot check a stakeholder you own; if you own this one, ask a colleague to do it.']], advance: 'next' },
      { sel: '#modal .foot .btn:not(.ghost)', advance: 'click',
        text: 'Move. The CRM refuses it without the evidence link, or with the owner as checker.' },
      { sel: '#view .acted-card', soft: true,
        text: 'The What they did card now shows the action, the evidence and who checked it. It counts towards the campaign\'s proof from today.',
        missingText: 'When you press Move with the evidence in, the record shows a What they did card: the action, the evidence and who checked it. It counts towards the campaign\'s proof from that day.' },
    ],
  },
  meeting: {
    title: 'Log a meeting',
    start: '#/meetings',
    steps: [
      { sel: '#view tr.link[data-href^="#/meetings/"]', advance: 'click', must: true, skipIf: () => /^#\/meetings\/\d+/.test(location.hash),
        text: 'Open the meeting. To review shows everything nobody has dealt with yet.',
        fallback: { sel: '#add-notes', text: 'No meetings here yet. Add notes pastes them in; Record a meeting and Send the notetaker bot capture them live. Run the demo again once one is in.' } },
      { sel: '#link-s', advance: 'next', card: true,
        text: 'The stakeholders the CRM matched from the attendees and the title. Remove any that are wrong and link any it missed.' },
      { sel: '#make-tasks', advance: 'next', card: true, optional: true,
        text: 'Tick the action items that are ours, set a due date and an owner, then Create follow-ups. Each lands on the Follow-ups screen, linked back here.' },
      { sel: '#log-meeting', advance: 'next', card: true, optional: true,
        text: 'Choose the outcome, check the summary, then press Log. One engagement entry per stakeholder, dated the day of the meeting; stages move by the same rules as Log engagement.' },
      { sel: '#view [data-status=reviewed]', advance: 'click', optional: true, text: 'Last, Mark reviewed so the register shows it is dealt with.' },
      { text: 'Done. The meeting is linked, the promises are on the Follow-ups screen and the conversation is in the engagement log.' },
    ],
  },
};

const KEY = 'tour';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let state = null; // { id, i }
let bubble = null;
let target = null;
let usingFallback = false;
let timer = null;
let seq = 0;

const visible = (el) => el && el.isConnected && el.getClientRects().length > 0;
const find = (sel) => [...document.querySelectorAll(sel)].find(visible) ?? null;

// The first control of the step that is on screen, with what to say about it.
function resolve(step) {
  if (!step.sel) return null;
  const pairs = Array.isArray(step.sel) ? step.sel : [[step.sel, step.text]];
  for (const [sel, text] of pairs) {
    const el = find(sel);
    if (el) return { el: step.card ? el.closest('.card') ?? el : el, text };
  }
  return null;
}

function save() { if (state) sessionStorage.setItem(KEY, JSON.stringify(state)); else sessionStorage.removeItem(KEY); }

export function startTour(id) {
  if (!TOURS[id]) return;
  state = { id, i: 0 };
  save();
  document.querySelector('dialog[open]')?.close();
  const t = TOURS[id];
  const onStart = t.steps[0].skipIf?.() || location.hash.split('?')[0] === t.start;
  if (!onStart) location.hash = t.start; // the router calls resumeTour once the screen is drawn
  else show();
}

export function endTour() {
  state = null;
  save();
  clear();
  if (bubble) { try { bubble.hidePopover?.(); } catch { /* not shown */ } bubble.remove(); bubble = null; }
  clearInterval(timer); timer = null;
}

// Called by the router after every screen is drawn.
export function resumeTour() {
  if (!state) { try { state = JSON.parse(sessionStorage.getItem(KEY)); } catch { state = null; } }
  if (state && TOURS[state.id]) show(); else state = null;
}

export const tourActive = () => Boolean(state);

function clear() {
  target?.classList.remove('tour-target');
  target?.removeEventListener('click', onTargetClick, true);
  target = null;
}

function onTargetClick() {
  // Let the click do its job first, then move on. Hide the bubble at once so it is never pressed twice.
  bubble?.classList.add('waiting');
  target?.removeEventListener('click', onTargetClick, true);
  setTimeout(() => go(1), 0);
}

function go(delta) {
  if (!state) return;
  state.i += delta;
  save();
  show(delta < 0 ? -1 : 1);
}

// Show the current step, waiting up to four seconds for its control to appear
// (a new screen loading, a pop-up opening). Skips steps that do not apply.
async function show(dir = 1) {
  const my = ++seq;
  clear();
  bubble?.classList.add('waiting'); // never show the last step's buttons while the next one loads
  const tour = TOURS[state.id];
  for (;;) {
    if (state.i >= tour.steps.length) return endTour();
    if (state.i < 0) state.i = 0;
    const step = tour.steps[state.i];
    if (step.skipIf?.()) { state.i += dir < 0 && state.i > 0 ? -1 : 1; continue; }
    if (!step.sel) { render(step, null, step.text); break; }
    let hit = null;
    const until = Date.now() + (step.optional ? 1500 : step.soft ? 2000 : 4000);
    while (!(hit = resolve(step)) && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 120));
      if (my !== seq || !state) return;
    }
    if (hit) { usingFallback = false; render(step, hit.el, hit.text); break; }
    if (step.optional) { state.i += dir < 0 && state.i > 0 ? -1 : 1; continue; }
    const fb = step.fallback && find(step.fallback.sel);
    if (fb) { usingFallback = true; render(step, fb, step.fallback.text, true); break; }
    usingFallback = false;
    render(step, null, step.soft ? step.missingText ?? step.text : 'This step is not on screen. If you closed a pop-up or left the screen, press Back to return to the step before.', false, !step.soft);
    break;
  }
  save();
  if (!timer) timer = setInterval(tick, 400);
}

// Keep the bubble beside its control as the page scrolls, and pick the control up again
// when the screen redraws (after a save, or once a missing control appears).
function tick() {
  if (!state || !bubble) return;
  const step = TOURS[state.id].steps[state.i];
  if (!step) return;
  const lost = target && !visible(target);
  const arrived = (usingFallback || (!target && step.sel)) && resolve(step);
  if (lost || arrived) { show(); return; }
  raise();
  place();
}

// The bubble is a popover in the top layer. Inside an open pop-up form it must live in that
// dialog, or the dialog makes it unclickable.
function raise() {
  const host = document.querySelector('dialog[open]') ?? document.body;
  if (bubble.parentElement !== host) {
    try { bubble.hidePopover?.(); } catch { /* not shown */ }
    host.appendChild(bubble);
  }
  if (bubble.showPopover && !bubble.matches(':popover-open')) bubble.showPopover();
}

function render(step, el, text, isFallback = false, missing = false) {
  const tour = TOURS[state.id];
  if (!bubble) {
    bubble = document.createElement('div');
    bubble.id = 'tour';
    bubble.className = 'tour-bubble';
    bubble.setAttribute('role', 'dialog');
    bubble.setAttribute('aria-live', 'polite');
    if ('showPopover' in bubble) bubble.popover = 'manual';
    bubble.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tour]');
      if (!b) return;
      if (b.dataset.tour === 'end') endTour();
      else go(b.dataset.tour === 'back' ? -1 : 1);
    });
  }
  const last = state.i === tour.steps.length - 1;
  const waitsForClick = el && !isFallback && step.advance === 'click';
  bubble.innerHTML = `<div class="tour-head"><span>${esc(tour.title)}</span><span class="num">Step ${state.i + 1} of ${tour.steps.length}</span></div>
    <p class="tour-text">${esc(text)}</p>
    ${waitsForClick ? `<p class="tour-hint">${step.must ? 'Press the outlined control to carry on.' : 'Press the outlined control, or Next to read on without it.'}</p>` : ''}
    <div class="tour-foot"><button type="button" class="btn ghost small" data-tour="end">End demo</button>
      <span>${state.i > 0 ? '<button type="button" class="btn ghost small" data-tour="back">Back</button>' : ''}
      ${isFallback || missing || (waitsForClick && step.must) ? '' : `<button type="button" class="btn small" data-tour="next">${last ? 'Finish' : 'Next'}</button>`}</span></div>`;
  bubble.classList.toggle('centred', !el);
  bubble.classList.remove('waiting');
  target = el;
  if (el) {
    el.classList.add('tour-target');
    if (waitsForClick) el.addEventListener('click', onTargetClick, true);
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  if (!bubble.isConnected) document.body.appendChild(bubble);
  raise();
  place();
  bubble.querySelector('[data-tour=next]')?.focus({ preventScroll: true });
}

// Beside the control on a desktop: below it if there is room, otherwise above. Phones dock it.
function place() {
  if (!bubble) return;
  const phone = innerWidth <= 900;
  bubble.classList.toggle('docked', phone && Boolean(target));
  if (!target || phone) { bubble.style.top = bubble.style.left = ''; return; }
  const r = target.getBoundingClientRect();
  const b = bubble.getBoundingClientRect();
  const gap = 12;
  let top = r.bottom + gap;
  if (top + b.height > innerHeight - 8) top = r.top - b.height - gap;
  if (top < 8) top = Math.min(innerHeight - b.height - 8, Math.max(8, r.top + 8));
  const left = Math.min(innerWidth - b.width - 8, Math.max(8, r.left));
  bubble.style.top = `${Math.round(top)}px`;
  bubble.style.left = `${Math.round(left)}px`;
}

addEventListener('resize', () => place());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state && !document.querySelector('dialog[open]')) endTour();
});

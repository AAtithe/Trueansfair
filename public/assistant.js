// Campaign assistant: a bar fixed to the bottom of the screen. Space opens it when the cursor is
// not in a field; Escape closes it. The conversation lives in this tab only (sessionStorage).
const KEY = 'assistantThread';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) ?? []; } catch { return []; } };
const save = (t) => { try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch { /* private window */ } };

const EXAMPLES = [
  ['assist', 'Who is due a follow-up this week?'],
  ['assist', 'Log that I called AP4 today and they asked for the survey report. Set a follow-up for 18 December.'],
  ['assist', 'Give me the three strongest answers to "this widens the users of financial statements".'],
  ['research', 'Check what the IASB has said about the 2027 agenda consultation since November, and compare it with our records.'],
  ['research', 'Research who now leads stewardship at CalPERS, with sources, and save the findings to Notion.'],
];

export function mountAssistant({ fetchWithAuth }) {
  const root = document.getElementById('assistant');
  if (!root) return;
  root.innerHTML = `
    <div class="assistant-panel" id="assistant-panel" hidden>
      <div class="assistant-head">
        <div><div class="eyebrow">Campaign assistant</div><span class="muted">Reads and writes the CRM and Notion, and searches the web. Every change is made in your name. Check facts before anything goes out.</span></div>
        <div class="assistant-actions">
          <button type="button" class="btn ghost small" id="assistant-clear">Clear</button>
          <button type="button" class="btn ghost small" id="assistant-close" aria-label="Close assistant">Close</button>
        </div>
      </div>
      <div class="assistant-log" id="assistant-log" aria-live="polite"></div>
    </div>
    <form class="assistant-bar" id="assistant-form" autocomplete="off">
      <select id="assistant-mode" aria-label="Mode" title="Ask: quick answers and updates. Research: deeper, sourced web research.">
        <option value="assist">Ask</option>
        <option value="research">Research</option>
      </select>
      <textarea id="assistant-input" rows="1" placeholder="Ask the campaign assistant" aria-label="Ask the campaign assistant"></textarea>
      <span class="assistant-hint" id="assistant-hint"><kbd>Space</kbd> to open</span>
      <button type="submit" class="btn" id="assistant-send">Ask</button>
    </form>`;

  const panel = root.querySelector('#assistant-panel');
  const log = root.querySelector('#assistant-log');
  const form = root.querySelector('#assistant-form');
  const input = root.querySelector('#assistant-input');
  const send = root.querySelector('#assistant-send');
  const hint = root.querySelector('#assistant-hint');
  const mode = root.querySelector('#assistant-mode');
  try { mode.value = localStorage.getItem('assistantMode') || 'assist'; } catch { /* storage blocked */ }
  mode.addEventListener('change', () => { try { localStorage.setItem('assistantMode', mode.value); } catch { /* storage blocked */ } input.focus(); });
  const narrow = () => window.matchMedia('(max-width: 900px)').matches;
  const placeholder = () => {
    const research = mode.value === 'research';
    input.placeholder = narrow() ? (research ? 'Research question' : 'Ask the assistant') : (research ? 'Ask the research agent (sourced, takes longer)' : 'Ask the campaign assistant');
  };
  mode.addEventListener('change', placeholder);
  let thread = load();
  placeholder();
  let busy = false;

  const bubble = (role, text) => {
    const div = document.createElement('div');
    div.className = `assistant-msg ${role}`;
    div.textContent = text;
    log.appendChild(div);
    return div;
  };

  function render() {
    log.innerHTML = '';
    if (!thread.length) {
      const empty = document.createElement('div');
      empty.className = 'assistant-empty';
      empty.innerHTML = '<p class="muted">Try one of these:</p>';
      for (const [m, q] of EXAMPLES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'assistant-example';
        b.textContent = m === 'research' ? `Research: ${q}` : q;
        b.onclick = () => { mode.value = m; placeholder(); input.value = q; ask(); };
        empty.appendChild(b);
      }
      log.appendChild(empty);
    }
    for (const m of thread) bubble(m.role, m.content);
    log.scrollTop = log.scrollHeight;
  }

  const isOpen = () => !panel.hidden;
  // Phones: the open assistant fills the screen and shrinks to sit above the on-screen keyboard.
  const phone = window.matchMedia('(max-width: 900px)');
  const vv = window.visualViewport;
  const fit = () => {
    if (!isOpen() || !phone.matches || !vv) { root.style.height = ''; root.style.top = ''; return; }
    root.style.top = `${vv.offsetTop}px`;
    root.style.height = `${vv.height}px`;
    log.scrollTop = log.scrollHeight;
  };
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  phone.addEventListener?.('change', fit);
  function open() {
    if (!isOpen()) { panel.hidden = false; root.classList.add('open'); document.body.classList.add('assistant-open'); render(); }
    fit();
    input.focus();
  }
  function close() {
    panel.hidden = true;
    root.classList.remove('open');
    document.body.classList.remove('assistant-open');
    input.blur();
    fit();
  }

  const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; };

  async function ask() {
    const text = input.value.trim();
    if (!text || busy) return;
    open();
    busy = true;
    send.disabled = true;
    input.value = '';
    grow();
    thread.push({ role: 'user', content: text });
    save(thread);
    render();
    const out = bubble('assistant pending', mode.value === 'research' ? 'Researching. This can take a few minutes...' : 'Thinking...');
    let reply = '';
    try {
      const res = await fetchWithAuth('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: mode.value, messages: thread }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `The assistant is unavailable (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        reply += dec.decode(value, { stream: true });
        out.classList.remove('pending');
        out.textContent = reply;
        log.scrollTop = log.scrollHeight;
      }
      reply = reply.trim();
      if (!reply) throw new Error('No answer came back. Try again.');
      thread.push({ role: 'assistant', content: reply });
    } catch (err) {
      thread.pop(); // keep the thread alternating; put the question back to retry
      input.value = text;
      grow();
      out.className = 'assistant-msg error';
      out.textContent = err.message;
    }
    save(thread);
    busy = false;
    send.disabled = false;
    input.focus();
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); ask(); });
  input.addEventListener('input', grow);
  input.addEventListener('focus', () => { hint.hidden = true; if (!isOpen()) open(); });
  input.addEventListener('blur', () => { if (!input.value) hint.hidden = false; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); }
  });
  root.querySelector('#assistant-close').onclick = close;
  root.querySelector('#assistant-clear').onclick = () => { thread = []; save(thread); render(); input.focus(); };

  // Space opens the assistant unless the user is typing, pressing a control, or a dialog is up.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { close(); return; }
    if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.closest?.('input, textarea, select, button, a, [contenteditable], dialog, summary')) return;
    if (document.querySelector('dialog[open]') || root.closest('[hidden]')) return;
    e.preventDefault();
    open();
  });
}

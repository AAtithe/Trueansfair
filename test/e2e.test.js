// Browser tests: the whole app in a real browser, on a phone (iPhone 13) and a desktop (1440 x 900).
// Runs with npm test and on its own with npm run test:e2e. It needs Playwright's Chromium; where
// Playwright is not installed the suite is skipped with a note, never failed. Set E2E=0 to skip it.
//
// What it proves, on both screens:
//   - every screen fits the width of the device (no sideways page scroll) and has no script errors;
//   - the page scrolls up and down by touch (phone) or mouse wheel (desktop);
//   - the assistant opens, shows its reply inside the conversation (never over the text box),
//     the conversation scrolls up and down, and the page scrolls again once it is closed;
//   - the phone menu opens, scrolls to its last link, navigates and closes;
//   - a pop-up form keeps its Save button on screen;
//   - the sidebar is grouped, every screen says where it sits and opens its guide, and How to search filters;
//   - each click-through demo runs from start to finish on the real screens.
// The assistant uses a stand-in model that streams a long reply with delays and makes a tool call,
// so the test needs no API key and spends nothing.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

let pw = null;
try { pw = createRequire(import.meta.url)('playwright'); } catch { /* not installed here */ }
const SKIP = process.env.E2E === '0' ? 'E2E=0' : !pw ? 'Playwright is not installed on this machine' : false;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ROUTES = ['/', '/route', '/jurisdictions', '/evidence', '/legal', '/stakeholders', '/stakeholders/1', '/pipeline',
  '/activity', '/outreach', '/inbox', '/meetings', '/meetings/record', '/tasks', '/projects', '/team', '/team/1', '/profile', '/notion', '/playbook', '/import', '/help'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REPLY = ['Here is where things stand.', '', '## Follow-ups due', ...Array.from({ length: 14 }, (_, i) => `- **Item ${i + 1}**: a line long enough to wrap on a phone screen so the reply runs well past one screen.`),
  '', '## Next', '1. Log the call.', '2. Set the follow-up.', '', 'Source: https://www.ifrs.org/projects/'].join('\n');

// A stand-in for the Anthropic client: first a CRM read, then the reply streamed in small pieces.
function standIn() {
  let n = 0;
  return { beta: { messages: { stream() {
    const step = n++ % 2;
    const h = { text: [], contentBlock: [] };
    return {
      on(e, f) { h[e]?.push(f); return this; },
      async finalMessage() {
        if (step === 0) {
          const b = { type: 'tool_use', id: `t${n}`, name: 'crm_read', input: { path: '/api/tasks' } };
          await sleep(150);
          h.contentBlock.forEach((f) => f(b));
          return { content: [b], stop_reason: 'tool_use' };
        }
        for (const piece of REPLY.match(/[\s\S]{1,40}/g)) { await sleep(15); h.text.forEach((f) => f(piece)); }
        return { content: [{ type: 'text', text: REPLY }], stop_reason: 'end_turn' };
      },
    };
  } } } };
}

let server, base, dir, db, browser;

before(async () => {
  if (SKIP) return;
  dir = mkdtempSync(join(tmpdir(), 'tf-e2e-'));
  const env = { ...process.env, DATABASE_URL: '', DATABASE_URL_UNPOOLED: '', CRM_DATA_DIR: dir, VERCEL: '' };
  const seeded = spawnSync(process.execPath, ['src/seed.js'], { cwd: ROOT, env, encoding: 'utf8' });
  assert.equal(seeded.status, 0, seeded.stderr);
  const { openDb } = await import('../src/db.js');
  const { makeHandler } = await import('../src/server.js');
  const { createAssistant } = await import('../src/assistant.js');
  db = await openDb({ url: '', dir });
  server = createServer(makeHandler(db, { auth: { enabled: false }, assistant: createAssistant({ client: standIn() }) }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await pw.chromium.launch();
});

after(async () => {
  await browser?.close();
  await new Promise((r) => (server ? server.close(r) : r()));
  await db?.close?.();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const DEVICES = {
  phone: () => ({ ...pw.devices['iPhone 13'], deviceScaleFactor: 1 }),
  desktop: () => ({ viewport: { width: 1440, height: 900 } }),
};

async function open(kind, path = '/') {
  const ctx = await browser.newContext(DEVICES[kind]());
  await ctx.addInitScript(() => { localStorage.setItem('actingAs', '1'); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) errors.push(m.text()); });
  await page.goto(base + '/#' + path);
  await page.waitForSelector('#view > *');
  await page.waitForTimeout(250);
  const cdp = await ctx.newCDPSession(page);
  // A real gesture: a finger swipe on the phone, the mouse wheel on desktop. Positive dy scrolls down.
  const scroll = async (x, y, dy) => {
    if (kind === 'phone') {
      // Finger down, drag in steps, lift. (Chromium's synthetic scroll gesture does nothing headless.)
      // Steps per swipe come from the length of one swipe (120px a move), not the whole distance.
      // Sizing them from the distance made a 2000px scroll 5 swipes of 34 moves each, and the phone
      // run took two and a half minutes.
      // The finger moves up to scroll down and down to scroll up: it needs room only on that side.
      const room = dy > 0 ? y - 20 : page.viewportSize().height - y - 20;
      const reach = Math.min(Math.abs(dy), room) * Math.sign(dy);
      const steps = Math.max(4, Math.ceil(Math.abs(reach) / 120));
      for (let pass = 0; pass < Math.ceil(Math.abs(dy) / Math.max(1, Math.abs(reach))); pass++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (reach * i) / steps }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(60);
      }
    } else { await page.mouse.move(x, y); await page.mouse.wheel(0, dy); }
    await page.waitForTimeout(250);
  };
  return { ctx, page, errors, scroll };
}

const box = (page, sel) => page.locator(sel).last().boundingBox();
const inside = (a, b) => a.y >= b.y - 1 && a.y + a.height <= b.y + b.height + 1 && a.x >= b.x - 1 && a.x + a.width <= b.x + b.width + 1;

for (const kind of ['phone', 'desktop']) {
  describe(`${kind}`, { skip: SKIP }, () => {
    test(`${kind}: every screen fits the width, has no errors, and scrolls`, async () => {
      const { ctx, page, errors, scroll } = await open(kind);
      const vw = page.viewportSize();
      for (const r of ROUTES) {
        await page.goto(base + '/#' + r);
        await page.waitForSelector('#view > *');
        await page.waitForTimeout(200);
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }));
        assert.equal(m.sw, m.iw, `${r} is ${m.sw}px wide on a ${m.iw}px screen`);
        assert.ok(!(await page.locator('#view').innerText()).includes('Something went wrong'), `${r} failed to draw`);
        if (m.sh > m.ih + 200) {
          await page.evaluate(() => scrollTo(0, 0));
          // Swipe from near the edge the finger moves away from, so one swipe covers the distance.
          await scroll(vw.width / 2, vw.height - 80, 500);
          const y = await page.evaluate(() => scrollY);
          assert.ok(y > 100, `${r} did not scroll down (scrollY ${y})`);
          await scroll(vw.width / 2, 80, -(y + 200)); // back past the top, no further
          assert.equal(await page.evaluate(() => scrollY), 0, `${r} did not scroll back to the top`);
        }
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    });

    test(`${kind}: the assistant reply shows in the conversation, which scrolls both ways`, async () => {
      const { ctx, page, errors, scroll } = await open(kind);
      await page.click('#assistant-input');
      await page.fill('#assistant-input', 'Who is due a follow-up this week?');
      await page.click('#assistant-send');
      await page.waitForFunction(() => document.querySelector('.assistant-msg.from-bot:last-child')?.textContent.includes('ifrs.org'), null, { timeout: 15000 });
      await page.waitForFunction(() => !document.querySelector('#assistant-send').disabled);

      const log = await box(page, '#assistant-log');
      const reply = page.locator('.assistant-msg.from-bot').last();
      assert.match(await reply.innerText(), /Follow-ups due/);
      assert.equal(await reply.locator('li').count(), 16, 'reply bullets and numbered steps render as lists');
      assert.equal(await reply.locator('.assistant-step').count(), 1, 'tool use shows as a progress step');
      assert.equal(await reply.locator('a[href^="https://www.ifrs.org"]').count(), 1, 'links are clickable');
      const vp = page.viewportSize();
      assert.ok(log.y >= 0 && log.y + log.height <= vp.height + 1, 'conversation is on screen');

      // The reply sits in the conversation: its position is inside the log, and it never covers the text box.
      const input = await box(page, '#assistant-input');
      const onTop = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x: input.x + 10, y: input.y + input.height / 2 });
      assert.equal(onTop, 'assistant-input', 'nothing is drawn over the text box');
      const position = await reply.evaluate((el) => getComputedStyle(el).position);
      assert.equal(position, 'static', 'reply is in the flow of the conversation, not pinned to the screen');

      // The conversation is taller than its box, and scrolls up to the question and back down.
      const dims = await page.$eval('#assistant-log', (el) => ({ sh: el.scrollHeight, ch: el.clientHeight, top: el.scrollTop }));
      assert.ok(dims.sh > dims.ch + 50, `conversation should overflow its box (${dims.sh} vs ${dims.ch})`);
      assert.ok(dims.top > 0, 'conversation starts at the latest message');
      await scroll(log.x + log.width / 2, log.y + log.height / 2, -(dims.top + 200));
      assert.equal(await page.$eval('#assistant-log', (el) => el.scrollTop), 0, 'conversation scrolls up to the start');
      const q = await box(page, '.assistant-msg.from-user');
      assert.ok(inside(q, await box(page, '#assistant-log')), 'the question is visible after scrolling up');
      await scroll(log.x + log.width / 2, log.y + log.height / 2, dims.sh - dims.ch + 200);
      const end = await page.$eval('#assistant-log', (el) => el.scrollHeight - el.clientHeight - el.scrollTop);
      assert.ok(end <= 2, 'conversation scrolls back down to the end');

      // Closing hands scrolling back to the page.
      await page.click('#assistant-close');
      await page.evaluate(() => scrollTo(0, 0));
      await scroll(vp.width / 2, vp.height / 3, 500);
      assert.ok(await page.evaluate(() => scrollY) > 100, 'page scrolls after the assistant closes');
      assert.deepEqual(errors, []);
      await ctx.close();
    });

    test(`${kind}: grouped menu, screen guide and How to search`, async () => {
      const { ctx, page, errors } = await open(kind, '/stakeholders');
      assert.equal(await page.locator('#nav .nav-group').count(), 7, 'seven menu groups');
      assert.equal(await page.locator('#nav a').count(), 19, 'every screen is in the menu once');
      assert.match(await page.locator('.context-bar .crumb').innerText(), /Relationships\s*\/\s*Stakeholders/i);
      await page.click('#screen-help');
      await page.waitForSelector('#modal[open]');
      assert.match(await page.locator('#modal h2').innerText(), /Stakeholders/);
      const close = await box(page, '#modal .foot .btn:not(.ghost)');
      assert.ok(close.y + close.height <= page.viewportSize().height, 'Close is on screen');
      await page.click('#modal .foot .btn:not(.ghost)');
      await page.waitForSelector('#modal', { state: 'hidden' });
      if (kind === 'desktop') {
        await page.keyboard.press('Shift+Slash');
        await page.waitForSelector('#modal[open]');
        await page.keyboard.press('Escape');
      }
      await page.goto(base + '/#/help');
      await page.waitForSelector('#help-q');
      await page.fill('#help-q', 'milestone');
      const shown = await page.locator('.howto:not([hidden])').count();
      assert.ok(shown >= 1 && shown < await page.locator('.howto').count(), `search narrows the guides (${shown} shown)`);
      assert.equal(await page.locator('#guide-milestone').evaluate((d) => d.open), true, 'the match opens');
      await page.fill('#help-q', 'zzqx');
      assert.equal(await page.locator('#howto-none').isVisible(), true, 'says when nothing matches');
      assert.deepEqual(errors, []);
      await ctx.close();
    });

    test(`${kind}: every click-through demo runs from start to finish`, async () => {
      const { ctx, page, errors } = await open(kind, '/help');
      // The meeting demo needs a meeting in the register.
      const made = await page.request.post(base + '/api/meetings', { data: { team_member_id: 1, title: `Demo meeting (${kind})`, summary: 'Notes.', action_items: ['Send the methodology note'], stakeholder_ids: [1] } });
      assert.equal(made.status(), 201);
      for (const id of ['send', 'acted', 'meeting']) {
        await page.goto(base + '/#/help');
        await page.waitForSelector('.tour-picks [data-tour-start]');
        await page.click(`.tour-picks [data-tour-start=${id}]`);
        const seen = [];
        for (let n = 0; n < 16; n++) {
          await page.waitForFunction(() => document.querySelector('#tour:not(.waiting) .tour-text'), null, { timeout: 8000 });
          const s = await page.evaluate(() => ({ step: document.querySelector('#tour .num').textContent, text: document.querySelector('#tour .tour-text').textContent,
            next: Boolean(document.querySelector('#tour [data-tour=next]')), outlined: Boolean(document.querySelector('.tour-target')) }));
          assert.ok(!/not on screen/.test(s.text), `${id}: ${s.step} lost its control`);
          if (s.outlined) {
            const b = await box(page, '#tour');
            assert.ok(b.y >= 0 && b.y + b.height <= page.viewportSize().height + 1, `${id}: ${s.step} bubble is on screen`);
          }
          seen.push(s.step);
          if (s.next) await page.click('#tour [data-tour=next]');
          else if (s.outlined) await page.click('.tour-target');
          else assert.fail(`${id}: ${s.step} offers no way on`);
          // Wait for the demo to move: the step changes, or it ends.
          await page.waitForFunction((was) => !document.querySelector('#tour') || document.querySelector('#tour').classList.contains('waiting')
            || document.querySelector('#tour .num')?.textContent !== was, s.step, { timeout: 8000 }).catch(() => {});
          if (!(await page.locator('#tour').count())) break;
        }
        assert.equal(await page.locator('#tour').count(), 0, `${id} finished (${seen.join(', ')})`);
        assert.match(seen.at(-1), /Step (\d+) of \1/, `${id} reached its last step`);
        await page.keyboard.press('Escape');
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    });

    test(`${kind}: a pop-up form keeps Save on screen`, async () => {
      const { ctx, page, errors } = await open(kind, '/stakeholders/1');
      await page.getByRole('button', { name: 'Log engagement' }).click();
      await page.waitForSelector('#modal[open]');
      const save = await box(page, '#modal .foot .btn:not(.ghost)');
      const vp = page.viewportSize();
      assert.ok(save && save.y + save.height <= vp.height && save.y >= 0, 'Save is visible without scrolling the page');
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  });
}

describe('phone only', { skip: SKIP }, () => {
  test('phone: the menu opens, scrolls to its last link, navigates and closes', async () => {
    const { ctx, page, errors, scroll } = await open('phone');
    assert.equal(await page.locator('#nav').isVisible(), false, 'menu starts closed');
    await page.tap('#menu-toggle');
    assert.equal(await page.locator('#nav').isVisible(), true, 'menu opens');
    const menu = await box(page, '#sidebar-menu');
    await scroll(menu.x + menu.width / 2, menu.y + menu.height / 2, 2000);
    const last = page.locator('#nav a[data-route="import"]');
    const lb = await last.boundingBox();
    assert.ok(lb.y + lb.height <= page.viewportSize().height, 'last menu link can be scrolled into view');
    await last.tap();
    await page.waitForFunction(() => location.hash === '#/import');
    await page.waitForFunction(() => !document.body.classList.contains('menu-open'), null, { timeout: 3000 }).catch(() => {});
    assert.equal(await page.evaluate(() => document.body.classList.contains('menu-open')), false, 'menu closes after navigating');
    assert.equal(await page.locator('#nav').isVisible(), false, 'menu is hidden again');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  test('phone: the open assistant fills the screen with the text box at the bottom', async () => {
    const { ctx, page, errors } = await open('phone');
    await page.tap('#assistant-input');
    const vp = page.viewportSize();
    const panel = await box(page, '#assistant');
    assert.ok(panel.y <= 1 && panel.height >= vp.height - 2, 'assistant fills the screen');
    const bar = await box(page, '#assistant-form');
    assert.ok(Math.abs(bar.y + bar.height - vp.height) <= 2, 'text box sits at the bottom');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});

describe('desktop only', { skip: SKIP }, () => {
  test('desktop: sidebar shown, no menu button, assistant bar beside the sidebar', async () => {
    const { ctx, page, errors } = await open('desktop');
    assert.equal(await page.locator('#menu-toggle').isVisible(), false);
    assert.equal(await page.locator('#nav').isVisible(), true);
    const side = await box(page, '#sidebar');
    const bar = await box(page, '#assistant-form');
    assert.ok(bar.x >= side.x + side.width, 'assistant bar does not sit over the sidebar');
    // The whole menu, and Working as beneath it, fit a 900-pixel-high screen without scrolling the sidebar.
    const vh = page.viewportSize().height;
    const last = await page.locator('#nav a').last().boundingBox();
    assert.ok(last.y + last.height <= vh, `last menu link ends at ${Math.round(last.y + last.height)}px on a ${vh}px screen`);
    const acting = await box(page, '.acting');
    assert.ok(acting.y + acting.height <= vh, `Working as ends at ${Math.round(acting.y + acting.height)}px on a ${vh}px screen`);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});

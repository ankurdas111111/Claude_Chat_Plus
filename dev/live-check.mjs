// One-connection live check against the user's own Chrome on claude.ai (one approval prompt).
//   node dev/rawcdp.mjs dev/live-check.mjs [targetId of an empty claude.ai/new tab]
// Opens ONE new chat ("CCP test"), never touches existing conversations.
import fs from 'node:fs';
import path from 'node:path';

const EXT = 'banepaheiakfaefehjmbnmjefnodnfmb';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = fs.readFileSync(path.join(root, '.dev/ccplib.js'), 'utf8');
const out = path.join(root, '.dev/live');
fs.mkdirSync(out, { recursive: true });

const PROMPT =
  'CCP test: give me one small Java exercise. The program reads n and then n integers from stdin and prints their sum. ' +
  'Give two examples, each written as "Input:" lines followed by "Output:" lines inside a code block, then starter code: a public class Main with a TODO in the method that computes the sum. Do not give the solution.';

export default async (cdp, givenTarget) => {
  const report = { steps: [] };
  const step = (name, data) => {
    report.steps.push({ name, ...data });
    console.error(`• ${name}: ${JSON.stringify(data).slice(0, 300)}`);
  };
  const shot = async (s, name) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, s);
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const key = async (s, code, keyChar, modifiers = 0) => {
    for (const type of ['keyDown', 'keyUp'])
      await cdp.send('Input.dispatchKeyEvent', { type, modifiers, code, key: keyChar, windowsVirtualKeyCode: keyChar.toUpperCase().charCodeAt(0) }, s);
  };

  // 1. Which extension build is loaded?
  let version = null;
  try {
    const { targetId } = await cdp.send('Target.createTarget', { url: `chrome-extension://${EXT}/manifest.json`, background: true });
    const ms = await cdp.attach(targetId);
    await cdp.sleep(800);
    version = JSON.parse(await cdp.eval(ms, () => document.body.innerText)).version;
    await cdp.send('Target.closeTarget', { targetId });
  } catch (e) {
    step('extension manifest', { error: e.message });
  }
  step('extension version', { version });

  // 2. A fresh chat tab, brought to the front so it renders.
  const targets = await cdp.targets();
  let tab = targets.find((t) => t.targetId === givenTarget && t.url.startsWith('https://claude.ai/new'));
  if (!tab) tab = { targetId: (await cdp.send('Target.createTarget', { url: 'https://claude.ai/new' })).targetId };
  await cdp.send('Target.activateTarget', { targetId: tab.targetId });
  const s = await cdp.attach(tab.targetId);
  await cdp.send('Page.enable', {}, s);
  await cdp.send('Page.reload', {}, s);
  for (let i = 0; i < 30; i++) {
    await cdp.sleep(1000);
    if (await cdp.eval(s, () => document.readyState === 'complete' && !!document.querySelector('div.ProseMirror[contenteditable="true"]'))) break;
  }
  await cdp.sleep(2500);
  step('new chat page', await cdp.eval(s, () => ({ url: location.pathname, workspace: !!document.getElementById('claude-java-ide-host'), tools: !!document.getElementById('ccp-tools-host') })));

  const is11 = version === '1.1.0';

  // 3. Prompt palette inserts into the real (Tiptap/ProseMirror) message box.
  if (is11) {
    await cdp.eval(s, () => document.querySelector('div.ProseMirror[contenteditable="true"]').focus());
    await key(s, 'KeyP', 'P', 9);
    await cdp.sleep(500);
    const opened = await cdp.eval(s, () => !!document.getElementById('ccp-tools-host')?.shadowRoot?.querySelector('.palette-wrap:not([hidden]) .pal-input'));
    if (opened) {
      await cdp.eval(s, () => {
        const i = document.getElementById('ccp-tools-host').shadowRoot.querySelector('.pal-input');
        i.value = 'hint';
        i.dispatchEvent(new Event('input'));
      });
      await cdp.sleep(200);
      await shot(s, '1-palette');
      await cdp.eval(s, () => document.getElementById('ccp-tools-host').shadowRoot.querySelector('.pal-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
      await cdp.sleep(800);
    }
    const text = await cdp.eval(s, () => document.querySelector('div.ProseMirror[contenteditable="true"]').innerText);
    step('palette → message box', { opened, inserted: text.includes('smallest hint'), text: text.slice(0, 120) });
    // clear it again
    await cdp.eval(s, () => {
      const b = document.querySelector('div.ProseMirror[contenteditable="true"]');
      b.focus();
      document.execCommand('selectAll');
      document.execCommand('delete');
    });
    await cdp.sleep(300);
  }

  // 4. Send the test prompt (typed through CDP like a user) and wait for Claude to finish.
  await cdp.eval(s, () => document.querySelector('div.ProseMirror[contenteditable="true"]').focus());
  await cdp.send('Input.insertText', { text: PROMPT }, s);
  await cdp.sleep(600);
  const sent = await cdp.eval(s, () => {
    const b = document.querySelector('button[aria-label="Send message"]');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });
  step('send test prompt', { sent });
  let done = null;
  for (let i = 0; i < 90 && sent; i++) {
    await cdp.sleep(2000);
    done = await cdp.eval(s, () => ({
      path: location.pathname,
      streaming: !!document.querySelector('[data-is-streaming="true"]'),
      pres: document.querySelectorAll('pre').length,
      stop: !!document.querySelector('button[aria-label*="Stop" i]'),
    }));
    if (/^\/chat\//.test(done.path) && !done.streaming && !done.stop && done.pres > 0 && i > 3) break;
  }
  await cdp.sleep(2500);
  step('answer finished', done ?? {});

  // 5. Live DOM vs the selectors the extension relies on.
  const dom = await cdp.eval(s, () => {
    const q = (sel) => document.querySelectorAll(sel).length;
    const pre = document.querySelector('pre');
    const chain = [];
    for (let e = pre, i = 0; e && i < 5; e = e.parentElement, i++) chain.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 60)}`);
    const wrap = pre?.parentElement?.parentElement;
    return {
      title: document.title,
      userMsgs: q('[data-testid="user-message"]'),
      assistantTestId: q('[data-testid="assistant-message"]'),
      fontClaudeResponse: q('.font-claude-response'),
      fontClaudeMessage: q('.font-claude-message'),
      isStreamingAttr: q('[data-is-streaming]'),
      preCode: q('pre code'),
      codeLangClasses: [...document.querySelectorAll('pre code')].map((c) => [...c.classList].join(' ')),
      preChain: chain,
      textAroundFirstCode: wrap ? wrap.innerText.slice(0, 80) : null,
      headings: [...document.querySelectorAll('h1,h2,h3')].map((h) => h.textContent.trim()).slice(0, 8),
    };
  });
  step('live DOM', dom);

  // 6. Export + case parsing on the real answer (same code as the extension, injected).
  const parsed = await cdp.eval(
    s,
    `(() => { ${lib};
      const any = '[data-testid="user-message"], [data-testid="assistant-message"], .font-claude-response, .font-claude-message, [data-is-streaming]';
      const turns = [...document.querySelectorAll(any)].filter((el) => !el.closest('#claude-java-ide-host, #ccp-tools-host, cx-quiz') && !el.parentElement?.closest(any))
        .map((el) => ({ role: el.matches('[data-testid="user-message"]') || el.querySelector('[data-testid="user-message"]') ? 'user' : 'assistant', el }));
      const md = CCPLIB.md.conversationMarkdown({ title: document.title, url: location.href, turns });
      const last = turns.filter((t) => t.role === 'assistant').pop();
      const lastMd = last ? CCPLIB.md.toMarkdown(last.el) : '';
      return { roles: turns.map((t) => t.role), md, cases: CCPLIB.cases.parseCases(lastMd) };
    })()`,
  );
  fs.writeFileSync(path.join(out, 'export.md'), parsed.md);
  step('export + case parsing', { roles: parsed.roles, mdChars: parsed.md.length, javaFence: /```java\n/.test(parsed.md), cases: parsed.cases });
  await shot(s, '2-answer');

  if (is11) {
    // 7. Outline on the real chat.
    await key(s, 'KeyO', 'O', 9);
    await cdp.sleep(700);
    const outline = await cdp.eval(s, () => {
      const r = document.getElementById('ccp-tools-host')?.shadowRoot;
      return { open: !!r?.querySelector('.panel:not([hidden])'), turns: r?.querySelectorAll('.outline > .turn').length ?? 0, heads: [...(r?.querySelectorAll('.heads button') ?? [])].map((b) => b.textContent).slice(0, 6) };
    });
    await shot(s, '3-outline');
    step('outline', outline);
    await key(s, 'KeyO', 'O', 9);

    // 8. Workspace: lesson detection → cases; run them if the runner is enabled.
    await cdp.eval(s, () => document.getElementById('claude-java-ide-host').shadowRoot.querySelector('#launch')?.click());
    await cdp.sleep(3500);
    await cdp.eval(s, () => [...document.getElementById('claude-java-ide-host').shadowRoot.querySelectorAll('.btab')].find((b) => /^Cases/.test(b.textContent))?.click());
    await cdp.sleep(500);
    const ws1 = await cdp.eval(s, () => {
      const r = document.getElementById('claude-java-ide-host').shadowRoot;
      return {
        title: r.querySelector('#title')?.textContent,
        files: [...r.querySelectorAll('.file-name')].map((f) => f.textContent.trim()),
        cases: [...r.querySelectorAll('.case')].map((c) => [...c.querySelectorAll('textarea')].map((t) => t.value)),
        track: r.querySelector('select[aria-label="Learning track"]')?.value,
      };
    });
    step('workspace detection', ws1);
    await cdp.eval(s, () => [...document.getElementById('claude-java-ide-host').shadowRoot.querySelectorAll('.toolbar button')].find((b) => b.textContent.includes('Cases'))?.click());
    let ran = null;
    for (let i = 0; i < 20; i++) {
      await cdp.sleep(1500);
      ran = await cdp.eval(s, () => {
        const r = document.getElementById('claude-java-ide-host').shadowRoot;
        return { verdicts: [...r.querySelectorAll('.case .verdict')].map((v) => v.textContent), setup: r.querySelector('.setup-title')?.textContent ?? null, chip: r.querySelector('.chip')?.textContent };
      });
      if (ran.verdicts.length || ran.setup) break;
    }
    await shot(s, '4-workspace');
    step('run cases (starter code)', ran);
  }
  return report;
};

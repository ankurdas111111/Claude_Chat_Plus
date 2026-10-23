// "Check this page" (popup button): tests every claude.ai selector and parser the extension relies on,
// against the live page, and saves a JSON report. When claude.ai changes its page, this shows what broke.
import { toMarkdown } from './markdown.js';
import { parseCases } from '../prep/cases.js';
import { listTurns, isStreaming, headings, download } from './page.js';

const visible = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};

/** Structural path of an element (tags + classes, no text), for diagnosing layout changes. */
function chain(el, depth = 5) {
  const out = [];
  for (let e = el, i = 0; e && i < depth; e = e.parentElement, i++) {
    const tid = e.getAttribute('data-testid');
    out.push(`${e.tagName.toLowerCase()}${tid ? `[data-testid=${tid}]` : ''}${e.className && typeof e.className === 'string' ? `.${e.className.trim().split(/\s+/).slice(0, 4).join('.')}` : ''}`);
  }
  return out;
}

export async function selfCheck(api, { save = true } = {}) {
  const checks = [];
  const add = (name, ok, detail = '') => checks.push({ name, ok: ok === null ? null : !!ok, detail: String(detail) });
  const onChat = /^\/chat\//.test(location.pathname);

  const composer = api.findComposer?.();
  add('Message box found', composer && visible(composer), composer ? `${composer.tagName.toLowerCase()}.${String(composer.className).split(/\s+/).slice(0, 3).join('.')}` : 'not found: sending to Claude will fail');
  const send = api.findSend?.();
  add('Send button found', !!send, send ? `aria-label="${send.getAttribute('aria-label')}"${send.disabled ? ' (disabled while the box is empty)' : ''}` : onChat ? 'not found: auto-send falls back to "press Send yourself"' : 'appears once you type');

  const turns = listTurns();
  const roles = turns.map((t) => (t.role === 'user' ? 'U' : 'C')).join('');
  const users = turns.filter((t) => t.role === 'user').length;
  add('Messages detected', onChat ? users > 0 && turns.length > users : null, onChat ? `${users} yours, ${turns.length - users} Claude's (order ${roles || '-'})` : 'open a conversation to test');
  add('Order alternates You/Claude', onChat ? !/UU|CC/.test(roles) : null, roles.length > 40 ? `${roles.slice(0, 40)}…` : roles);

  const blocks = api.codeBlocks?.() ?? [];
  add('Code blocks read', onChat ? blocks.length > 0 || null : null, blocks.length ? `${blocks.length} (${[...new Set(blocks.map((b) => b.language || 'plain'))].join(', ')})` : 'no code blocks in this chat');
  const exercise = api.detectExercise?.();
  add('Exercise detected', exercise ? true : null, exercise ? `starter: ${exercise.text.split('\n').find((l) => l.trim())?.slice(0, 60)}` : 'no exercise in the last messages (fine if this chat has none)');

  const lastClaude = turns.filter((t) => t.role === 'assistant').pop();
  let md = '';
  if (lastClaude) {
    md = toMarkdown(lastClaude.el);
    const pres = lastClaude.el.querySelectorAll('pre').length;
    const fences = (md.match(/^```/gm) ?? []).length / 2;
    add('Markdown export keeps code blocks', pres ? fences === pres : true, `${pres} code block(s) on the page, ${fences} in the export`);
    const stray = md.match(/^(copy|copied|java|python|javascript|text|plaintext)\s*$/gim) ?? [];
    add('No toolbar text leaks into export', stray.length === 0, stray.length ? `stray lines: ${stray.slice(0, 4).join(', ')}` : '');
    const cases = parseCases(md);
    add('Example cases read from the last answer', cases.length ? true : null, cases.length ? `${cases.length}: ${cases.map((c) => `${JSON.stringify(c.input)} → ${JSON.stringify(c.expected)}`).slice(0, 3).join('; ')}` : 'none in the last answer (fine if it has no Input/Output examples)');
    add('Headings for the outline', null, `${headings(lastClaude.el).length} in the last answer`);
  }
  add('Claude still writing', isStreaming() ? false : true, isStreaming() ? 'wait for the answer to finish, then check again' : 'no');

  const wsHost = document.getElementById('claude-java-ide-host');
  const wsRoot = wsHost?.shadowRoot;
  add('Workspace injected', !!wsHost && wsHost.style.display !== 'none', wsRoot?.querySelector('#panel:not([hidden])') ? 'panel open' : 'launcher');
  const tools = document.getElementById('ccp-tools-host');
  add('Chat tools injected', tools ? !tools.hidden || null : false, tools?.hidden ? 'turned off in the popup' : '');

  let runner = null;
  try {
    runner = await chrome.runtime.sendMessage({ type: 'runner', request: { action: 'ping' } });
  } catch (e) {
    runner = { ok: false, error: e.message };
  }
  add(
    'Java runner',
    runner?.ok && runner.javacAvailable,
    runner?.ok ? `Java ${runner.javaVersion}${runner.actions?.includes('cases') ? ', supports test cases' : ', old runner: re-run native-host/install.sh for faster cases'}` : runner?.error ?? 'no answer',
  );

  const firstPre = lastClaude?.el.querySelector('pre');
  const report = {
    extension: chrome.runtime.getManifest().version,
    checkedAt: new Date().toISOString(),
    path: location.pathname.replace(/[0-9a-f-]{20,}/g, '<id>'),
    userAgent: navigator.userAgent,
    checks,
    structure: {
      selectorCounts: Object.fromEntries(
        ['[data-testid="user-message"]', '[data-testid="assistant-message"]', '.font-claude-response', '.font-claude-message', '[data-is-streaming]', 'pre code', 'div.ProseMirror[contenteditable="true"]', 'button[aria-label="Send message"]'].map((s) => [s, document.querySelectorAll(s).length]),
      ),
      lastAnswerPath: lastClaude ? chain(lastClaude.el) : null,
      codeBlockPath: firstPre ? chain(firstPre) : null,
      codeBlockSiblings: firstPre ? [...(firstPre.parentElement?.parentElement?.children ?? [])].map((c) => `${c.tagName.toLowerCase()} "${c.textContent.trim().slice(0, 30)}"`) : null,
    },
    lastAnswerMarkdown: md.slice(0, 4000),
  };
  if (save) download('claude-chat-plus-check.json', JSON.stringify(report, null, 2), 'application/json');
  return report;
}

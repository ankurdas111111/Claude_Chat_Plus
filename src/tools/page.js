// claude.ai page adapter for the chat tools. Every selector the tools depend on lives here.
import { conversationKey, isConversationPath } from './route.js';
import { PALETTES } from './look.js';
import { mentionsSnapshotRequest, isSnapshotRequest } from '../prep/collect.js';
import { isTestsRequest } from '../prep/dsa.js';
import { isTaskRequest } from '../prep/sql.js';

const USER_SEL = '[data-testid="user-message"]';
const ASSISTANT_SEL = [
  '[data-testid="assistant-message"]',
  '.font-claude-response',
  '.font-claude-message',
  '[data-is-streaming]',
].join(', ');
const OWN_HOSTS = '#claude-java-ide-host, #ccp-tools-host, cx-quiz';

export function conversationId() {
  return conversationKey(location.pathname);
}

/** Chats, Cowork sessions, Claude Code sessions, projects and /new (see route.js). */
export function isChatPage() {
  return isConversationPath(location.pathname);
}

export function conversationTitle() {
  const t = document.title.replace(/\s*[-–|]\s*Claude\s*$/i, '').trim();
  return t && !/^claude$/i.test(t) ? t : 'Claude conversation';
}

/** Conversation turns in page order: [{ role, el, text }]. Nested matches collapse to the outermost. */
export function listTurns() {
  const any = `${USER_SEL}, ${ASSISTANT_SEL}`;
  return [...document.querySelectorAll(any)]
    .filter((el) => !el.closest(OWN_HOSTS) && !el.parentElement?.closest(any))
    .map((el) => ({
      role: el.matches(USER_SEL) || el.querySelector(USER_SEL) ? 'user' : 'assistant',
      el: /** @type {HTMLElement} */ (el),
      /** @type {string | undefined} */
      _text: undefined,
      // innerText forces layout; read it once per listTurns() (search re-reads it on every keystroke).
      get text() {
        return (this._text ??= (/** @type {HTMLElement} */ (el).innerText ?? el.textContent ?? '').trim());
      },
    }));
}

/** Claude's replies, in page order. */
export const assistantTurns = () => listTurns().filter((t) => t.role === 'assistant');

/** ⇣ Collect requests and their replies (what hide-collect.js hides), found from the text, so callers need not wait for the hiding. */
export function collectExchangeEls() {
  const turns = listTurns();
  const out = [];
  turns.forEach((t, i) => {
    // A Collect reply also gives itself away by its ```mastery rating, even when its request is not drawn yet.
    if (t.role === 'assistant' && t.el.querySelector('code.language-mastery')) return out.push(t.el);
    if (t.role !== 'user' || !(isSnapshotRequest(t.el.textContent) || mentionsSnapshotRequest(t.el.textContent) || isTestsRequest(t.el.textContent) || isTaskRequest(t.el.textContent))) return;
    out.push(t.el);
    if (turns[i + 1]?.role === 'assistant') out.push(turns[i + 1].el);
  });
  return [...new Set(out)];
}

const COMPOSER_SEL = 'div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"]';
/** Claude's message box: the page adapter's finder when it has one. @param {{ findComposer?: () => Element | null }} api */
export const composerBox = (api) => api.findComposer?.() ?? document.querySelector(COMPOSER_SEL);

const STREAM_SEL = '[data-is-streaming="true"]';
const STOP_SEL = 'button[aria-label="Stop response" i]';
const ACTIONS_SEL = '[data-testid="message-actions"]';

/**
 * Why the page looks busy, for isStreaming() and the self-check.
 * claude.ai shows a finished answer's action bar (Copy, Retry, time) only once the answer is complete, so a last
 * answer that has one is finished even when another signal is stale (seen 30-Nov-2026: an answer with its action
 * bar while the page still reported writing, which kept ⇣ Collect waiting forever).
 */
export function streamingSignals() {
  const turns = listTurns();
  const last = turns[turns.length - 1];
  const finished = !!last && last.role === 'assistant' && !!last.el.querySelector(ACTIONS_SEL);
  return {
    attr: document.querySelectorAll(STREAM_SEL).length,
    stop: !!document.querySelector(STOP_SEL),
    finished,
  };
}

/** Claude is still answering: the message says so, or the composer shows its Stop button, and the last answer has no action bar yet. */
export function isStreaming() {
  const s = streamingSignals();
  return !s.finished && (s.attr > 0 || s.stop);
}

/** A finished answer's action bar (Copy, Retry) is on this turn. */
export const hasActionBar = (el) => !!el.querySelector(ACTIONS_SEL);

const LINE_NO = '.linenumber, .react-syntax-highlighter-line-number, [class*="line-number" i], [data-line-number]';

/** Code blocks inside these turns, as shown: [{ text, language }]. Line-number gutters are left out. */
export function codeBlocksIn(els) {
  return els.flatMap((el) => [...el.querySelectorAll('pre')]).map((pre) => {
    const code = pre.querySelector('code') ?? pre;
    let node = code;
    if (code.querySelector(LINE_NO)) {
      node = /** @type {Element} */ (code.cloneNode(true));
      node.querySelectorAll(LINE_NO).forEach((n) => n.remove());
    }
    const lang = [...code.classList, ...pre.classList].find((l) => l.startsWith('language-'))?.slice(9) ?? '';
    return { text: (node.textContent ?? '').replace(/\s+$/, ''), language: lang };
  });
}

/**
 * The newest ⇣ Collect request on the page and Claude's turns after it: { replies: [el], finished } or null.
 * requests: how many requests the page showed before this one was sent, so an older pair is never taken.
 * assistants: how many answers the page showed then; used when the request does not read as one on the page.
 */
export function collectTurns({ requests = -1, assistants = -1 } = {}) {
  const turns = listTurns();
  let at = -1;
  let count = 0;
  turns.forEach((t, i) => {
    if (t.role === 'user' && mentionsSnapshotRequest(t.el.textContent)) (at = i), (count += 1);
  });
  const anchored = count > requests;
  if (!anchored) {
    const first = turns.filter((t) => t.role === 'assistant')[assistants];
    if (!first) return null;
    at = turns.indexOf(first) - 1;
  }
  // Found by count only, after a message that does not read as the request: maybe a pasted-text card, maybe the
  // request was never sent. The caller trusts it only when claude.ai's saved chat cannot settle it.
  const before = turns[at];
  const guessed = !anchored && before?.role === 'user' && !!before.el.textContent?.trim() && !mentionsSnapshotRequest(before.el.textContent);
  const replies = [];
  let j = at + 1;
  for (; j < turns.length && turns[j].role === 'assistant'; j += 1) replies.push(turns[j].el);
  return { replies, anchored, guessed, request: anchored ? (turns[at].el.textContent ?? '') : '', finished: replies.some(hasActionBar) || j < turns.length };
}

/** How many ⇣ Collect requests the page shows. */
export const collectRequestCount = () => listTurns().filter((t) => t.role === 'user' && mentionsSnapshotRequest(t.el.textContent)).length;

/** Headings inside an assistant turn, for the outline. */
export function headings(el) {
  return [...el.querySelectorAll('h1, h2, h3')]
    .filter((h) => !h.closest('pre, .sr-only'))
    .map((h) => ({ el: h, level: Number(h.tagName[1]), text: h.textContent.trim() }))
    .filter((h) => h.text);
}

function scrollParent(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (/auto|scroll/.test(overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Keep the message you are reading where it is for `ms`: when its window is resized, claude.ai jumps to the
 * last message. Lets go as soon as you scroll, click or type yourself.
 */
export function holdReadingPosition(ms = 5000) {
  const anchor = listTurns().find((t) => t.el.getBoundingClientRect().bottom > 80)?.el;
  if (!anchor) return () => {};
  const top = anchor.getBoundingClientRect().top;
  const scroller = scrollParent(anchor);
  const restore = () => {
    const d = anchor.isConnected ? anchor.getBoundingClientRect().top - top : 0;
    if (Math.abs(d) > 4) scroller.scrollBy(0, d);
  };
  const ac = new AbortController();
  const timers = [100, 300, 700, 1500, 3000].map((t) => setTimeout(restore, t));
  const stop = () => {
    ac.abort();
    timers.forEach(clearTimeout);
  };
  addEventListener('resize', restore, { signal: ac.signal });
  for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart']) addEventListener(type, stop, { capture: true, passive: true, signal: ac.signal });
  setTimeout(stop, ms);
  return stop;
}

/** Smoothly scroll a message into view and flash it so the eye finds it. */
export function reveal(el) {
  el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const prev = el.style.outline;
  const prevOffset = el.style.outlineOffset;
  el.style.outline = '2px solid #c96442';
  el.style.outlineOffset = '4px';
  setTimeout(() => {
    el.style.outline = prev;
    el.style.outlineOffset = prevOffset;
  }, 1600);
}

export function isDarkPage() {
  const root = document.documentElement;
  // A page colour chosen in the popup (Graphite, Night, Gruvbox…) decides first: claude.ai's own markers still
  // say "light" under a dark palette.
  const palette = root.hasAttribute('data-cx-on') ? PALETTES[root.getAttribute('data-cx-palette') ?? '']?.dark : null;
  if (typeof palette === 'boolean') return palette;
  if (root.dataset.mode === 'dark' || root.classList.contains('dark')) return true;
  if (root.dataset.mode === 'light') return false;
  const bg = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g)?.map(Number);
  if (!bg || (bg.length === 4 && bg[3] === 0)) return matchMedia('(prefers-color-scheme: dark)').matches;
  const [r, g, b] = bg;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** Save a file: text (UTF-8) or bytes (a .docx); the charset is added for text only. */
export function download(name, data, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([data], { type: typeof data === 'string' ? `${type};charset=utf-8` : type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

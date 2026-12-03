// Drills Claude wrote in the chat (a ```drills block, see prep/claude-drills.js): the block holds the answers,
// so it is hidden as soon as it appears and replaced by one line with an "Add to my drills" button.
import { DRILLS_LANG, looksLikeDrills, parseDrills } from '../prep/claude-drills.js';
import { listTurns } from './page.js';

const TAG = 'cx-drills';
const HIDDEN = 'data-ccp-hidden'; // also keeps the block out of the workspace's "code in this chat" list
const MARK = 'data-ccp-drills';
let css = null;
/** @type {WeakMap<Element, any>} */
const markers = new WeakMap();
/** @type {WeakMap<Element, Element>} */
const frames = new WeakMap();

function ensureStyle() {
  if (document.getElementById('ccp-drills-style')) return;
  const s = document.createElement('style');
  s.id = 'ccp-drills-style';
  // The first rule works the moment Claude starts the block (no script has to notice it): no flash of answers.
  s.textContent = `pre:has(code.language-${DRILLS_LANG}), cx-code-toolbar:has(+ pre code.language-${DRILLS_LANG}), [${MARK}], cx-code-toolbar:has(+ [${MARK}]) { display: none !important; }`;
  (document.head ?? document.documentElement).append(s);
}

/** Code blocks in the chat that are drill replies: [{ pre, text }] in page order. */
export function findDrillBlocks() {
  return [...document.querySelectorAll('pre code')]
    .filter((c) => !c.closest('#ccp-tools-host, #claude-java-ide-host') && (c.classList.contains(`language-${DRILLS_LANG}`) || looksLikeDrills(c.textContent)))
    .map((c) => ({ pre: /** @type {HTMLElement} */ (c.closest('pre')), text: c.textContent ?? '' }));
}

/** Drill blocks Claude has finished writing (one still being written is left out). */
export function finishedDrillBlocks(streaming) {
  const blocks = findDrillBlocks();
  if (!streaming) return blocks;
  const turns = listTurns();
  const live = turns[turns.length - 1];
  return blocks.filter(({ pre }) => !(live?.role === 'assistant' && live.el.contains(pre)));
}

/** claude.ai frames a code block (language label, copy button): hide the frame when it holds nothing but this block. */
function frameOf(pre) {
  let el = pre;
  const size = (pre.textContent ?? '').length;
  for (let p = pre.parentElement, i = 0; p && i < 4; p = p.parentElement, i += 1) {
    if (p.querySelectorAll('pre').length !== 1 || (p.textContent ?? '').length > size + 60 || p.matches('[data-is-streaming], .font-claude-response, .font-claude-message, [data-testid="assistant-message"], main, body')) break;
    el = p;
  }
  return el;
}

function marker() {
  /** @type {HTMLElement & { update?: (o: { count: number, writing: boolean, onAdd: () => Promise<string> }) => void }} */
  const host = document.createElement(TAG);
  const root = host.attachShadow({ mode: 'open' });
  css ??= new CSSStyleSheet();
  css.replaceSync(`:host { display: block; margin: 8px 0; font: 12.5px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: inherit; }
.m { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 12px; border: 1px solid rgba(127,127,127,.5); border-radius: 10px; }
button { font: inherit; font-weight: 600; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: 6px; padding: 3px 10px; cursor: pointer; }
button:disabled { opacity: .6; cursor: default; }
button:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }`);
  root.adoptedStyleSheets = [css];
  const text = document.createElement('span');
  text.setAttribute('role', 'status');
  const btn = document.createElement('button');
  btn.type = 'button';
  const box = document.createElement('div');
  box.className = 'm';
  box.append(text, btn);
  root.append(box);
  let state = '';
  host.update = ({ count, writing, onAdd }) => {
    const next = `${count}|${writing}`;
    if (host.dataset.added || next === state) return;
    state = next;
    text.textContent = writing ? '✦ Claude is writing practice drills…' : count ? `✦ ${count} practice drill${count === 1 ? '' : 's'} from Claude. The answers are hidden so you can type them from memory.` : '✦ Claude tried to write drills, but none could be read.';
    btn.hidden = writing || !count;
    btn.textContent = 'Add to my drills';
    btn.onclick = async () => {
      btn.disabled = true;
      text.textContent = await onAdd();
      host.dataset.added = '1';
      btn.hidden = true;
    };
  };
  return host;
}

/**
 * Run after every page update: hides drill blocks and keeps their one-line marker current.
 * onAdd(text) → Promise<string>: adds the block's drills and returns the line to show in its place.
 */
export function markDrillBlocks(streaming, onAdd) {
  const blocks = findDrillBlocks();
  if (!blocks.length) return;
  ensureStyle();
  // Only a block in the answer Claude is writing now can still be growing (an older one keeps its Add button).
  const turns = streaming ? listTurns() : [];
  const live = turns[turns.length - 1];
  blocks.forEach(({ pre, text }) => {
    const frame = frameOf(pre);
    // claude.ai may wrap the block differently as it streams: one marker per block, moved to the current frame.
    let m = markers.get(pre);
    const old = frames.get(pre);
    if (old && old !== frame) old.removeAttribute(MARK);
    frames.set(pre, frame);
    if (!frame.hasAttribute(MARK)) frame.setAttribute(MARK, '');
    if (!pre.hasAttribute(HIDDEN)) pre.setAttribute(HIDDEN, '');
    const sibling = /** @type {ReturnType<typeof marker>} */ (frame.nextElementSibling);
    if (!m?.isConnected && sibling?.tagName?.toLowerCase() === TAG) m = sibling;
    if (!m) m = marker();
    if (frame.nextElementSibling !== m) frame.after(m);
    markers.set(pre, m);
    const writing = !!live && live.role === 'assistant' && live.el.contains(pre);
    m.update({ count: writing ? 0 : parseDrills(text).drills.length, writing, onAdd: () => onAdd(text) });
  });
}

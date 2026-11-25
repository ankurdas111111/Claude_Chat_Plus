// Results card under Claude's grading reply: score, XP, per-question verdict (correctable), how each
// concept moved, and what to do next.
import { flipVerdict, replyKey } from './learn.js';
import { h, store } from './dom.js';
import { isDarkPage } from './page.js';
import { STATUS_LABEL as STATUS } from './concepts-view.js';

const TAG = 'cx-results';
const CSS = `
:host { display: block; margin: 10px 0 18px; font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: inherit; }
.card { border: 1px solid rgba(127,127,127,.45); border-radius: 12px; padding: 12px 14px; background: rgba(127,127,127,.06); }
.top { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.score { font-size: 1.15em; font-weight: 700; }
.xp { font-weight: 700; color: #b4532f; }
.cele { margin: 6px 0 0; padding: 6px 10px; border-radius: 8px; background: rgba(201,100,66,.14); font-weight: 600; }
ol { margin: 10px 0 0; padding: 0; list-style: none; }
li { display: grid; grid-template-columns: 1.6em 1fr auto; gap: 6px; padding: 6px 0; border-top: 1px solid rgba(127,127,127,.22); align-items: start; }
li:first-child { border-top: 0; }
.n { opacity: .7; }
.q { min-width: 0; overflow-wrap: anywhere; }
.ans { display: block; font-size: .88em; opacity: .75; }
.vs { display: inline-flex; border: 1px solid rgba(127,127,127,.45); border-radius: 7px; overflow: hidden; }
.vs button { font: inherit; font-size: 12px; border: 0; background: transparent; color: inherit; padding: 4px 9px; min-width: 30px; min-height: 26px; cursor: pointer; }
.vs button + button { border-left: 1px solid rgba(127,127,127,.35); }
.vs button[aria-pressed="true"].right { background: rgba(47,122,67,.22); color: #1e7a3c; font-weight: 700; }
.vs button[aria-pressed="true"].partial { background: rgba(160,120,20,.2); color: #8a6a12; font-weight: 700; }
.vs button[aria-pressed="true"].wrong { background: rgba(180,35,24,.18); color: #b42318; font-weight: 700; }
.moves { margin: 10px 0 0; display: flex; flex-direction: column; gap: 3px; }
.mv { display: flex; gap: 8px; align-items: center; }
.bar { flex: none; width: 70px; height: 6px; border-radius: 3px; background: rgba(127,127,127,.25); overflow: hidden; }
.bar > span { display: block; height: 100%; background: #c96442; }
.up { color: #1e7a3c; font-weight: 700; } .down { color: #b42318; font-weight: 700; }
.st { font-size: .85em; padding: 0 6px; border-radius: 999px; border: 1px solid rgba(127,127,127,.4); }
.actions { margin-top: 10px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.actions button { font: inherit; font-size: 12.5px; color: inherit; background: transparent; border: 1px solid rgba(127,127,127,.5); border-radius: 8px; padding: 5px 11px; cursor: pointer; }
.actions button.primary { background: #b35634; border-color: #b35634; color: #fff; font-weight: 600; }
.hint { font-size: .8em; opacity: .65; margin-left: auto; }
button:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }
/* Follows the page's theme (claude.ai's and the extension's palettes), not the operating system's. */
:host([data-theme="dark"]) .xp { color: #e39a7d; }
:host([data-theme="dark"]) .up, :host([data-theme="dark"]) .vs button[aria-pressed="true"].right { color: #7fcf8d; }
:host([data-theme="dark"]) .down, :host([data-theme="dark"]) .vs button[aria-pressed="true"].wrong { color: #f19a9a; }
:host([data-theme="dark"]) .vs button[aria-pressed="true"].partial { color: #e7c46b; }
:host([data-theme="dark"]) button:focus-visible { outline-color: #7aa7ff; }
`;
let sheet = null;

/** Put (or refresh) the card after a grading reply. actions: { review(), quiz(conceptIds) } */
function showResults(replyEl, result, actions) {
  let host = replyEl.nextElementSibling?.tagName?.toLowerCase() === TAG ? replyEl.nextElementSibling : null;
  if (!host) {
    host = document.createElement(TAG);
    const root = host.attachShadow({ mode: 'open' });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    for (const t of ['keydown', 'keypress', 'keyup']) host.addEventListener(t, (e) => e.stopPropagation());
    replyEl.after(host);
  }
  host.dataset.theme = isDarkPage() ? 'dark' : 'light';
  draw(host, result, actions);
}

function draw(host, res, actions) {
  const missed = res.items.filter((i) => i.verdict && i.verdict !== 'right');
  const verdictButtons = (it) =>
    h(
      'span',
      { class: 'vs', role: 'group', 'aria-label': `Grade for question ${it.n}` },
      [['right', '✓'], ['partial', '~'], ['wrong', '✗']].map(([v, sym]) =>
        h(
          'button',
          {
            type: 'button',
            class: v,
            'aria-pressed': String(it.verdict === v),
            title: { right: 'Right', partial: 'Partly right', wrong: 'Wrong' }[v],
            onClick: async () => {
              if (it.verdict === v) return;
              const next = await flipVerdict(res.key, it.n, v);
              if (next) draw(host, next, actions);
            },
          },
          sym,
        ),
      ),
    );
  const moves = (res.deltas ?? []).filter((d) => d.to != null);
  host.shadowRoot.replaceChildren(
    h(
      'div',
      { class: 'card', role: 'region', 'aria-label': 'Quiz result' },
      h('div', { class: 'top' }, h('span', { class: 'score' }, `${res.right}/${res.total} right`), h('span', { class: 'xp' }, `+${res.xp} XP`), h('span', { class: 'hint' }, 'Grade read wrong? Click the right mark.')),
      (res.celebrations ?? []).length ? h('p', { class: 'cele' }, res.celebrations.join(' · ')) : null,
      h(
        'ol',
        {},
        res.items.map((it) =>
          h('li', {}, h('span', { class: 'n' }, `${it.n}.`), h('span', { class: 'q' }, it.text.length > 140 ? `${it.text.slice(0, 140)}…` : it.text, h('span', { class: 'ans' }, `You: ${it.answer}`)), it.verdict || it.answer ? verdictButtons(it) : h('span', {}, '')),
        ),
      ),
      moves.length
        ? h(
            'div',
            { class: 'moves' },
            moves.map((d) => {
              const diff = (d.to ?? 0) - (d.from ?? 50);
              return h(
                'div',
                { class: 'mv' },
                h('span', { class: 'bar', title: `${d.to}/100` }, h('span', { style: `width:${d.to}%` })),
                h('span', {}, d.label),
                h('span', { class: diff >= 0 ? 'up' : 'down' }, `${d.from == null ? 'new' : d.from} → ${d.to} ${diff >= 0 ? '▲' : '▼'}`),
                d.statusFrom !== d.statusTo ? h('span', { class: 'st' }, `${STATUS[d.statusFrom] ?? ''} → ${STATUS[d.statusTo] ?? ''}`) : null,
              );
            }),
          )
        : null,
      h(
        'div',
        { class: 'actions' },
        missed.length ? h('button', { type: 'button', class: 'primary', onClick: () => actions.quiz([...new Set(missed.flatMap((i) => i.concepts))]) }, 'Quiz me on what I missed') : null,
        missed.length ? h('button', { type: 'button', onClick: () => actions.review() }, `Review mistakes (${missed.length} saved)`) : h('span', {}, 'Nothing missed. Keep going.'),
      ),
    ),
  );
}

/** Re-attach saved cards after a reload or when claude.ai re-renders the conversation. */
// Runs after every page update: hash each finished reply once (per element) and keep the stored
// results in memory, refreshed when they change.
const keys = new WeakMap();
let cache = null;
chrome.storage.onChanged.addListener((c, area) => area === 'local' && c.ccpResults && (cache = null));

export async function restoreResults(assistantEls, actions) {
  cache ??= await store.get('ccpResults', {});
  if (!Object.keys(cache).length) return;
  // Only the latest reply can still be changing: earlier ones keep the key they were hashed with, so a settle
  // no longer serialises the text of every reply in a long chat.
  const latest = assistantEls[assistantEls.length - 1];
  for (const el of assistantEls) {
    if (el.nextElementSibling?.tagName?.toLowerCase() === TAG) continue;
    let k = keys.get(el);
    if (!k || (el === latest && k.len !== el.textContent.length)) keys.set(el, (k = { key: replyKey(el), len: el.textContent.length }));
    const r = cache[k.key];
    if (r) showResults(el, r, actions);
  }
}

// Chat tools for claude.ai: outline + search, prompt library + palette, bookmarks, export.
// Started by the core (src/core/content.js) with the shared message-box helpers.
import { conversationMarkdown, allCode, safeFileName, toMarkdown } from './markdown.js';
import { DEFAULT_PROMPTS, PROMPTS_KEY, normalizePrompts, fillPrompt, needsInput, searchPrompts, newId } from './prompts.js';
import { listTurns, headings, reveal, conversationId, conversationTitle, isChatPage, isDarkPage, isStreaming, download, copyText } from './page.js';
import { conversationPath } from './route.js';
import { CSS } from './style.js';
import { h, store, extensionAlive } from './dom.js';
import { Doubts, DOUBT_CSS } from './doubts.js';
import { renderConcepts, quizPrompt } from './concepts-view.js';
import { checkGrading, checkScorecard, readLearnState, recordSeen, recordDoubt, recordEvidence } from './learn.js';
import { renderPlan } from './plan-view.js';
import { explainPrompt } from '../prep/concepts.js';
import { restoreResults } from './results.js';
import { renderInterview } from './interview-view.js';
import { hideCollectTurns, isHidden } from './hide-collect.js';
import { RERENDER_KEYS } from './java-view.js';
import { BACKUP_KEYS } from '../prep/backup.js';
import { studyNotesMarkdown, ankiCsv } from '../prep/study.js';
import { startHelperTab, isHelperTab } from './helper-tab.js';

const BOOKMARKS_KEY = 'ccpBookmarks';
const MAX_BOOKMARKS = BACKUP_KEYS[BOOKMARKS_KEY].cap; // the backup merge keeps the same number
const PREFS_KEY = 'chatPrefs';
const JUMP_KEY = 'ccpJump';
// Learning records the Concepts / Interview / Plan views draw from.
const LEARNING_KEYS = [...RERENDER_KEYS, 'ccpKit', 'ccpRound', 'ccpRounds', 'ccpPlan'];
/** The storage keys each tab shows: an open tab re-renders only when one of these changes. */
const TAB_KEYS = {
  plan: ['ccpPlan'],
  concepts: LEARNING_KEYS,
  interview: LEARNING_KEYS,
  outline: [BOOKMARKS_KEY],
  prompts: [PROMPTS_KEY],
  bookmarks: [BOOKMARKS_KEY],
  export: [],
};
/** A mutation that only adds or removes the extension's own page elements (code toolbars, quiz and run cards). */
const ownInsert = (r) => {
  const nodes = [...r.addedNodes, ...r.removedNodes];
  return nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && /** @type {Element} */ (n).tagName.startsWith('CX-'));
};

export function startTools(api) {
  if (document.getElementById('ccp-tools-host')) return null;
  const tools = new Tools(api);
  globalThis.__ccpTools = tools; // the workspace's Java tab sends "Explain" to the doubts chat through it
  tools.init().catch((e) => console.error('[Claude Chat Plus] Chat tools failed to start:', e));
  return tools;
}

class Tools {
  constructor(api) {
    this.api = api;
    this.tab = 'concepts';
    this.conceptState = { filter: 'all', query: '', open: null };
    this.interviewState = { section: 'lld' };
    this.planState = {};
    /** @type {HTMLElement | null} */
    this.floatToast = null;
    this.floatTimer = 0;
    this.toastTimer = 0;
    this.enabled = true;
    this.prompts = DEFAULT_PROMPTS;
    this.bookmarks = [];
    this.query = '';
  }

  async init() {
    const [prefs, prompts, bookmarks, tab] = await Promise.all([
      store.get(PREFS_KEY, {}),
      store.get(PROMPTS_KEY, null),
      store.get(BOOKMARKS_KEY, []),
      store.get('ccpToolsTab', 'concepts'),
    ]);
    this.enabled = prefs.enabled !== false && prefs.tools !== false;
    this.prompts = normalizePrompts(prompts);
    this.bookmarks = bookmarks;
    this.tab = tab || 'concepts';
    startHelperTab(this.api);
    this.build();
    chrome.storage.onChanged.addListener((changes, area) => {
      // Inline-ask replies stream through storage several times a second: none of them concern this panel.
      if (area !== 'local' || Object.keys(changes).every((k) => k.startsWith('ccpHelperReply:'))) return;
      if (changes[PREFS_KEY]) {
        const p = /** @type {any} */ (changes[PREFS_KEY].newValue ?? {});
        this.enabled = p.enabled !== false && p.tools !== false;
        this.sync();
      }
      if (changes[PROMPTS_KEY]) this.prompts = normalizePrompts(changes[PROMPTS_KEY].newValue);
      if (changes[BOOKMARKS_KEY]) this.bookmarks = /** @type {any[]} */ (changes[BOOKMARKS_KEY].newValue ?? []);
      if (changes.ccpDoubtLinks) this.doubts.refreshRole();
      if (!this.panel.hidden && (TAB_KEYS[this.tab] ?? []).some((k) => changes[k])) this.render({ keepScroll: true });
    });
    let timer = null;
    this.observer = new MutationObserver((records) => {
      if (!extensionAlive()) return this.retire();
      if (records.every((r) => this.host.contains(r.target) || r.target === this.host || ownInsert(r))) return;
      clearTimeout(timer);
      timer = setTimeout(() => this.onPageChange(), 400);
    });
    this.observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    this.intervals = [
      setInterval(() => (extensionAlive() ? this.syncShift() : this.retire()), 1000),
      // The system-design round guide shows elapsed minutes: refresh it while it is on screen.
      setInterval(() => !this.panel.hidden && this.tab === 'interview' && this.interviewState.section === 'hld' && this.render({ keepScroll: true }), 30000),
    ];
    this.sync();
    this.resumeJump();
  }

  // ---------- shell ----------

  build() {
    this.host = h('div', { id: 'ccp-tools-host' });
    const root = this.host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + DOUBT_CSS);
    root.adoptedStyleSheets = [sheet];
    for (const t of ['keydown', 'keypress', 'keyup']) this.host.addEventListener(t, (e) => e.stopPropagation());

    this.fab = h('button', { class: 'fab', type: 'button', title: 'Chat tools: study plan, concepts, outline, prompts, bookmarks, export (Alt+Shift+O; plan: Alt+Shift+L)', 'aria-label': 'Chat tools', 'aria-expanded': 'false', onClick: () => this.toggle() }, '☰');
    this.tabButtons = [
      ['plan', 'Plan'],
      ['concepts', 'Concepts'],
      ['interview', 'Interview'],
      ['outline', 'Outline'],
      ['prompts', 'Prompts'],
      ['bookmarks', 'Saved'],
      ['export', 'Export'],
    ].map(([id, label]) => h('button', { class: 'tab', type: 'button', role: 'tab', 'data-tab': id, onClick: () => this.openTab(id) }, label));
    this.body = h('div', { class: 'body', role: 'tabpanel' });
    this.toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
    this.panel = h(
      'section',
      { class: 'panel', 'aria-label': 'Chat tools', hidden: true },
      h('header', { class: 'hdr' }, h('nav', { class: 'tabs', role: 'tablist' }, this.tabButtons), h('button', { class: 'x', type: 'button', 'aria-label': 'Close chat tools', title: 'Close (Esc)', onClick: () => this.close() }, '✕')),
      this.body,
      this.toastEl,
    );
    this.palette = h('div', { class: 'palette-wrap', hidden: true, onClick: (e) => e.target === this.palette && this.closePalette() });
    root.append(this.fab, this.panel, this.palette);
    this.doubts = new Doubts(root, this.api, (t, tone) => this.toast(t, tone, true), { save: (quote, node) => this.savePassage(quote, node) });
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'doubt:switch-key') this.doubts.switchWindow();
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    document.body.append(this.host);
  }

  sync() {
    const show = this.enabled && isChatPage();
    this.host.hidden = !show;
    if (!show) {
      this.panel.hidden = true;
      this.palette.hidden = true;
    }
    this.host.dataset.theme = isDarkPage() ? 'dark' : 'light';
    this.syncShift();
  }

  /** Step aside while the code workspace is open (its panel owns the right edge). */
  syncShift() {
    const panel = this.api.workspace?.panel;
    this.host.toggleAttribute('data-shift', !!panel && !panel.hidden);
  }

  /**
   * The extension was updated or reloaded while this tab stayed open: every chrome.* call now throws. Stop all
   * work (observer, timers, shortcuts) and say how to get the tools back, once.
   */
  retire() {
    if (this.retired) return;
    this.retired = true;
    this.observer?.disconnect();
    for (const id of this.intervals ?? []) clearInterval(id);
    this.panel.hidden = true;
    this.palette.hidden = true;
    this.fab.hidden = true;
    this.host.shadowRoot.append(
      h(
        'div',
        { class: 'toast float warn retired', role: 'alert' },
        'Claude Chat Plus was updated. Refresh this tab to use it again. ',
        h('button', { type: 'button', class: 'btn small', onClick: () => location.reload() }, 'Refresh'),
      ),
    );
  }

  onPageChange() {
    if (!document.getElementById('ccp-tools-host')) document.body.append(this.host);
    const route = location.pathname;
    if (route !== this.route) {
      this.route = route;
      this.query = '';
      this.doubts.refreshRole();
    }
    this.sync();
    if (this.enabled && isChatPage()) hideCollectTurns(listTurns(), isStreaming());
    if (this.enabled && isChatPage()) this.learnFromPage().catch((e) => console.warn('[Claude Chat Plus] Reading the chat for learning records failed:', e));
    if (!this.panel.hidden && (this.tab === 'outline' || this.tab === 'export')) this.render({ keepScroll: true });
  }

  /** Once Claude has finished writing: read quiz grading, note lesson topics, count doubts typed in the doubts chat. */
  async learnFromPage() {
    // The code-helper chat answers questions about your code; it is not a lesson to learn from.
    if (isStreaming() || (await isHelperTab())) return;
    const turns = listTurns();
    const claude = turns.filter((t) => t.role === 'assistant');
    const last = claude[claude.length - 1];
    if (!last) return;
    const els = claude.map((t) => t.el);
    // One storage read for both checks; they touch different keys, so they run side by side.
    const { pendingQuizzes, round } = await readLearnState();
    const [g, card] = await Promise.all([
      checkGrading(els, { pendingQuizzes, turns }),
      // A mock round ends with a ```scorecard block: keep the scores (never blocks the chat if it is missing or garbled).
      checkScorecard(els, { round, turns }).catch(() => null),
    ]);
    if (g) {
      const missed = g.total - g.right;
      this.toast(`${g.right}/${g.total} right · +${g.xp} XP${missed ? ` · ${missed} saved for review` : ''}${g.celebrations?.length ? ` · ${g.celebrations.join(' · ')}` : ''}`, missed ? 'warn' : 'ok', true);
    }
    restoreResults(els, this.resultActions());
    if (card) this.toast(`Round scored: ${card.line}${card.first_gap ? ` · first gap: ${card.first_gap}` : ''}`, 'ok', true);
    recordSeen(last.el, turns);
    if (this.doubts.role === 'doubts') {
      const mine = turns.filter((t) => t.role === 'user');
      const q = mine[mine.length - 1];
      if (q && q.text !== this.lastDoubtText) {
        this.lastDoubtText = q.text;
        if (!/^This is my doubts chat|^From my lesson:/.test(q.text)) recordDoubt(q.text);
      }
    }
  }

  resultActions() {
    return { quiz: (ids) => this.quizOn(ids), review: () => this.openWorkspace('review') };
  }

  onKey(e) {
    if (this.retired || !this.enabled || !isChatPage() || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    const action = {
      KeyO: () => this.toggle(),
      KeyP: () => this.openPalette(),
      KeyD: () => this.doubts.switchWindow(),
      KeyL: () => (!this.panel.hidden && this.tab === 'plan' ? this.close() : (store.set('ccpToolsTab', 'plan'), this.open('plan'))),
    }[e.code];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  }

  toggle() {
    this.panel.hidden ? this.open() : this.close();
  }

  open(tab) {
    if (tab) this.tab = tab;
    this.sync();
    this.panel.hidden = false;
    this.fab.setAttribute('aria-expanded', 'true');
    this.render();
    requestAnimationFrame(() => this.body.querySelector('input, button')?.focus());
  }

  close() {
    this.panel.hidden = true;
    this.fab.setAttribute('aria-expanded', 'false');
    this.fab.focus();
  }

  openTab(id) {
    this.tab = id;
    store.set('ccpToolsTab', id);
    this.render();
  }

  /** float: show over the page even when the panel is closed (doubts, quiz grading). */
  toast(text, tone = 'ok', float = false) {
    if (float && this.panel.hidden) {
      this.floatToast ??= h('div', { class: 'toast float', role: 'status' });
      if (!this.floatToast.isConnected) this.host.shadowRoot.append(this.floatToast);
      this.floatToast.textContent = text;
      this.floatToast.className = `toast float ${tone}`;
      this.floatToast.hidden = false;
      clearTimeout(this.floatTimer);
      this.floatTimer = setTimeout(() => (this.floatToast.hidden = true), 4500);
      return;
    }
    this.toastEl.textContent = text;
    this.toastEl.className = `toast ${tone}`;
    this.toastEl.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastEl.hidden = true), 2600);
  }

  render({ keepScroll = false } = {}) {
    for (const b of this.tabButtons) {
      const on = b.dataset.tab === this.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    }
    const scroll = keepScroll ? this.body.querySelector('.scroll')?.scrollTop : 0;
    const active = keepScroll ? this.host.shadowRoot.activeElement : null;
    const asyncView = {
      plan: () =>
        renderPlan(
          {
            insert: (text) => this.api.insert(text),
            evidence: (kind, concepts, detail) => recordEvidence(kind, concepts, { detail }),
            copy: (text) => copyText(text),
            toast: (text, tone) => this.toast(text, tone),
          },
          this.planState,
          () => this.render({ keepScroll: true }),
        ),
      interview: () =>
        renderInterview(
          {
            start: (text) => this.sendPrompt(text, 'Round started: Claude is your interviewer.'),
            insert: async (text) => {
              try {
                await this.api.insert(text);
                this.toast('Added to the message box.', 'ok', true);
              } catch (e) {
                this.toast(e.message, 'error', true);
              }
            },
            explain: (text) => this.doubts.ask({ question: text }),
            addFiles: async (files) => (await this.openWorkspace('code'))?.views?.code?.addFiles?.(files),
          },
          this.interviewState,
          () => this.render({ keepScroll: true }),
        ),
      concepts: () =>
        renderConcepts(
          {
            quiz: (ids) => this.quizOn(ids),
            review: () => this.openWorkspace('review'),
            sheetSwitch: true,
            explain: (id) => this.doubts.ask({ question: explainPrompt(id) }),
          },
          this.conceptState,
          () => this.render({ keepScroll: true }),
        ),
    }[this.tab];
    if (asyncView) {
      const tab = this.tab;
      asyncView().then((v) => {
        if (this.tab !== tab) return;
        this.body.replaceChildren(v);
        const sc = this.body.querySelector('.scroll');
        if (sc && scroll) sc.scrollTop = scroll;
        // A search box that re-renders on every key (Plan topics) keeps focus and the caret at the end.
        const label = active?.classList?.contains('search') && active.getAttribute('aria-label');
        const s = label && [...this.body.querySelectorAll('.search')].find((x) => x.getAttribute('aria-label') === label);
        if (s) {
          s.focus();
          s.setSelectionRange?.(s.value.length, s.value.length);
        }
      });
      return;
    }
    const view = { outline: () => this.renderOutline(), prompts: () => this.renderPrompts(), bookmarks: () => this.renderBookmarks(), export: () => this.renderExport() }[this.tab]?.() ?? this.renderOutline();
    this.body.replaceChildren(view);
    const sc = this.body.querySelector('.scroll');
    if (sc && scroll) sc.scrollTop = scroll;
    if (active?.classList?.contains('search')) {
      const s = this.body.querySelector('.search');
      s?.focus();
      s?.setSelectionRange(s.value.length, s.value.length);
    }
  }

  quizOn(ids) {
    return this.sendPrompt(quizPrompt(ids), 'Quiz requested. Answer it in the card under Claude\'s reply.');
  }

  /** Put a prepared prompt in Claude's box and send it. */
  async sendPrompt(text, okMessage) {
    try {
      await this.api.insert(text);
      const sent = await this.api.send();
      this.toast(sent ? okMessage : 'Added to the message box. Press Send.', sent ? 'ok' : 'warn', true);
    } catch (e) {
      this.toast(e.message, 'error', true);
    }
  }

  /** Open the code workspace on a tab; returns it (or null when it failed to start). */
  async openWorkspace(tab) {
    const w = this.api.workspace;
    if (!w) return null;
    await w.openPanel?.();
    await w.openTab?.(tab);
    return w;
  }

  // ---------- outline ----------

  renderOutline() {
    const turns = listTurns().filter((t) => !isHidden(t.el));
    const search = h('input', {
      class: 'search',
      type: 'search',
      placeholder: 'Search this chat…',
      'aria-label': 'Search this chat',
      value: this.query,
      onInput: () => {
        this.query = search.value;
        this.renderOutlineList(list, turns);
      },
      onKeydown: (e) => {
        if (e.key === 'Enter') list.querySelector('.turn button.jump')?.click();
      },
    });
    const list = h('ol', { class: 'scroll outline' });
    this.renderOutlineList(list, turns);
    const counts = `${turns.filter((t) => t.role === 'user').length} questions · ${turns.filter((t) => t.role === 'assistant').length} answers`;
    return h(
      'div',
      { class: 'view' },
      h('div', { class: 'bar' }, search),
      turns.length ? h('p', { class: 'meta' }, counts, isStreaming() ? ' · Claude is still writing…' : '') : null,
      turns.length ? list : h('p', { class: 'empty' }, 'No messages on this page yet.'),
    );
  }

  renderOutlineList(list, turns) {
    const q = this.query.trim().toLowerCase();
    const conv = conversationId();
    const marked = new Set(this.bookmarks.filter((b) => b.conv === conv && b.kind !== 'passage').map((b) => b.turn));
    const items = [];
    let shown = 0;
    turns.forEach((t, i) => {
      const text = t.text;
      if (q && !text.toLowerCase().includes(q)) return;
      shown += 1;
      const first = text.split('\n').find((l) => l.trim()) ?? '';
      const hs = t.role === 'assistant' ? headings(t.el) : [];
      const label = q ? snippet(text, q) : first.slice(0, 140);
      const star = marked.has(i);
      items.push(
        h(
          'li',
          { class: `turn ${t.role}` },
          h(
            'div',
            { class: 'turn-row' },
            h('span', { class: 'who', 'aria-hidden': 'true' }, t.role === 'user' ? 'You' : 'Claude'),
            h('button', { class: 'jump', type: 'button', title: 'Scroll to this message', onClick: () => reveal(t.el) }, q ? highlight(label, q) : label || '(empty)'),
            h('button', { class: `icon${star ? ' on' : ''}`, type: 'button', 'aria-pressed': String(star), title: star ? 'Remove bookmark' : 'Bookmark this message', 'aria-label': star ? 'Remove bookmark' : 'Bookmark this message', onClick: () => this.toggleBookmark(i, t) }, star ? '★' : '☆'),
            h('button', { class: 'icon', type: 'button', title: 'Copy as Markdown', 'aria-label': 'Copy this message as Markdown', onClick: async () => this.toast((await copyText(toMarkdown(t.el))) ? 'Copied as Markdown.' : 'Copy failed.', 'ok') }, '⧉'),
          ),
          hs.length && !q
            ? h(
                'ul',
                { class: 'heads' },
                hs.slice(0, 12).map((x) => h('li', { class: `lvl${x.level}` }, h('button', { type: 'button', class: 'jump small', onClick: () => reveal(x.el) }, x.text))),
              )
            : null,
        ),
      );
    });
    list.replaceChildren(...(items.length ? items : [h('li', { class: 'empty' }, q ? `No message contains “${this.query.trim()}”.` : 'No messages yet.')]));
    if (q) list.prepend(h('li', { class: 'meta' }, `${shown} match${shown === 1 ? '' : 'es'}`));
  }

  // ---------- bookmarks ----------

  async toggleBookmark(turn, t) {
    const conv = conversationId();
    if (!conv) {
      this.toast('Send a message first: new chats have no address to come back to.', 'warn');
      return;
    }
    // Saved passages share the turn index; ☆ is about whole-message bookmarks only.
    const i = this.bookmarks.findIndex((b) => b.conv === conv && b.turn === turn && b.kind !== 'passage');
    if (i >= 0) this.bookmarks.splice(i, 1);
    else
      this.bookmarks.unshift({
        id: newId(),
        conv,
        title: conversationTitle(),
        turn,
        role: t.role,
        snippet: t.text.replace(/\s+/g, ' ').slice(0, 200),
        note: '',
        at: Date.now(),
      });
    this.bookmarks = this.bookmarks.slice(0, MAX_BOOKMARKS);
    await store.set(BOOKMARKS_KEY, this.bookmarks);
    this.toast(i >= 0 ? 'Bookmark removed.' : 'Bookmarked. Find it in the Bookmarks tab from any chat.', 'ok');
    this.render({ keepScroll: true });
  }

  /** A selected passage (not a whole message): kept with the bookmarks, exported as study notes / Anki cards. */
  async savePassage(quote, node) {
    const conv = conversationId();
    if (!conv) {
      this.toast('Send a message first: new chats have no address to come back to.', 'warn', true);
      return;
    }
    const turns = listTurns();
    const turn = turns.findIndex((t) => t.el.contains(node));
    const snippet = quote.replace(/\s+/g, ' ').trim().slice(0, 600);
    if (this.bookmarks.some((b) => b.kind === 'passage' && b.conv === conv && b.snippet === snippet)) {
      this.toast('Already saved.', 'ok', true);
      return;
    }
    this.bookmarks.unshift({ id: newId(), kind: 'passage', conv, title: conversationTitle(), turn, role: turns[turn]?.role ?? 'assistant', snippet, note: '', at: Date.now() });
    this.bookmarks = this.bookmarks.slice(0, MAX_BOOKMARKS);
    await store.set(BOOKMARKS_KEY, this.bookmarks);
    this.toast('Passage saved. Add a note in Saved; export it from Export → Study notes.', 'ok', true);
    if (!this.panel.hidden && this.tab === 'bookmarks') this.render({ keepScroll: true });
  }

  renderBookmarks() {
    const conv = conversationId();
    if (!this.bookmarks.length)
      return h('div', { class: 'view' }, h('p', { class: 'empty' }, 'Nothing saved yet. Select text in an answer and press Save to keep a passage with your note, or press ☆ next to a message in the Outline tab.'));
    const groups = new Map();
    for (const b of this.bookmarks) {
      if (!groups.has(b.conv)) groups.set(b.conv, []);
      groups.get(b.conv).push(b);
    }
    const ordered = [...groups.entries()].sort(([a], [b]) => Number(b === conv) - Number(a === conv));
    return h(
      'div',
      { class: 'view' },
      h(
        'div',
        { class: 'scroll' },
        ordered.map(([c, list]) =>
          h(
            'section',
            { class: 'group' },
            h('h3', {}, c === conv ? 'This chat' : list[0].title),
            list.map((b) => {
              const note = h('input', {
                class: 'note',
                type: 'text',
                placeholder: 'Add a note…',
                'aria-label': 'Bookmark note',
                value: b.note ?? '',
                onChange: async () => {
                  b.note = note.value.slice(0, 300);
                  await store.set(BOOKMARKS_KEY, this.bookmarks);
                },
              });
              return h(
                'div',
                { class: 'bm' },
                h('button', { class: `jump${b.kind === 'passage' ? ' passage' : ''}`, type: 'button', title: c === conv ? 'Scroll to it' : 'Open that chat and scroll to it', onClick: () => this.goToBookmark(b) }, h('span', { class: 'who' }, b.kind === 'passage' ? 'Passage' : b.role === 'user' ? 'You' : 'Claude'), ' ', b.kind === 'passage' ? `“${b.snippet}”` : b.snippet),
                h('div', { class: 'bm-row' }, note, h('span', { class: 'when' }, new Date(b.at).toLocaleDateString([], { day: 'numeric', month: 'short' })), h('button', { class: 'icon', type: 'button', title: 'Delete bookmark', 'aria-label': 'Delete bookmark', onClick: () => this.deleteBookmark(b.id) }, '✕')),
              );
            }),
          ),
        ),
      ),
    );
  }

  async deleteBookmark(id) {
    this.bookmarks = this.bookmarks.filter((b) => b.id !== id);
    await store.set(BOOKMARKS_KEY, this.bookmarks);
    this.render({ keepScroll: true });
  }

  goToBookmark(b) {
    if (b.conv === conversationId()) {
      const el = findTurn(b);
      el ? reveal(el) : this.toast('That message is no longer on the page.', 'warn');
      return;
    }
    try {
      sessionStorage.setItem(JUMP_KEY, JSON.stringify({ conv: b.conv, kind: b.kind, turn: b.turn, snippet: b.snippet, at: Date.now() }));
    } catch {}
    location.assign(conversationPath(b.conv));
  }

  resumeJump() {
    let j = null;
    try {
      j = JSON.parse(sessionStorage.getItem(JUMP_KEY) ?? 'null');
    } catch {}
    if (!j || j.conv !== conversationId() || Date.now() - j.at > 60000) return;
    sessionStorage.removeItem(JUMP_KEY);
    let tries = 0;
    const tick = () => {
      const el = findTurn(j);
      if (el) return setTimeout(() => reveal(el), 300);
      if (++tries < 40) setTimeout(tick, 250);
    };
    tick();
  }

  // ---------- prompts ----------

  renderPrompts() {
    const list = h('div', { class: 'scroll' });
    const draw = () => {
      list.replaceChildren(
        ...this.prompts.map((p) =>
          h(
            'div',
            { class: 'prompt' },
            h('div', { class: 'prompt-hdr' }, h('strong', {}, p.title), h('span', { class: 'spacer' }), h('button', { class: 'btn small', type: 'button', onClick: () => this.usePrompt(p, { send: false }) }, 'Insert'), h('button', { class: 'icon', type: 'button', title: 'Edit', 'aria-label': `Edit ${p.title}`, onClick: () => this.editPrompt(p, list, draw) }, '✎')),
            h('p', { class: 'prompt-body' }, p.body.length > 160 ? `${p.body.slice(0, 160)}…` : p.body),
          ),
        ),
      );
    };
    draw();
    return h(
      'div',
      { class: 'view' },
      h(
        'div',
        { class: 'bar' },
        h('button', { class: 'btn small primary', type: 'button', onClick: () => this.editPrompt(null, list, draw) }, '+ New prompt'),
        h('button', { class: 'btn small', type: 'button', title: 'Search and insert from anywhere: Alt+Shift+P', onClick: () => this.openPalette() }, 'Palette ⌥⇧P'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn small ghost', type: 'button', onClick: () => this.resetPrompts() }, 'Restore defaults'),
      ),
      h('p', { class: 'meta' }, 'Placeholders: {{selection}} selected text · {{code}} open workspace file · {{input}} asked when you insert.'),
      list,
    );
  }

  editPrompt(p, list, draw) {
    const title = h('input', { class: 'field', type: 'text', placeholder: 'Title', 'aria-label': 'Prompt title', value: p?.title ?? '' });
    const body = h('textarea', { class: 'field', rows: '7', placeholder: 'Prompt text. Use {{selection}}, {{code}} or {{input}}.', 'aria-label': 'Prompt text' });
    body.value = p?.body ?? '';
    const err = h('p', { class: 'err', role: 'alert' });
    const save = async () => {
      if (!title.value.trim() || !body.value.trim()) {
        err.textContent = 'Give the prompt a title and some text.';
        return;
      }
      if (p) Object.assign(p, { title: title.value.trim(), body: body.value });
      else this.prompts.unshift({ id: newId(), title: title.value.trim(), body: body.value, uses: 0, last: 0 });
      await store.set(PROMPTS_KEY, this.prompts);
      draw();
      this.toast('Prompt saved.');
    };
    const del = async () => {
      this.prompts = this.prompts.filter((x) => x !== p);
      await store.set(PROMPTS_KEY, this.prompts);
      draw();
      this.toast('Prompt deleted.');
    };
    list.replaceChildren(
      h(
        'div',
        { class: 'editor' },
        title,
        body,
        err,
        h('div', { class: 'bar' }, h('button', { class: 'btn small primary', type: 'button', onClick: save }, 'Save'), h('button', { class: 'btn small', type: 'button', onClick: draw }, 'Cancel'), h('span', { class: 'spacer' }), p ? h('button', { class: 'btn small ghost danger', type: 'button', onClick: del }, 'Delete') : null),
      ),
    );
    title.focus();
  }

  async resetPrompts() {
    const custom = this.prompts.filter((p) => !DEFAULT_PROMPTS.some((d) => d.id === p.id));
    this.prompts = [...custom, ...DEFAULT_PROMPTS.map((p) => ({ ...p, uses: 0, last: 0 }))];
    await store.set(PROMPTS_KEY, this.prompts);
    this.render();
    this.toast(custom.length ? `Defaults restored; your ${custom.length} own prompt${custom.length === 1 ? '' : 's'} kept.` : 'Defaults restored.');
  }

  currentCode() {
    const p = this.api.workspace?.project;
    if (!p) return '';
    const f = p.files?.find((x) => x.name === p.active) ?? p.files?.[0];
    return f?.content ?? '';
  }

  /** @param {{ body: string, title?: string, uses?: number, last?: number }} p @param {{ send?: boolean, selection?: string, input?: string }} [opts] */
  async usePrompt(p, { send = false, selection, input } = {}) {
    if (needsInput(p.body) && input == null) {
      this.openPalette({ pick: p, send });
      return;
    }
    const text = fillPrompt(p.body, { selection: selection ?? String(window.getSelection() ?? ''), code: this.currentCode(), input: input ?? '' });
    try {
      await this.api.insert(text);
    } catch (e) {
      this.toast(e.message, 'error');
      return;
    }
    p.uses = (p.uses ?? 0) + 1;
    p.last = Date.now();
    store.set(PROMPTS_KEY, this.prompts);
    if (send) {
      const sent = await this.api.send();
      this.toast(sent ? 'Sent.' : 'Added to the message box. Press Send.', sent ? 'ok' : 'warn');
    } else this.toast('Added to the message box.');
  }

  openPalette({ pick = null, send = false } = {}) {
    if (!this.enabled || !isChatPage()) return;
    this.sync();
    const selection = String(window.getSelection() ?? '');
    let mode = pick ? 'input' : 'search';
    let chosen = pick;
    let index = 0;
    let paletteFound = [];
    const input = h('input', { class: 'pal-input', type: 'text', 'aria-label': 'Search prompts', autocomplete: 'off' });
    const hint = h('p', { class: 'pal-hint' });
    const list = h('ul', { class: 'pal-list', role: 'listbox' });
    const draw = () => {
      if (mode === 'input') {
        input.placeholder = `${chosen.title}: what should {{input}} be? (e.g. "Parking Lot", "graphs")`;
        hint.textContent = 'Enter: add to message · ⌘/Ctrl+Enter: add and send · Esc: back';
        list.replaceChildren(h('li', { class: 'pal-preview' }, fillPrompt(chosen.body, { selection, code: '…', input: input.value || '…' }).slice(0, 400)));
        return;
      }
      input.placeholder = 'Search prompts…';
      hint.textContent = '↑↓ choose · Enter: add to message · ⌘/Ctrl+Enter: add and send · Esc: close';
      const found = searchPrompts(this.prompts, input.value);
      index = Math.min(index, Math.max(found.length - 1, 0));
      list.replaceChildren(
        ...(found.length
          ? found.slice(0, 30).map((p, i) =>
              h(
                'li',
                { class: `pal-item${i === index ? ' sel' : ''}`, role: 'option', 'aria-selected': String(i === index), onMousedown: (e) => (e.preventDefault(), choose(p, e.metaKey || e.ctrlKey)) },
                h('strong', {}, p.title),
                h('span', {}, p.body.replace(/\s+/g, ' ').slice(0, 110)),
              ),
            )
          : [h('li', { class: 'pal-empty' }, 'No prompt matches. Add one in the Prompts tab.')]),
      );
      list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
      paletteFound = found;
    };
    const choose = async (p, sendNow) => {
      if (needsInput(p.body)) {
        chosen = p;
        mode = 'input';
        input.value = '';
        draw();
        return;
      }
      this.closePalette();
      await this.usePrompt(p, { send: sendNow, selection, input: '' });
    };
    input.addEventListener('input', () => {
      index = 0;
      draw();
    });
    input.addEventListener('keydown', async (e) => {
      const sendNow = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (mode === 'input' && !pick) {
          mode = 'search';
          input.value = '';
          draw();
        } else this.closePalette();
      } else if (mode === 'search' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const n = paletteFound.length;
        if (n) index = (index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        draw();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (mode === 'input') {
          if (!input.value.trim()) return;
          this.closePalette();
          await this.usePrompt(chosen, { send: sendNow || send, selection, input: input.value });
        } else if (paletteFound[index]) await choose(paletteFound[index], sendNow);
      }
    });
    this.palette.replaceChildren(h('div', { class: 'palette', role: 'dialog', 'aria-label': 'Insert a saved prompt' }, input, list, hint));
    this.palette.hidden = false;
    draw();
    requestAnimationFrame(() => input.focus());
  }

  closePalette() {
    this.palette.hidden = true;
    this.palette.replaceChildren();
  }

  // ---------- export ----------

  renderExport() {
    const turns = listTurns().filter((t) => !isHidden(t.el));
    const code = allCode(turns);
    const words = turns.reduce((n, t) => n + (t.text.match(/\S+/g)?.length ?? 0), 0);
    const md = () => conversationMarkdown({ title: conversationTitle(), url: location.href, turns });
    const codeText = () => code.map((c) => `// ---- ${c.role === 'user' ? 'You' : 'Claude'}, message ${c.turn}${c.lang ? ` (${c.lang})` : ''} ----\n${c.text}`).join('\n\n');
    const json = () =>
      JSON.stringify(
        { title: conversationTitle(), url: location.href, exportedAt: new Date().toISOString(), messages: turns.map((t) => ({ role: t.role, markdown: toMarkdown(t.el) })) },
        null,
        2,
      );
    const act = (label, help, fn) => h('div', { class: 'act' }, h('button', { class: 'btn small', type: 'button', disabled: !turns.length, onClick: fn }, label), h('span', {}, help));
    const study = (label, help, fn) => h('div', { class: 'act' }, h('button', { class: 'btn small', type: 'button', onClick: fn }, label), h('span', {}, help));
    const passages = this.bookmarks.filter((b) => b.kind === 'passage');
    return h(
      'div',
      { class: 'view' },
      h('p', { class: 'meta' }, turns.length ? `${turns.length} messages · ${code.length} code block${code.length === 1 ? '' : 's'} · about ${words.toLocaleString()} words` : 'Nothing to export on this page yet.'),
      isStreaming() ? h('p', { class: 'warn' }, 'Claude is still writing. Export after the answer finishes to include all of it.') : null,
      h(
        'div',
        { class: 'scroll acts' },
        act('Copy as Markdown', 'Whole chat, headings, lists, tables and code kept.', async () => this.toast((await copyText(md())) ? 'Chat copied as Markdown.' : 'Copy failed.')),
        act('Download .md', 'Save the chat as a Markdown file (Obsidian, Notion, GitHub).', () => {
          download(safeFileName(conversationTitle(), 'md'), md());
          this.toast('Downloading.');
        }),
        act('Copy all code', `${code.length} block${code.length === 1 ? '' : 's'}, each labelled with where it came from.`, async () => (code.length ? this.toast((await copyText(codeText())) ? 'All code copied.' : 'Copy failed.') : this.toast('No code blocks in this chat.', 'warn'))),
        act('Download .json', 'Structured export (role + Markdown per message) for scripts.', () => {
          download(safeFileName(conversationTitle(), 'json'), json(), 'application/json');
          this.toast('Downloading.');
        }),
        h('h3', { class: 'acts-h' }, 'Study (all chats)'),
        study('Study notes .md', `${passages.length} saved passage${passages.length === 1 ? '' : 's'} with your notes, plus your review-notebook mistakes, as one revision sheet.`, async () => {
          download('study-notes.md', studyNotesMarkdown({ passages, mistakes: await store.get('mistakes', []) }));
          this.toast('Downloading study notes.');
        }),
        study('Anki deck .csv', 'Flashcards from your mistakes and saved passages. In Anki: File → Import, pick the file; no settings to change.', async () => {
          download('claude-chat-plus-anki.csv', ankiCsv({ passages, mistakes: await store.get('mistakes', []) }), 'text/csv');
          this.toast('Downloading Anki cards.');
        }),
      ),
    );
  }
}

function findTurn(b) {
  const turns = listTurns();
  const key = (b.snippet ?? '').slice(0, 80);
  // A passage sits anywhere inside its message; a message bookmark is the start of one.
  const byText =
    key &&
    turns.find((t) => {
      const flat = t.text.replace(/\s+/g, ' ');
      return b.kind === 'passage' ? flat.includes(key) : flat.startsWith(key);
    });
  return byText?.el ?? turns[b.turn]?.el ?? null;
}

function snippet(text, q) {
  const flat = text.replace(/\s+/g, ' ');
  const i = flat.toLowerCase().indexOf(q);
  const start = Math.max(0, i - 50);
  return `${start ? '…' : ''}${flat.slice(start, i + q.length + 90)}${i + q.length + 90 < flat.length ? '…' : ''}`;
}

function highlight(text, q) {
  const out = [];
  const lower = text.toLowerCase();
  let from = 0;
  for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, from)) {
    out.push(text.slice(from, i), h('mark', {}, text.slice(i, i + q.length)));
    from = i + q.length;
  }
  out.push(text.slice(from));
  return out;
}

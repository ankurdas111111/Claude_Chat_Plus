// Chat tools for claude.ai: outline + search, prompt library + palette, bookmarks, export.
// Started by the core (src/core/content.js) with the shared message-box helpers.
import { conversationMarkdown, allCode, safeFileName, toMarkdown } from './markdown.js';
import { DEFAULT_PROMPTS, PROMPTS_KEY, normalizePrompts, fillPrompt, needsInput, searchPrompts, newId } from './prompts.js';
import { listTurns, collectExchangeEls, headings, reveal, conversationId, conversationTitle, isChatPage, isDarkPage, isStreaming, download, copyText } from './page.js';
import { applyDock, composerRect } from './dock.js';
import { conversationPath } from './route.js';
import { CSS } from './style.js';
import { h, store, insertFailed, extensionAlive, focusKey, restoreFocus, rovingTabs, onTablistKey } from './dom.js';
import { Doubts, DOUBT_CSS } from './doubts.js';
import { WIDTH_STEPS, widthPrefs, widthStepBy, stepFontSize } from './look.js';
import { renderConcepts, quizPrompt } from './concepts-view.js';
import { checkGrading, checkScorecard, readLearnState, recordSeen, recordDoubt, recordEvidence } from './learn.js';
import { renderPlan } from './plan-view.js';
import { newRun } from './drills-view.js';
import { PLAN_KEY, normalizePlan, startedTopics, dueTopics } from '../prep/plan.js';
import { finishedDrillBlocks, markDrillBlocks } from './claude-drills-chat.js';
import { parseDrills, addDrills } from '../prep/claude-drills.js';
import { DRILLS_KEY, MAX_CUSTOM, MINE, normalizeDrills, findDrill } from '../prep/drills.js';
import { explainPrompt } from '../prep/concepts.js';
import { restoreResults } from './results.js';
import { renderInterview } from './interview-view.js';
import { hideCollectTurns, isHidden } from './hide-collect.js';
import { DsaPractice } from './dsa-view.js';
import { SqlPractice } from './sql-view.js';
import { Whiteboard } from './board-view.js';
import { RERENDER_KEYS } from './java-view.js';
import { BACKUP_KEYS } from '../prep/backup.js';
import { studyNotesMarkdown, ankiCsv } from '../prep/study.js';
import { startHelperTab, isHelperTab } from './helper-tab.js';
import { NotesView, downloadAllNotes } from './notes-view.js';
import { MOD } from './ux.js';

const BOOKMARKS_KEY = 'ccpBookmarks';
const MAX_BOOKMARKS = BACKUP_KEYS[BOOKMARKS_KEY].cap; // the backup merge keeps the same number
const PREFS_KEY = 'chatPrefs';
const JUMP_KEY = 'ccpJump';
// Learning records the Concepts / Interview / Plan views draw from.
const LEARNING_KEYS = [...RERENDER_KEYS, 'ccpKit', 'ccpRound', 'ccpRounds', 'ccpPlan'];
/** The storage keys each tab shows: an open tab re-renders only when one of these changes. */
const TAB_KEYS = {
  plan: ['ccpPlan', 'ccpDrills'],
  concepts: LEARNING_KEYS,
  interview: LEARNING_KEYS,
  outline: [BOOKMARKS_KEY],
  prompts: [PROMPTS_KEY],
  bookmarks: [BOOKMARKS_KEY],
  notes: [], // the Notes view is told about storage changes itself: a redraw would drop the caret while typing
  export: [],
};
/** The panel's tabs in order: Alt+Shift+1..8 open them (matched on the physical key, e.code). */
const TABS = [
  ['plan', 'Plan'],
  ['concepts', 'Concepts'],
  ['interview', 'Interview'],
  ['outline', 'Outline'],
  ['prompts', 'Prompts'],
  ['bookmarks', 'Saved'],
  ['notes', 'Notes'],
  ['export', 'Export'],
];
/** Other names a tab goes by: typing "docx" finds Export. Shown as Title (alias). */
const TAB_ALIASES = { plan: 'study, drills, review', concepts: 'topics', interview: 'interview kit, mock', outline: 'search this chat', prompts: 'saved prompts', bookmarks: 'bookmarks, passages', notes: 'notebook, screenshots', export: 'docx, markdown, anki, json' };
const tabKeys = (id) => `Alt+Shift+${TABS.findIndex(([t]) => t === id) + 1}`;
/** <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> */
const kbd = (...keys) => keys.flatMap((x, i) => (i ? ['+', h('kbd', {}, x)] : [h('kbd', {}, x)]));

const SHORTCUTS = [
  ['Alt+Shift+P', 'find any action or saved prompt'],
  ['Alt+Shift+O', 'chat tools: plan, concepts, outline, notes, saved, export'],
  ['Alt+Shift+1…8', 'open a tools tab: Plan, Concepts, Interview, Outline, Prompts, Saved, Notes, Export'],
  ['Alt+Shift+L', 'study plan'],
  ['Alt+Shift+W', 'open or close the code workspace'],
  ['Alt+Shift+C', 'workspace DSA track: C++ practice with tests, submit to Claude'],
  ['Alt+Shift+D', 'switch between the lesson and its doubts chat'],
  ['Alt+Shift+A', 'reach the popup for selected text'],
  ['Alt+Shift+=', 'bigger text (- smaller)'],
  ['Alt+Shift+]', 'wider lines ([ narrower)'],
  ['⌘/Ctrl+Shift+K', 'in the workspace: ask about the selected code'],
];

/** A mutation that only adds or removes the extension's own page elements (code toolbars, quiz and run cards). */
const ownInsert = (r) => {
  const nodes = [...r.addedNodes, ...r.removedNodes];
  return nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && /** @type {Element} */ (n).tagName.startsWith('CX-'));
};

export function startTools(api) {
  if (document.getElementById('ccp-tools-host')) return null;
  const tools = new Tools(api);
  globalThis.__ccpTools = tools; // the workspace's Java tab sends "Explain" to the doubts chat through it
  // Side-chat handlers go in before anything is awaited: once this page answers side:ready, a question handed to
  // it finds a listener (one arriving in between was lost with "Receiving end does not exist").
  startHelperTab(api);
  listenSides(tools);
  tools.init().catch((e) => {
    console.error('[Claude Chat Plus] Chat tools failed to start:', e);
    tools.builtFailed(e);
  });
  return tools;
}

/** side:ready and the doubts messages; doubts ones wait until the tools are built. */
function listenSides(tools) {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'side:ready') {
      reply({ ok: true });
      return false;
    }
    if (!['doubt:created', 'doubt:hold', 'doubt:deliver'].includes(msg?.type)) return false;
    tools.built.then(() => tools.doubts.handle(msg)).then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
}

/** No saved tab choice: open on Plan when it has something due or in progress, else on Concepts. */
async function firstTab() {
  const plan = normalizePlan(await store.get(PLAN_KEY, null));
  return startedTopics(plan).length || dueTopics(plan).length ? 'plan' : 'concepts';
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
    this.notesView = new NotesView({ toast: (text, tone, float, action) => this.toast(text, tone, float, action) });
    this.floatTimer = 0;
    this.toastTimer = 0;
    this.enabled = true;
    this.prompts = DEFAULT_PROMPTS;
    this.bookmarks = [];
    this.query = '';
    /** Titles of the last palette actions used, newest first (kept in memory only: no storage key). */
    this.recentActions = [];
    /** @type {(v?: unknown) => void} */
    this.builtOk = () => {};
    /** @type {(e: unknown) => void} */
    this.builtFailed = () => {};
    this.built = new Promise((ok, fail) => {
      this.builtOk = ok;
      this.builtFailed = fail;
    });
    this.built.catch(() => {});
  }

  async init() {
    const [prefs, prompts, bookmarks, tab] = await Promise.all([
      store.get(PREFS_KEY, {}),
      store.get(PROMPTS_KEY, null),
      store.get(BOOKMARKS_KEY, []),
      store.get('ccpToolsTab', null),
    ]);
    this.enabled = prefs.enabled !== false && prefs.tools !== false;
    this.prompts = normalizePrompts(prompts);
    this.bookmarks = bookmarks;
    this.tab = tab || (await firstTab());
    this.build();
    this.builtOk();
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
      const notesRedraw = this.notesView.onStorage(changes);
      if (!this.panel.hidden && (notesRedraw && this.tab === 'notes' ? true : (TAB_KEYS[this.tab] ?? []).some((k) => changes[k]))) this.render({ keepScroll: true });
    });
    let timer = null;
    let first = 0;
    let lastHide = 0;
    this.observer = new MutationObserver((records) => {
      if (!extensionAlive()) return this.retire();
      if (records.every((r) => this.host.contains(r.target) || r.target === this.host || ownInsert(r))) return;
      // Hide Collect pairs before the browser paints them (observer callbacks run before paint); throttled for long chats.
      const now = Date.now();
      if (this.enabled && now - lastHide > 150 && records.some((r) => r.addedNodes.length) && isChatPage()) {
        lastHide = now;
        this.hideCollect();
      }
      // claude.ai keeps redrawing (its sidebar about every second) and a background window slows timers down: run
      // at least every 1.5 s, and never push back a run that is already due, or it can wait forever.
      first ||= now;
      if (timer && now - first >= 1500) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        first = 0;
        this.onPageChange();
      }, Math.max(0, Math.min(400, first + 1500 - now)));
    });
    // The end of an answer can be only data-is-streaming flipping to "false", with no node added.
    this.observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-is-streaming'] });
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('resize', () => !this.retired && applyDock(this.host), { passive: true });
    this.intervals = [
      setInterval(() => (extensionAlive() ? this.syncShift() : this.retire()), 1000),
      // A Collect in progress moves on (Claude finished, code loaded) without touching the page: refresh its marker.
      setInterval(() => this.collectBusy && this.enabled && isChatPage() && this.hideCollect(), 1000),
      // A C++ problem or review being written: check each second whether it has finished.
      setInterval(() => this.enabled && isChatPage() && (this.dsa.state.pending && this.dsa.scan().catch(() => {}), this.sql.state.pending && this.sql.scan().catch(() => {})), 1000),
      // The system-design round guide shows elapsed minutes: refresh it while it is on screen.
      setInterval(() => !this.panel.hidden && this.tab === 'interview' && this.interviewState.section === 'hld' && this.render({ keepScroll: true }), 30000),
    ];
    this.sync();
    this.resumeJump();
    this.welcome();
  }

  /**
   * First run only: three things worth knowing, in a small card that never blocks the page. Shortcuts are not
   * front-loaded (tutorials are quickly forgotten: NN/g); the palette teaches them when they are wanted.
   */
  async welcome() {
    try {
      if (!this.enabled || !isChatPage() || (await isHelperTab())) return;
      if ((await chrome.storage.local.get('ccpWelcomed')).ccpWelcomed) return;
      await chrome.storage.local.set({ ccpWelcomed: Date.now() });
    } catch {
      return;
    }
    this.showCard('Claude Chat Plus is on', [
      ['Select any text in an answer to ask about it in a side chat. Your lesson stays where it is.'],
      [kbd('Alt', 'Shift', 'P'), ' finds every action with its shortcut: study plan, workspace, text size, line width…'],
      ['Colours and fonts are under the toolbar button.'],
    ]);
  }

  /** All shortcuts on one card (from the palette: "Keyboard shortcuts"). */
  showShortcuts() {
    this.showCard(
      'Keyboard shortcuts',
      SHORTCUTS.map(([keys, what]) => [kbd(...keys.split('+')), ` ${what}`]),
      { dialog: true },
    );
  }

  /** dialog: a labelled dialog that takes focus, keeps Tab inside and gives focus back on Esc or Got it. */
  showCard(title, rows, { dialog = false } = {}) {
    this.host.shadowRoot.querySelector('.welcome')?.remove();
    const opener = /** @type {HTMLElement | null} */ (this.host.shadowRoot.activeElement ?? document.activeElement);
    const done = h('button', { type: 'button', class: 'btn small primary' }, 'Got it');
    const heading = h('h2', { id: 'ccp-card-title' }, title);
    const card = h(
      'section',
      dialog ? { class: 'welcome', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ccp-card-title' } : { class: 'welcome', role: 'region', 'aria-label': `Claude Chat Plus: ${title}` },
      heading,
      h('ul', {}, rows.map((r) => h('li', {}, r))),
      done,
    );
    const dismiss = () => {
      card.remove();
      if (dialog && opener?.isConnected) opener.focus({ preventScroll: true });
    };
    done.addEventListener('click', dismiss);
    if (dialog) {
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), dismiss());
        else if (e.key === 'Tab') (e.preventDefault(), done.focus()); // its one control
      });
    }
    this.host.shadowRoot.append(card);
    if (dialog) done.focus();
    return card;
  }

  /** What Alt+Shift+P can do besides prompts; each says its shortcut, so the palette teaches them. */
  paletteActions() {
    const plan = (section) => () => {
      if (section) Object.assign(this.planState, { section });
      store.set('ccpToolsTab', 'plan');
      this.open('plan');
    };
    return [
      ['Study plan: today', 'Alt+Shift+L', plan('today')],
      ['Open code workspace', 'Alt+Shift+W', () => this.openWorkspace()],
      ['Workspace: DSA (C++ practice)', 'Alt+Shift+C', () => this.dsa.open(), 'dsa, leetcode, cpp, problem, submit'],
      ['Workspace: SQL practice', '', () => this.sql.open(), 'sql, postgres, query, database'],
      ['Workspace: HLD whiteboard', '', () => this.openWorkspace('board'), 'hld, system design, whiteboard, diagram'],
      ['Chat tools panel', 'Alt+Shift+O', () => this.open()],
      this.doubts.role ? [this.doubts.role === 'doubts' ? 'Back to the lesson' : 'Switch to the doubts chat', 'Alt+Shift+D', () => this.doubts.switchWindow()] : null,
      ['Syntax drills', '', plan('drills')],
      ['Review: mistakes and topics due', '', plan('review')],
      ['Progress', '', plan('progress')],
      ...TABS.map(([id, label]) => [`Go to ${label}`, tabKeys(id), () => this.goTab(id), TAB_ALIASES[id]]),
      ['Bigger text', 'Alt+Shift+=', () => this.nudgeSize(1)],
      ['Smaller text', 'Alt+Shift+-', () => this.nudgeSize(-1)],
      ['Wider lines', 'Alt+Shift+]', () => this.nudgeWidth(1)],
      ['Narrower lines', 'Alt+Shift+[', () => this.nudgeWidth(-1)],
      ['Keyboard shortcuts', '', () => this.showShortcuts()],
    ]
      .filter(Boolean)
      .map(([title, keys, run, alias]) => ({ title: String(title), keys: String(keys), alias: alias ? String(alias) : '', run: /** @type {() => void} */ (run) }));
  }

  /** Alt+Shift+= / - / W: change the reading prefs from the page (the popup shows the same values). */
  nudgeLook(change) {
    // One change at a time: two quick presses (or key repeat) would both read the same value and one step was lost.
    this.lookChain = (this.lookChain ?? Promise.resolve()).then(async () => {
      try {
        const { chatPrefs = {} } = /** @type {any} */ (await chrome.storage.local.get('chatPrefs'));
        if (chatPrefs.enabled === false) return this.toast('Enhancements are off. Turn them on from the toolbar button first.', 'warn', true);
        const { prefs, say } = change(chatPrefs);
        await chrome.storage.local.set({ chatPrefs: { ...chatPrefs, ...prefs } });
        this.toast(say, 'ok', true);
      } catch {
        this.toast('Could not save the setting.', 'error', true);
      }
    });
    return this.lookChain;
  }

  nudgeSize(delta) {
    return this.nudgeLook((p) => {
      const fontSize = stepFontSize(p, delta);
      return { prefs: { fontSize }, say: `Text size ${fontSize}px` };
    });
  }

  nudgeWidth(dir) {
    return this.nudgeLook((p) => {
      const id = widthStepBy(p, dir);
      return { prefs: widthPrefs(id), say: `Line width: ${WIDTH_STEPS.find((s) => s.id === id).label}` };
    });
  }

  // ---------- shell ----------

  build() {
    this.host = h('div', { id: 'ccp-tools-host' });
    const root = this.host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + DOUBT_CSS);
    root.adoptedStyleSheets = [sheet];
    for (const t of ['keydown', 'keypress', 'keyup']) this.host.addEventListener(t, (e) => e.stopPropagation());

    this.fab = h('button', { class: 'fab', type: 'button', title: 'Chat tools: study plan, concepts, interview, outline, prompts, notes, saved, export (Alt+Shift+O; plan: Alt+Shift+L)', 'aria-label': 'Chat tools', 'aria-expanded': 'false', onClick: () => this.toggle() }, '☰');
    this.tabButtons = TABS.map(([id, label]) => h('button', { class: 'tab', type: 'button', role: 'tab', id: `ccp-tab-${id}`, title: `${label} (${tabKeys(id)})`, 'aria-keyshortcuts': tabKeys(id), 'aria-controls': 'ccp-panel', 'data-tab': id, onClick: () => this.openTab(id) }, label));
    this.body = h('div', { class: 'body', role: 'tabpanel', id: 'ccp-panel', tabindex: '-1' });
    // Toasts are shown visually and announced through two regions that stay in the page (a region that only
    // appears with its message is often not announced): polite for news, assertive for errors.
    this.toastEl = h('div', { class: 'toast', hidden: true, 'aria-hidden': 'true' });
    this.live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    this.liveAlert = h('div', { class: 'sr-only', role: 'alert' }); // role=alert is already assertive
    this.panel = h(
      'section',
      { class: 'panel', 'aria-label': 'Chat tools', hidden: true },
      h('header', { class: 'hdr' }, h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Chat tools', onKeydown: onTablistKey }, this.tabButtons), h('button', { class: 'x', type: 'button', 'aria-label': 'Close chat tools', title: 'Close (Esc)', onClick: () => this.close() }, '✕')),
      this.body,
      this.toastEl,
    );
    for (const el of [this.toastEl]) {
      el.addEventListener('mouseenter', () => clearTimeout(this.toastTimer));
      el.addEventListener('mouseleave', () => this.hideToastLater(el, 'toastTimer', 1500));
    }
    this.palette = h('div', { class: 'palette-wrap', hidden: true, onClick: (e) => e.target === this.palette && this.closePalette() });
    root.append(this.fab, this.panel, this.palette, this.live, this.liveAlert);
    this.doubts = new Doubts(root, this.api, (t, tone) => this.toast(t, tone, true), { save: (quote, node) => this.savePassage(quote, node) });
    const practice = {
      toast: (text, tone, float, action) => this.toast(text, tone, float, action),
      openReview: () => this.openWorkspace('review'),
      openTrack: (tab) => this.openWorkspace(tab),
      askDoubt: (d) => this.doubts.ask(d),
    };
    this.dsa = new DsaPractice(this.api, practice);
    this.sql = new SqlPractice(this.api, practice);
    this.board = new Whiteboard(this.api, practice);
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'doubt:switch-key') this.doubts.switchWindow();
    });
    this.panel.querySelector('.tabs')?.addEventListener('scroll', () => this.fadeTabs(), { passive: true });
    window.addEventListener('resize', () => this.placePanel(), { passive: true });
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

  /** The open tab stays inside the strip (it scrolls when the panel is narrow), clear of the fade at its edge. */
  revealTab() {
    this.tabButtons.find((b) => b.dataset.tab === this.tab)?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
    this.fadeTabs();
  }

  /** Fade the strip's right edge only while more tabs are hidden there. */
  fadeTabs() {
    const t = this.tabButtons[0]?.parentElement;
    if (t) t.classList.toggle('fade', t.scrollWidth > t.clientWidth + 1 && t.scrollLeft + t.clientWidth < t.scrollWidth - 1);
  }

  /** Keep the panel above the message box and inside the window: it scrolls inside instead of covering the box. */
  placePanel() {
    if (this.panel.hidden) return;
    const vh = window.innerHeight;
    const box = composerRect();
    const home = parseFloat(getComputedStyle(this.host).getPropertyValue('--fab-bottom')) || 62;
    const bottom = Math.max(home + 46, box && box.top < vh ? vh - box.top + 8 : 0);
    // Set on the host (outside the shadow root) so the panel itself carries no inline style.
    this.host.style.setProperty('--panel-bottom', `${Math.round(bottom)}px`);
    this.host.style.setProperty('--panel-cap', `${Math.max(240, Math.round(vh - bottom - 16))}px`);
  }

  /** Step aside while the code workspace is open (its panel owns the right edge). */
  syncShift() {
    const panel = this.api.workspace?.panel;
    this.host.toggleAttribute('data-shift', !!panel && !panel.hidden);
    applyDock(this.host);
    this.placePanel();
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
    if (this.enabled && isChatPage()) this.hideCollect();
    if (this.enabled && isChatPage()) this.dsa.scan().catch((e) => console.warn('[Claude Chat Plus] Reading C++ practice blocks failed:', e));
    if (this.enabled && isChatPage()) this.sql.scan().catch((e) => console.warn('[Claude Chat Plus] Reading SQL practice blocks failed:', e));
    if (this.enabled && isChatPage()) markDrillBlocks(isStreaming(), (text) => this.addDrillsFrom([text]));
    if (this.enabled && isChatPage()) this.learnFromPage().catch((e) => console.warn('[Claude Chat Plus] Reading the chat for learning records failed:', e));
    if (!this.panel.hidden && (this.tab === 'outline' || this.tab === 'export')) this.render({ keepScroll: true });
  }

  /** Hide ⇣ Collect pairs and show which stage the newest one is in. */
  hideCollect() {
    const pending = !!this.api.workspace?.project?.pendingSnapshot;
    this.collectBusy = hideCollectTurns(listTurns(), isStreaming(), pending, { tests: this.dsa?.state.pending?.kind === 'tests', task: this.sql?.state.pending?.kind === 'task' });
  }

  /** Once Claude has finished writing: read quiz grading, note lesson topics, count doubts typed in the doubts chat. */
  async learnFromPage() {
    // The code-helper chat answers questions about your code; it is not a lesson to learn from.
    if (isStreaming() || (await isHelperTab())) return;
    // ⇣ Collect pairs hold your own code, not the lesson: never count them as topics seen, quizzes or doubts.
    const collect = new Set(collectExchangeEls());
    const turns = listTurns().filter((t) => !collect.has(t.el));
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
      // What was learned first (right, saved for review); points after it (Deci et al. 1999: feedback helps, expected rewards do not).
      this.toast(`${g.right}/${g.total} right${missed ? ` · ${missed} saved for review` : ''} · +${g.xp} XP${g.celebrations?.length ? ` · ${g.celebrations.join(' · ')}` : ''}`, missed ? 'warn' : 'ok', true);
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
      KeyA: this.doubts.canFocusPop() ? () => this.doubts.focusPop() : null,
      Equal: () => this.nudgeSize(1),
      Minus: () => this.nudgeSize(-1),
      // Not W: Alt+Shift+W is the browser shortcut that opens and closes the workspace.
      BracketLeft: () => this.nudgeWidth(-1),
      BracketRight: () => this.nudgeWidth(1),
      KeyL: () => (!this.panel.hidden && this.tab === 'plan' ? this.close() : (store.set('ccpToolsTab', 'plan'), this.open('plan'))),
      KeyC: () => this.dsa.toggle(),
      ...Object.fromEntries(TABS.map(([id], i) => [`Digit${i + 1}`, () => this.goTab(id)])),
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
    // The getting-started or shortcuts card has done its job once the tools are opened (it sits above the
    // panel and the workspace, so it would cover them); the palette's "Keyboard shortcuts" brings it back.
    this.host.shadowRoot.querySelector('.welcome')?.remove();
    this.sync();
    this.panel.hidden = false;
    this.fab.setAttribute('aria-expanded', 'true');
    // Focus moves into the panel once its view is drawn (an async view is not there yet on the next frame).
    this.focusOnRender = true;
    this.render();
  }

  close() {
    this.panel.hidden = true;
    this.fab.setAttribute('aria-expanded', 'false');
    this.fab.focus();
  }

  /** Open the panel on a tab, or switch the open panel to it (Alt+Shift+1..8, palette "Go to"). */
  goTab(id) {
    store.set('ccpToolsTab', id);
    if (this.panel.hidden) this.open(id);
    else this.openTab(id);
  }

  openTab(id) {
    this.tab = id;
    store.set('ccpToolsTab', id);
    this.render();
  }

  /**
   * float: show over the page even when the panel is closed (doubts, quiz grading). Every message is also
   * announced (errors assertively). It stays long enough to read (about 60 ms a character, at least 5 s) and
   * while the pointer is over it.
   */
  toast(text, tone = 'ok', float = false, action = null) {
    this.announce(action ? `${text} ${action.label} is available.` : text, tone === 'error');
    let el = this.toastEl;
    let timer = 'toastTimer';
    if (float && this.panel.hidden) {
      if (!this.floatToast) {
        this.floatToast = h('div', { class: 'toast float', 'aria-hidden': 'true' });
        this.floatToast.addEventListener('mouseenter', () => clearTimeout(this.floatTimer));
        this.floatToast.addEventListener('mouseleave', () => this.hideToastLater(this.floatToast, 'floatTimer', 1500));
      }
      if (!this.floatToast.isConnected) this.host.shadowRoot.append(this.floatToast);
      el = this.floatToast;
      timer = 'floatTimer';
    }
    el.replaceChildren(text);
    // A toast with a button must be reachable (not aria-hidden); a plain one is read through the live region.
    if (action) {
      el.append(' ', h('button', { type: 'button', class: 'btn small', onClick: () => ((el.hidden = true), action.run()) }, action.label));
      el.removeAttribute('aria-hidden');
    } else el.setAttribute('aria-hidden', 'true');
    el.className = `toast${el === this.floatToast ? ' float' : ''} ${tone}`;
    el.hidden = false;
    this.hideToastLater(el, timer, Math.max(action ? 8000 : 5000, 60 * text.length));
  }

  /** Save and say so when browser storage refused (never claim "Saved" for something that was not). */
  async saveOrWarn(key, value) {
    const ok = await store.set(key, value);
    if (!ok) this.toast("Couldn't save: browser storage is unavailable or full. Your change is only on this page until you reload.", 'error', true);
    return ok;
  }

  hideToastLater(el, timer, ms) {
    clearTimeout(this[timer]);
    this[timer] = setTimeout(() => (el.hidden = true), ms);
  }

  /** Read a message to screen readers (re-announced even when the same text repeats). */
  announce(text, urgent = false) {
    const region = urgent ? this.liveAlert : this.live;
    region.textContent = '';
    requestAnimationFrame(() => (region.textContent = text));
  }

  render({ keepScroll = false } = {}) {
    for (const b of this.tabButtons) {
      const on = b.dataset.tab === this.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    }
    rovingTabs(this.tabButtons[0].parentElement);
    this.revealTab();
    this.placePanel();
    this.body.setAttribute('aria-labelledby', `ccp-tab-${this.tab}`);
    const scroll = keepScroll ? this.body.querySelector('.scroll')?.scrollTop : 0;
    // The control that had focus is found again in the rebuilt view (chips, grade buttons, stars, selects…),
    // so a keyboard or screen-reader user is not thrown back to the top of the page after every press.
    const focused = focusKey(this.host.shadowRoot.activeElement, this.body);
    const settle = () => {
      const sc = this.body.querySelector('.scroll');
      if (sc && scroll) sc.scrollTop = scroll;
      // A view may name where focus belongs when the pressed control is gone (the answer box of the next drill).
      if (!restoreFocus(focused, this.body)) /** @type {HTMLElement | null} */ (this.body.querySelector('[data-autofocus]') ?? (this.focusOnRender ? this.body.querySelector('input, button, select, [tabindex="0"]') : null))?.focus();
      this.focusOnRender = false;
      // Typing code needs room: the panel widens while a drill is on screen.
      this.panel.classList.toggle('wide', this.tab === 'notes' || (this.tab === 'plan' && this.planState.section === 'drills' && !!this.planState.drill));
      this.revealTab(); // the panel's width just changed: the strip may now overflow
    };
    const asyncView = {
      plan: () =>
        renderPlan(
          {
            insert: (text) => this.api.insert(text),
            evidence: (kind, concepts, detail) => recordEvidence(kind, concepts, { detail }),
            copy: (text) => copyText(text),
            toast: (text, tone, float, action) => this.toast(text, tone, float, action),
            run: (request) => this.api.runner(request),
            ask: (text) => this.sendPrompt(text),
            chatDrills: () => finishedDrillBlocks(isStreaming()).length,
            addChatDrills: () => this.addDrillsFrom(finishedDrillBlocks(isStreaming()).map((b) => b.text)),
          },
          this.planState,
          () => this.render({ keepScroll: true }),
        ),
      interview: () =>
        renderInterview(
          {
            start: (text) => this.sendPrompt(text),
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
      notes: () => this.notesView.render(),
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
      // A different tab says it is loading instead of leaving the previous tab's content under the new tab.
      if (this.drawnTab !== tab) {
        this.body.replaceChildren(h('div', { class: 'view' }, h('p', { class: 'empty', role: 'status' }, 'Loading…')));
        this.body.setAttribute('aria-busy', 'true');
      }
      asyncView().then(
        (v) => {
          if (this.tab !== tab) return;
          this.body.replaceChildren(v);
          this.body.removeAttribute('aria-busy');
          this.drawnTab = tab;
          settle();
        },
        (e) => {
          if (this.tab !== tab) return;
          console.warn('[Claude Chat Plus] Could not draw the tab:', e);
          this.body.replaceChildren(
            h('div', { class: 'view' }, h('p', { class: 'warn', role: 'alert' }, `This tab could not be shown: ${e?.message ?? e}`), h('div', { class: 'bar' }, h('button', { type: 'button', class: 'btn small', onClick: () => this.render() }, 'Try again'))),
          );
          this.body.removeAttribute('aria-busy');
          this.drawnTab = null;
        },
      );
      return;
    }
    const view = { outline: () => this.renderOutline(), prompts: () => this.renderPrompts(), bookmarks: () => this.renderBookmarks(), export: () => this.renderExport() }[this.tab]?.() ?? this.renderOutline();
    this.body.replaceChildren(view);
    this.body.removeAttribute('aria-busy');
    this.drawnTab = this.tab;
    settle();
  }

  /**
   * Add the drills Claude wrote (the text of one or more ```drills blocks) to the "From Claude" deck and show it.
   * Returns one line saying what happened. Nothing is trusted yet: each drill is proven with the JDK on first use.
   */
  addDrillsFrom(texts) {
    // One at a time: two quick adds (two blocks, or a marker and the panel button) must not overwrite each other.
    const run = (this.addingDrills ?? Promise.resolve()).then(async () => {
      const ids = [];
      const msg = await this.addDrillsNow(texts, ids);
      this.toast(msg, 'ok', true, ids.length && !this.planState.drill ? { label: 'Start these now', run: () => this.startDrillsNow(ids) } : null);
      return msg;
    });
    this.addingDrills = run.catch(() => {});
    return run;
  }

  /** @param {string[]} texts @param {string[]} ids receives the ids of the drills added */
  async addDrillsNow(texts, ids) {
    const parsed = texts.map((t) => parseDrills(t));
    const drills = parsed.flatMap((p) => p.drills);
    const rejected = parsed.flatMap((p) => p.rejected);
    const skipped = rejected.length ? ` ${rejected.length} left out (${rejected.slice(0, 2).map((r) => `${r.title}: ${r.why}`).join('; ')}${rejected.length > 2 ? '; …' : ''}).` : '';
    if (!drills.length) return `No usable drills in Claude's reply.${skipped}`;
    let cur;
    try {
      cur = normalizeDrills(await store.read(DRILLS_KEY, null));
    } catch {
      return 'Could not read your drills: browser storage is unavailable. Nothing was added.';
    }
    const r = addDrills(cur, drills, MAX_CUSTOM);
    if (r.added && !(await store.set(DRILLS_KEY, r.data))) return 'Could not save the drills: browser storage is unavailable or full.';
    if (r.added) {
      ids.push(...Object.keys(r.data.custom).filter((id) => !cur.custom?.[id]));
      // Show the new drills, but never end a session you are in the middle of.
      if (!this.planState.drill) Object.assign(this.planState, { section: 'drills', drillDeck: MINE, drillTopic: '' });
      this.showPlan();
    }
    return `${r.added ? `Added ${r.added} drill${r.added === 1 ? '' : 's'} to Plan → Drills → From Claude.` : 'You already have these drills.'}${r.known && r.added ? ` ${r.known} you already had.` : ''}${r.full ? ` Your deck is full (${MAX_CUSTOM}): remove some to add more.` : ''}${skipped}`;
  }

  quizOn(ids) {
    return this.sendPrompt(quizPrompt(ids));
  }

  /** Put a prepared prompt in Claude's box. Nothing is sent: the learner presses Send. */
  async sendPrompt(text) {
    try {
      await this.api.insert(text);
      this.toast('Added to the message box. Press Send.', 'ok', true);
    } catch {
      insertFailed({ toast: (t, tone, float, action) => this.toast(t, tone, true, action), copy: (t) => copyText(t) }, text);
    }
  }

  /** Start the drills just added from Claude, unless a session is in progress (never ended for this). */
  async startDrillsNow(ids) {
    if (this.planState.drill) return;
    const data = normalizeDrills(await store.get(DRILLS_KEY, null));
    const items = ids.map((id) => findDrill(data, id)).filter(Boolean).map((drill) => ({ drill, why: 'new' }));
    if (!items.length || this.planState.drill) return;
    Object.assign(this.planState, { section: 'drills', drill: newRun(items) });
    this.showPlan();
  }

  /** Show the Plan tab: open the panel on it, or redraw it when the panel is already open. */
  showPlan() {
    this.tab = 'plan';
    store.set('ccpToolsTab', 'plan');
    this.panel.hidden ? this.open('plan') : this.render();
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
            h('button', { class: 'jump', type: 'button', title: 'Scroll to this message', 'aria-label': `${t.role === 'user' ? 'You' : 'Claude'}: ${label || '(empty)'}`, onClick: () => reveal(t.el) }, q ? highlight(label, q) : label || '(empty)'),
            h('button', { class: `icon${star ? ' on' : ''}`, type: 'button', 'aria-pressed': String(star), title: star ? 'Remove from Saved' : 'Save this message', 'aria-label': star ? 'Remove from Saved' : 'Save this message', onClick: () => this.toggleBookmark(i, t) }, star ? '★' : '☆'),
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
    if (await this.saveOrWarn(BOOKMARKS_KEY, this.bookmarks)) this.toast(i >= 0 ? 'Removed from Saved.' : 'Saved. Find it in the Saved tab from any chat.', 'ok');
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
    if (await this.saveOrWarn(BOOKMARKS_KEY, this.bookmarks)) this.toast('Passage saved. Add a note in Saved; export it from Export → Study notes.', 'ok', true);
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
                'aria-label': 'Note for this saved item',
                value: b.note ?? '',
                onChange: async () => {
                  b.note = note.value.slice(0, 300);
                  await this.saveOrWarn(BOOKMARKS_KEY, this.bookmarks);
                },
              });
              return h(
                'div',
                { class: 'bm' },
                h('button', { class: `jump${b.kind === 'passage' ? ' passage' : ''}`, type: 'button', title: c === conv ? 'Scroll to it' : 'Open that chat and scroll to it', onClick: () => this.goToBookmark(b) }, h('span', { class: 'who' }, b.kind === 'passage' ? 'Passage' : b.role === 'user' ? 'You' : 'Claude'), ' ', b.kind === 'passage' ? `“${b.snippet}”` : b.snippet),
                h('div', { class: 'bm-row' }, note, h('span', { class: 'when' }, new Date(b.at).toLocaleDateString([], { day: 'numeric', month: 'short' })), h('button', { class: 'icon', type: 'button', title: 'Remove from Saved', 'aria-label': 'Remove from Saved', onClick: () => this.deleteBookmark(b.id) }, '✕')),
              );
            }),
          ),
        ),
      ),
    );
  }

  /** Remove a saved item, with Undo (its note would otherwise be lost to one misclick). */
  async deleteBookmark(id) {
    const at = this.bookmarks.findIndex((b) => b.id === id);
    if (at < 0) return;
    const [item] = this.bookmarks.splice(at, 1);
    if (!(await this.saveOrWarn(BOOKMARKS_KEY, this.bookmarks))) return;
    this.render({ keepScroll: true });
    this.toast('Removed from Saved.', 'ok', false, {
      label: 'Undo',
      run: async () => {
        if (this.bookmarks.some((b) => b.id === item.id)) return;
        this.bookmarks.splice(Math.min(at, this.bookmarks.length), 0, item);
        if (await this.saveOrWarn(BOOKMARKS_KEY, this.bookmarks)) this.toast('Restored.', 'ok');
        this.render({ keepScroll: true });
      },
    });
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
      const ok = await this.saveOrWarn(PROMPTS_KEY, this.prompts);
      draw();
      if (ok) this.toast('Prompt saved.');
    };
    const del = async () => {
      const at = this.prompts.indexOf(p);
      this.prompts = this.prompts.filter((x) => x !== p);
      if (!(await this.saveOrWarn(PROMPTS_KEY, this.prompts))) return;
      draw();
      this.toast('Prompt deleted.', 'ok', false, {
        label: 'Undo',
        run: async () => {
          if (this.prompts.includes(p)) return;
          this.prompts.splice(Math.max(0, Math.min(at, this.prompts.length)), 0, p);
          if (await this.saveOrWarn(PROMPTS_KEY, this.prompts)) this.toast('Prompt restored.');
          this.render({ keepScroll: true });
        },
      });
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
    if (!(await this.saveOrWarn(PROMPTS_KEY, this.prompts))) return;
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
    // Focus goes back where it was (usually Claude's message box) when the palette closes.
    this.paletteOpener ??= /** @type {HTMLElement | null} */ (this.host.shadowRoot.activeElement ?? document.activeElement);
    let mode = pick ? 'input' : 'search';
    let chosen = pick;
    let index = 0;
    let paletteFound = [];
    const actions = pick ? [] : this.paletteActions();
    // An action matches when every word typed starts a word of its name or alias ("wid" → Wider lines,
    // "docx" → Go to Export), so a prompt search like "hint" or "mock lld" is not crowded out by actions.
    const matching = (q) => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      return actions.filter((a) => {
        const own = `${a.title} ${a.alias}`.toLowerCase().split(/[^a-z0-9]+/);
        return words.every((w) => own.some((o) => o.startsWith(w)));
      });
    };
    const cap = (text) => h('kbd', { class: 'keycap' }, text);
    const input = h('input', { class: 'pal-input', type: 'text', 'aria-label': 'Search actions and prompts', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-autocomplete': 'list', 'aria-controls': 'ccp-pal-list' });
    const foot = h('footer', { class: 'pal-foot', id: 'ccp-pal-hint' });
    const list = h('ul', { class: 'pal-list', role: 'listbox', id: 'ccp-pal-list', 'aria-label': 'Actions and saved prompts' });
    input.setAttribute('aria-describedby', 'ccp-pal-hint');
    const hint = (keys, what) => h('span', { class: 'pal-hint' }, keys.map(cap), ` ${what}`);
    const draw = () => {
      if (mode === 'input') {
        input.removeAttribute('aria-activedescendant');
        input.setAttribute('aria-label', `${chosen.title}: fill in the blank`);
        input.placeholder = `${chosen.title}: what should {{input}} be? (e.g. "Parking Lot", "graphs")`;
        foot.replaceChildren(hint(['Enter'], 'add to message'), hint([`${MOD}+Enter`], 'add and send'), hint(['Esc'], 'back'));
        list.replaceChildren(h('li', { class: 'pal-preview' }, fillPrompt(chosen.body, { selection, code: '…', input: input.value || '…' }).slice(0, 400)));
        return;
      }
      input.setAttribute('aria-label', 'Search actions and prompts');
      input.placeholder = 'Search actions and prompts…';
      const q = input.value.trim();
      // With nothing typed: the last actions used, then all of them, then saved prompts. Typing lists the matches.
      const hits = matching(input.value);
      const recent = q ? [] : this.recentActions.map((t) => hits.find((a) => a.title === t)).filter(Boolean);
      const rest = hits.filter((a) => !recent.includes(a));
      // The cap is for saved prompts: the fixed actions must not push them off the list.
      const saved = searchPrompts(this.prompts, input.value).slice(0, 40);
      const found = [...recent, ...rest, ...saved];
      const heads = new Map();
      if (!q) {
        if (recent.length) heads.set(0, 'Recent');
        if (rest.length) heads.set(recent.length, 'All actions');
        if (saved.length) heads.set(recent.length + rest.length, 'Saved prompts');
      }
      index = Math.min(index, Math.max(found.length - 1, 0));
      const rows = [];
      found.forEach((p, i) => {
        if (heads.has(i)) rows.push(h('li', { class: 'pal-group', role: 'presentation' }, heads.get(i)));
        rows.push(
          h(
            'li',
            { class: `pal-item${p.run ? ' pal-act' : ''}${i === index ? ' sel' : ''}`, role: 'option', id: `ccp-pal-opt-${i}`, 'aria-selected': String(i === index), onMousedown: (e) => (e.preventDefault(), choose(p, e.metaKey || e.ctrlKey)) },
            h('strong', {}, p.alias ? `${p.title} (${p.alias})` : p.title),
            p.run ? h('span', {}, p.keys ? ['Action · ', kbd(...p.keys.split('+'))] : 'Action') : h('span', {}, p.body.replace(/\s+/g, ' ').slice(0, 110)),
          ),
        );
      });
      list.replaceChildren(...(found.length ? rows : [h('li', { class: 'pal-empty' }, q ? `No action or prompt matches “${q}”. Add prompts in the Prompts tab.` : 'No action or prompt matches. Add prompts in the Prompts tab.')]));
      list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
      if (found.length) input.setAttribute('aria-activedescendant', `ccp-pal-opt-${index}`);
      else input.removeAttribute('aria-activedescendant');
      paletteFound = found;
      // The key hints, and the shortcut of the highlighted row (what the palette teaches).
      const on = found[index];
      foot.replaceChildren(hint(['↑', '↓'], 'move'), hint(['Enter'], on && !on.run ? 'add prompt' : 'run'), hint(['Esc'], 'close'), h('span', { class: 'pal-hint pal-short' }, on?.run && on.keys ? ['Shortcut ', ...on.keys.split('+').map(cap)] : null));
    };
    const choose = async (p, sendNow) => {
      if (p.run) {
        this.recentActions = [p.title, ...this.recentActions.filter((t) => t !== p.title)].slice(0, 3);
        this.closePalette();
        p.run();
        return;
      }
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
      // A modal with one focusable control: Tab stays in it instead of reaching the page behind the backdrop.
      if (e.key === 'Tab') return void e.preventDefault();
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
    this.palette.replaceChildren(h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Actions and saved prompts' }, h('div', { class: 'pal-row' }, input, h('kbd', { class: 'keycap', 'aria-hidden': 'true' }, 'Esc')), list, foot));
    this.palette.hidden = false;
    draw();
    input.focus();
  }

  closePalette() {
    this.palette.hidden = true;
    this.palette.replaceChildren();
    const back = this.paletteOpener;
    this.paletteOpener = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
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
        study('All notes .docx', 'Every note from the Notes tab, oldest first, as one Word document with its pictures.', () => downloadAllNotes((text, tone) => this.toast(text, tone), () => this.notesView.flush())),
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

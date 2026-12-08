// Doubts chat: select text in a lesson, ask about it in ONE doubts chat per lesson (its own claude.ai
// window, full size like the lesson's), switch between the two with one click. The background script keeps the
// lesson <-> doubts-chat link; this file is the page side.
import { h } from './dom.js';
import { recordDoubt } from './learn.js';
import { conversationKey, routeOf } from './route.js';
import { holdReadingPosition, composerBox } from './page.js';
import { acceptsDelivery } from '../prep/helper-rules.js';
import { LENSES } from '../prep/study.js';
import { plainError } from '../prep/side-transport.js';
import { claimQuestion, releaseQuestion, onceFor, markSent, repeatResult } from './side-seen.js';
import { askBackground, pause } from './side-ask.js';

export const DOUBT_CSS = `
.sel-pop { position: fixed; z-index: 2147483002; display: flex; flex-direction: column; gap: 6px; padding: 6px; border-radius: 10px; background: var(--bg); color: var(--text); border: 1px solid var(--border); box-shadow: var(--shadow); font: 13px/1.4 var(--sans); max-width: min(420px, calc(100vw - 16px)); }
.sel-pop .row { display: flex; gap: 6px; align-items: center; }
.sel-pop .acts { flex-wrap: wrap; }
.sel-quote { margin: 0; padding: 1px 8px; border-left: 3px solid var(--accent); color: var(--muted, inherit); font-size: 12px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.welcome { position: fixed; right: 16px; top: 56px; z-index: 2147483001; width: min(320px, calc(100vw - 32px)); padding: 12px 14px; border-radius: 12px; background: var(--bg); color: var(--text); border: 1px solid var(--border); box-shadow: var(--shadow); font: 13px/1.45 var(--sans); }
.welcome h2 { margin: 0 0 6px; font-size: 13.5px; }
.welcome ul { margin: 0 0 10px; padding-left: 18px; }
.welcome li { margin: 3px 0; }
.welcome kbd { padding: 0 4px; border: 1px solid var(--border); border-radius: 4px; font: 11px ui-monospace, Menlo, Consolas, monospace; }
.sel-pop .lenses { flex-wrap: wrap; gap: 4px; padding-top: 6px; border-top: 1px solid var(--border); }
.sel-pop .lenses .lbl { font-size: 11.5px; color: var(--muted, inherit); opacity: .8; margin-right: 2px; }
.sel-pop input { flex: 1; min-width: 220px; padding: 6px 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-2); }
.switch { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 2147483000; display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg); color: var(--text); font: 600 12.5px/1.2 var(--sans); cursor: pointer; box-shadow: var(--shadow); max-width: 70vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.switch:hover { border-color: var(--accent); color: var(--accent); }
.switch .n { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--accent-2); color: #fff; font-size: 11px; line-height: 18px; text-align: center; }
`;

const OWN = '#claude-java-ide-host, #ccp-tools-host, cx-quiz, cx-run, cx-code-toolbar';
const conversation = () => conversationKey(location.pathname);
const title = () => document.title.replace(/\s*[-–|]\s*Claude\s*$/i, '').trim() || 'my lesson';

export class Doubts {
  /**
   * @param {ShadowRoot} root
   * @param {any} api
   * @param {(text: string, tone?: string) => void} toast
   * @param {{ save?: (quote: string, node: Element) => unknown }} [opts]
   */
  constructor(root, api, toast, { save } = {}) {
    this.root = root;
    this.api = api;
    this.toast = toast;
    this.save = save;
    this.role = null;
    this.pop = null;
    this.pill = h('button', { type: 'button', class: 'switch', hidden: true, onClick: () => this.switchWindow() });
    root.append(this.pill);
    document.addEventListener(
      'mouseup',
      (e) => {
        // The event path must be read now: after dispatch, composedPath() is empty.
        if (this.pop && e.composedPath().includes(this.pop)) return;
        setTimeout(() => this.onSelect(), 0);
      },
      true,
    );
    // Text selected from the keyboard (Shift+arrows, Ctrl/⌘+A) offers the same popup as a mouse selection;
    // Alt+Shift+A then moves focus into it (see focusPop), so selecting with Shift+arrows is never interrupted.
    document.addEventListener(
      'keyup',
      (e) => {
        // Keys typed inside the popup (Shift for a capital letter, Shift+arrows in the box) are not a new selection.
        if (this.inPop(e)) return;
        if (e.key === 'Shift' || (e.shiftKey && e.key.startsWith('Arrow')) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a')) setTimeout(() => this.onSelect(), 0);
      },
      true,
    );
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.hidePop());
    // The page scrolls while Claude writes, and the box scrolls its own text: neither may close a popup in use.
    // A popup not in use follows its selection, and goes only once the selection has left the screen.
    window.addEventListener('scroll', (e) => !this.inPop(e) && this.followSelection(), true);
  }

  /**
   * Messages from the background (registered early by src/tools/index.js, before this object exists).
   * @param {{ type: string, text?: string, id?: string, doubtConv?: string | null, lesson?: string }} msg
   */
  async handle(msg) {
    if (msg.type === 'doubt:created') return { conv: this.created ?? null };
    // This window is about to be made full size: keep the message being read in place.
    if (msg.type === 'doubt:hold') {
      holdReadingPosition();
      return { ok: true };
    }
    if (msg.type === 'doubt:deliver') return onceFor(msg.id, () => this.deliver(msg.text ?? '', msg));
    return undefined;
  }

  followSelection() {
    if (!this.pop || this.follow) return;
    this.follow = requestAnimationFrame(() => {
      this.follow = 0;
      const r = this.popRange?.getBoundingClientRect();
      // Off screen, or gone (Claude re-drew the message): nothing left to point at.
      if (!r || (!r.width && !r.height) || r.bottom < 0 || r.top > innerHeight) return this.hidePop();
      this.popRect = r;
      this.placePop(r);
    });
  }

  // ---------- which window am I? ----------

  async refreshRole() {
    let r = null;
    try {
      r = await chrome.runtime.sendMessage({ type: 'doubt:whoami', conv: conversation() });
    } catch {}
    this.role = r?.role ?? null;
    this.primary = r?.primary ?? null;
    if (this.role === 'doubts') {
      this.pill.replaceChildren('← Back to lesson', this.primary?.title ? `: ${this.primary.title}` : '');
      this.pill.title = 'Switch to the lesson window (Alt+Shift+D)';
    } else if (this.role === 'primary') {
      this.pill.replaceChildren('Doubts chat', h('span', { class: 'n' }, String(r.count ?? 0)), '→');
      this.pill.title = 'Switch to this lesson\'s doubts chat (Alt+Shift+D)';
    }
    this.pill.hidden = !this.role;
    // A brand-new doubts chat gets its address once Claude answers: tell the background.
    if (this.role === 'doubts' && conversation() && r?.needsConv) chrome.runtime.sendMessage({ type: 'doubt:conv', conv: conversation() }).catch(() => {});
  }

  switchWindow() {
    if (!this.role) return;
    chrome.runtime.sendMessage({ type: 'doubt:switch', to: this.role === 'doubts' ? 'primary' : 'doubts', conv: conversation() }).catch(() => {});
  }

  // ---------- selection -> ask ----------

  /** Is the popup in use: keyboard focus inside it, or this event coming from it? */
  inPop(e) {
    if (!this.pop) return false;
    return this.pop.contains(this.root.activeElement) || !!e?.composedPath?.().includes(this.pop);
  }

  onSelect() {
    if (this.inPop()) return;
    const sel = window.getSelection();
    const text = String(sel ?? '').trim();
    if (!sel || sel.isCollapsed || text.length < 2) return this.hidePop();
    const node = /** @type {Element | null | undefined} */ (sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement);
    if (!node || node.closest(OWN) || node.closest('[contenteditable="true"], textarea, input')) return this.hidePop();
    if (!node.closest('main, [data-testid="user-message"], .font-claude-response, [data-is-streaming]')) return this.hidePop();
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    this.showPop(text, rect, node);
    this.popRange = range.cloneRange();
  }

  showPop(text, rect, node) {
    // The same selection again (a Shift key released, a second mouseup): keep the popup as the user left it.
    if (this.pop && this.popText === text) return;
    this.hidePop();
    this.popText = text;
    const quote = text.slice(0, 1500);
    // The box is there from the start (no extra click), but focus stays on the page so ⌘/Ctrl+C still copies
    // the selection. Click the box, or press Alt+Shift+A, to type.
    const input = h('input', { type: 'text', placeholder: 'Ask about this… (Enter; empty = explain it)', 'aria-label': 'Your doubt about the selected text' });
    const askWith = (question) => (this.donePop(), this.ask({ quote, question }));
    const ask = () => askWith(input.value.trim());
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        ask();
      } else if (e.key === 'Escape') this.hidePop();
    });
    const lenses = h(
      'div',
      { class: 'row lenses', role: 'group', 'aria-label': 'Look at it another way (asks in the doubts chat)', hidden: true },
      h('span', { class: 'lbl' }, 'Ask for:'),
      LENSES.map((l) => h('button', { class: 'btn small ghost', type: 'button', title: l.question, onClick: () => askWith(l.question) }, l.label)),
    );
    const more = h(
      'button',
      {
        class: 'btn small ghost',
        type: 'button',
        'aria-expanded': 'false',
        title: 'Simpler, a Java example, the LLD angle, an interview question, a common mistake',
        onClick: () => {
          lenses.hidden = !lenses.hidden;
          more.setAttribute('aria-expanded', String(!lenses.hidden));
          this.placePop(this.popRect ?? rect);
        },
      },
      'More ways to ask',
    );
    // Once the box has focus the page no longer shows the selection: the quote keeps what is being asked about in view.
    const shown = quote.replace(/\s+/g, ' ').trim();
    this.pop = h(
      'div',
      { class: 'sel-pop', role: 'dialog', 'aria-label': 'Ask about the selection (Alt+Shift+A reaches it from the keyboard)' },
      h('blockquote', { class: 'sel-quote', title: shown.slice(0, 400) }, shown.length > 220 ? `${shown.slice(0, 220)}…` : shown),
      h('div', { class: 'row' }, input, h('button', { class: 'btn small primary', type: 'button', title: 'Ask in this lesson\'s doubts chat (its own window), not here', 'aria-label': 'Ask in doubts chat', onClick: ask }, 'Ask')),
      h(
        'div',
        { class: 'row acts' },
        h('button', { class: 'btn small', type: 'button', title: 'Explain it in the doubts chat right away', onClick: () => askWith('') }, 'Explain'),
        h('button', { class: 'btn small ghost', type: 'button', title: 'Quote it into this chat\'s message box', onClick: () => (this.donePop(), this.quoteHere(quote)) }, 'Quote here'),
        this.save ? h('button', { class: 'btn small ghost', type: 'button', title: 'Keep this passage (with a note) in Saved; export it as study notes or Anki cards', onClick: () => (this.donePop(), this.save(quote, node)) }, 'Save') : null,
        more,
      ),
      lenses,
    );
    // Pressing a button must not drop the page selection (the box itself still takes the click).
    this.pop.addEventListener('mousedown', (e) => {
      if (!(/** @type {Element} */ (e.target).closest('input'))) e.preventDefault();
    });
    this.pop.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      this.hidePop();
    });
    this.root.append(this.pop);
    this.popRect = rect;
    this.placePop(rect);
  }

  /** Below the selection, or above it when there is no room; always on screen. */
  placePop(rect) {
    if (!this.pop) return;
    const height = this.pop.getBoundingClientRect().height || 120;
    const below = rect.bottom + 8 + height <= innerHeight;
    // Clamp: a selection that is partly scrolled out of view must not put the popup off-screen.
    const top = Math.min(Math.max(8, below ? rect.bottom + 8 : rect.top - height - 8), Math.max(8, innerHeight - height - 8));
    this.pop.style.top = `${top}px`;
    this.pop.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 440))}px`;
  }

  /** An action was taken: close, and drop the page selection so the popup does not come back for it. */
  donePop() {
    this.hidePop();
    window.getSelection()?.removeAllRanges();
  }

  hidePop() {
    const hadFocus = !!this.pop && this.pop.contains(this.root.activeElement);
    this.pop?.remove();
    this.pop = null;
    this.popRange = null;
    this.popRect = null;
    // Leaving the popup returns focus to where the keyboard user was (focusPop remembered it).
    const back = this.popOpener;
    this.popOpener = null;
    if (hadFocus && back?.isConnected) back.focus({ preventScroll: true });
  }

  /** Is there a popup (or a selection that can have one) for Alt+Shift+A to reach? */
  canFocusPop() {
    return !!this.pop || String(window.getSelection() ?? '').trim().length >= 2;
  }

  /** Alt+Shift+A: move keyboard focus into the selection popup, opening it for the current selection if needed. */
  focusPop() {
    const from = /** @type {HTMLElement | null} */ (document.activeElement);
    if (!this.pop) this.onSelect();
    const first = /** @type {HTMLElement | null} */ (this.pop?.querySelector('input'));
    if (!first) return;
    this.popOpener = from;
    first.focus();
  }

  async quoteHere(quote) {
    try {
      await this.api.insert(`${quote.split('\n').map((l) => `> ${l}`).join('\n')}\n\n`);
    } catch (e) {
      this.toast(e.message, 'error');
    }
  }

  /** Send a doubt to this lesson's doubts chat (opens it in its own window the first time). */
  async ask({ quote = '', question = '' }) {
    const conv = conversation();
    if (!conv) {
      this.toast('Send your first message in this chat, then ask doubts about it.', 'warn');
      return;
    }
    recordDoubt(`${question}\n${quote}`);
    holdReadingPosition();
    this.toast('Sending to your doubts chat…');
    let res;
    try {
      res = await askBackground({ type: 'doubt:ask', id: crypto.randomUUID(), primary: { conv, title: title() }, quote, question });
    } catch (e) {
      res = { ok: false, error: plainError(e, 'doubts chat') };
    }
    if (!res?.ok) this.toast(res?.error ?? 'Could not reach the doubts chat.', 'error');
    else this.refreshRole();
  }

  /** In the doubts window: put the doubt in Claude's box and send it. */
  /**
   * @param {string} text
   * @param {{ id?: string, doubtConv?: string | null, lesson?: string }} [expect] which chat the background expects this tab to show
   */
  async deliver(text, expect = {}) {
    // Wait for the same box insert() types into (a new window can take a while to load claude.ai).
    const hasBox = () => composerBox(this.api);
    for (let i = 0; i < 120 && !hasBox(); i += 1) await pause(250);
    if (/^\/login/.test(location.pathname)) return { ok: false, error: 'The doubts window is asking you to sign in to claude.ai. Sign in there, then ask again.' };
    if (!hasBox()) return { ok: false, error: 'The doubts chat\'s message box did not appear. Check the doubts window has loaded, then ask again.' };
    // Never type a doubt into some other chat this window was moved to while it loaded.
    if ('doubtConv' in expect && !acceptsDelivery(routeOf(location.pathname), { helperConv: expect.doubtConv ?? undefined }, expect.lesson ?? null))
      return { ok: false, error: 'The doubts window shows another chat now, so the doubt was not typed there. Ask again to open your doubts chat.' };
    // A handover sent again (its reply was lost on the way back) is answered, never typed a second time.
    if (!(await claimQuestion(expect.id))) return repeatResult(expect.id, 'doubts chat');
    try {
      await this.api.insert(text);
    } catch (e) {
      await releaseQuestion(expect.id);
      throw e;
    }
    const sent = await this.api.send();
    if (sent) await markSent(expect.id);
    if (sent && !expect.doubtConv) {
      // Wait for the new chat's address, then hand it to the background so later doubts go to the same chat.
      for (let i = 0; i < 60 && !conversation(); i += 1) await pause(500);
      this.created = conversation();
      if (this.created) chrome.runtime.sendMessage({ type: 'doubt:conv', conv: this.created }).catch(() => {});
    }
    return { ok: sent, error: sent ? null : 'The doubt is in the message box, but Send was not available.' };
  }
}

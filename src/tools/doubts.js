// Doubts chat: select text in a lesson, ask about it in ONE doubts chat per lesson (its own claude.ai
// window, full size like the lesson's), switch between the two with one click. The background script keeps the
// lesson <-> doubts-chat link; this file is the page side.
import { h } from './dom.js';
import { recordDoubt } from './learn.js';
import { conversationKey, routeOf } from './route.js';
import { holdReadingPosition } from './page.js';
import { acceptsDelivery } from '../prep/helper-rules.js';
import { LENSES } from '../prep/study.js';

export const DOUBT_CSS = `
.sel-pop { position: fixed; z-index: 2147483002; display: flex; flex-direction: column; gap: 6px; padding: 6px; border-radius: 10px; background: var(--bg); color: var(--text); border: 1px solid var(--border); box-shadow: var(--shadow); font: 13px/1.4 var(--sans); max-width: min(420px, calc(100vw - 16px)); }
.sel-pop .row { display: flex; gap: 6px; align-items: center; }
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
        if (e.key === 'Shift' || (e.shiftKey && e.key.startsWith('Arrow')) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a')) setTimeout(() => this.onSelect(), 0);
      },
      true,
    );
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.hidePop());
    window.addEventListener('scroll', () => this.hidePop(), true);
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (msg?.type === 'doubt:created') {
        reply({ conv: this.created ?? null });
        return false;
      }
      // This window is about to be made full size: keep the message being read in place.
      if (msg?.type === 'doubt:hold') {
        holdReadingPosition();
        reply({ ok: true });
        return false;
      }
      if (msg?.type === 'doubt:deliver') {
        this.deliver(msg.text, msg).then(reply, (e) => reply({ ok: false, error: e.message }));
        return true;
      }
      return false;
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

  onSelect() {
    const sel = window.getSelection();
    const text = String(sel ?? '').trim();
    if (!sel || sel.isCollapsed || text.length < 2) return this.hidePop();
    const node = /** @type {Element | null | undefined} */ (sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement);
    if (!node || node.closest(OWN) || node.closest('[contenteditable="true"], textarea, input')) return this.hidePop();
    if (!node.closest('main, [data-testid="user-message"], .font-claude-response, [data-is-streaming]')) return this.hidePop();
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    this.showPop(text, rect, node);
  }

  showPop(text, rect, node) {
    this.hidePop();
    const quote = text.slice(0, 1500);
    const input = h('input', { type: 'text', placeholder: 'Your doubt (Enter = "explain this")', 'aria-label': 'Your doubt about the selected text' });
    const ask = () => {
      const q = input.value.trim();
      this.hidePop();
      this.ask({ quote, question: q });
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        ask();
      } else if (e.key === 'Escape') this.hidePop();
    });
    const askRow = h('div', { class: 'row', hidden: true }, input, h('button', { class: 'btn small primary', type: 'button', onClick: ask }, 'Ask'));
    this.pop = h(
      'div',
      { class: 'sel-pop', role: 'dialog', 'aria-label': 'Ask about the selection (Alt+Shift+A reaches it from the keyboard)' },
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn small primary', type: 'button', title: 'Ask in this lesson\'s doubts chat (its own window), not here', onClick: () => ((askRow.hidden = false), input.focus()) }, 'Ask in doubts chat'),
        h('button', { class: 'btn small', type: 'button', title: 'Explain it in the doubts chat right away', onClick: () => (this.hidePop(), this.ask({ quote, question: '' })) }, 'Explain'),
        h('button', { class: 'btn small ghost', type: 'button', title: 'Quote it into this chat\'s message box', onClick: () => (this.hidePop(), this.quoteHere(quote)) }, 'Quote here'),
        this.save ? h('button', { class: 'btn small ghost', type: 'button', title: 'Keep this passage (with a note) in Saved; export it as study notes or Anki cards', onClick: () => (this.hidePop(), this.save(quote, node)) }, 'Save') : null,
      ),
      askRow,
      h(
        'div',
        { class: 'row lenses', role: 'group', 'aria-label': 'Look at it another way (asks in the doubts chat)' },
        h('span', { class: 'lbl' }, 'Ask for:'),
        LENSES.map((l) => h('button', { class: 'btn small ghost', type: 'button', title: l.question, onClick: () => (this.hidePop(), this.ask({ quote, question: l.question })) }, l.label)),
      ),
    );
    this.pop.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      this.hidePop();
    });
    this.root.append(this.pop);
    const height = this.pop.getBoundingClientRect().height || 90;
    const below = rect.bottom + 8 + height <= innerHeight;
    // Clamp: a selection that is partly scrolled out of view must not put the popup off-screen.
    const top = Math.min(Math.max(8, below ? rect.bottom + 8 : rect.top - height - 8), Math.max(8, innerHeight - height - 8));
    this.pop.style.top = `${top}px`;
    this.pop.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 440))}px`;
  }

  hidePop() {
    const hadFocus = !!this.pop && this.pop.contains(this.root.activeElement);
    this.pop?.remove();
    this.pop = null;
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
    const first = /** @type {HTMLElement | null} */ (this.pop?.querySelector('button'));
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
      res = await chrome.runtime.sendMessage({ type: 'doubt:ask', primary: { conv, title: title() }, quote, question });
    } catch (e) {
      res = { ok: false, error: e.message };
    }
    if (!res?.ok) this.toast(res?.error ?? 'Could not reach the doubts chat.', 'error');
    else this.refreshRole();
  }

  /** In the doubts window: put the doubt in Claude's box and send it. */
  /**
   * @param {string} text
   * @param {{ doubtConv?: string | null, lesson?: string }} [expect] which chat the background expects this tab to show
   */
  async deliver(text, expect = {}) {
    // Wait for the same box insert() types into (a new window can take a while to load claude.ai).
    const hasBox = () => this.api.findComposer?.() ?? document.querySelector('div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"]');
    for (let i = 0; i < 120 && !hasBox(); i += 1) await new Promise((r) => {
        setTimeout(r, 250);
      });
    if (/^\/login/.test(location.pathname)) return { ok: false, error: 'The doubts window is asking you to sign in to claude.ai. Sign in there, then ask again.' };
    if (!hasBox()) return { ok: false, error: 'The doubts chat\'s message box did not appear. Check the doubts window has loaded, then ask again.' };
    // Never type a doubt into some other chat this window was moved to while it loaded.
    if ('doubtConv' in expect && !acceptsDelivery(routeOf(location.pathname), { helperConv: expect.doubtConv ?? undefined }, expect.lesson ?? null))
      return { ok: false, error: 'The doubts window shows another chat now, so the doubt was not typed there. Ask again to open your doubts chat.' };
    await this.api.insert(text);
    const sent = await this.api.send();
    if (sent && !expect.doubtConv) {
      // Wait for the new chat's address, then hand it to the background so later doubts go to the same chat.
      for (let i = 0; i < 60 && !conversation(); i += 1) await new Promise((r) => {
          setTimeout(r, 500);
        });
      this.created = conversation();
      if (this.created) chrome.runtime.sendMessage({ type: 'doubt:conv', conv: this.created }).catch(() => {});
    }
    return { ok: sent, error: sent ? null : 'The doubt is in the message box, but Send was not available.' };
  }
}

// Workspace "Java" tab: your Java-for-LLD topics (same view and data as the chat tools' Concepts tab),
// right where you code. Refreshes whenever evidence changes (answers, runs, Collect ratings, reviews).
import { renderConcepts } from './concepts-view.js';
import { explainPrompt } from '../prep/concepts.js';
import { CSS } from './style.js';

let sheet = null;
/** Styles for the tab inside the workspace's shadow root: the tools panel rules nested under .java-view
 *  (native CSS nesting scopes every rule; :host rules simply never match there). The workspace defines
 *  the same colour variables (--bg-2, --border, --accent…), so the tab follows its dark theme. */
export function javaViewSheet() {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`.java-view {
${CSS}
  display: flex; flex-direction: column;
  .java-body { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 8px 12px 12px; }
  .view { padding: 0; }
  .scroll { overflow: auto; }
}`);
  }
  return sheet;
}

/** Storage keys whose change re-renders the Concepts / Java views (not the backup's learning keys, src/prep/backup.js). */
export const RERENDER_KEYS = ['ccpEvidence', 'ccpMarks', 'ccpActivity', 'mistakes', 'ccpBadges'];

/** ctx: the workspace context (submit, openTab, toast). sheet: 'java' | 'lld'. */
export function createJavaView(ctx, { send, sheet = 'java' }) {
  const state = { filter: 'all', query: '', open: null, sheet };
  const body = document.createElement('div');
  body.className = 'java-body';
  const root = document.createElement('section');
  root.className = 'view java-view';
  root.setAttribute('aria-label', sheet === 'lld' ? 'LLD topics' : 'Java topics');
  const hdr = document.createElement('div');
  hdr.className = 'pane-hdr';
  hdr.innerHTML =
    sheet === 'lld'
      ? '<span class="pane-title">LLD principles, patterns &amp; skills</span><span class="spacer"></span><span class="muted small-print">Updates from your answers, your code’s design and ⇣ Collect</span>'
      : '<span class="pane-title">Java for LLD</span><span class="spacer"></span><span class="muted small-print">Updates on every answer, run, review and ⇣ Collect</span>';
  root.append(hdr, body);
  let drawing = false;
  let again = false;
  const view = {
    root,
    async load() {
      // A refresh that arrives mid-render runs once more afterwards instead of being dropped.
      if (drawing) return void (again = true);
      drawing = true;
      try {
        const keep = body.querySelector('.scroll')?.scrollTop ?? 0;
        const v = await renderConcepts(
          {
            quiz: (ids) => send(ids),
            review: () => ctx.openTab('review'),
            explain: (id) => globalThis.__ccpTools?.doubts.ask({ question: explainPrompt(id) }),
          },
          state,
          () => view.load(),
        );
        body.replaceChildren(v);
        const sc = body.querySelector('.scroll');
        if (sc && keep) sc.scrollTop = keep;
      } finally {
        drawing = false;
        if (again) (again = false), view.load();
      }
    },
  };
  // While the whole workspace is closed, a change only marks the tab stale; it redraws once the panel opens.
  let stale = false;
  let watching = false;
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local' || root.hidden || !RERENDER_KEYS.some((k) => c[k])) return;
    const panel = /** @type {HTMLElement | null} */ (root.closest('#panel'));
    if (!panel?.hidden) return void view.load();
    stale = true;
    if (watching) return;
    watching = true;
    new MutationObserver(() => {
      if (!panel.hidden && !root.hidden && stale) {
        stale = false;
        view.load();
      }
    }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  });
  return view;
}

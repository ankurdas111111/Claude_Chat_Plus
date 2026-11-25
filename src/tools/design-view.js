// Workspace "Design" tab: a live class diagram of your code, design checks an interviewer would raise,
// and one-click interviewer review. Replaces the LLD notebook (15 empty text boxes nobody filled in).
import { designChecks, designReviewPrompt } from '../prep/design-checks.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const btn = (label, cls, onClick, title) => {
  const b = el('button', `btn ${cls}`, label);
  b.type = 'button';
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
};

/**
 * deps: { files(), toModel(files), toText(model), parse(text), render(parsed) -> SVG,
 *         jump(file, line), send(prompt), record(files) }   (the diagram functions are the workspace's own)
 */
export function createDesignView(ctx, deps) {
  const root = el('section', 'view live-design-view');
  root.setAttribute('aria-label', 'Design');
  const count = el('span', 'muted small-print');
  /** @type {'fit' | number} */
  let zoom = 'fit';
  let svg = null;
  let lastText = '';
  let lastChecks = [];
  const canvas = el('div', 'diagram-canvas');
  const checksEl = el('div', 'checks');
  const applyZoom = () => {
    if (!svg) return;
    const [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
    const z = zoom === 'fit' ? Math.min(1.6, Math.max(0.3, (canvas.clientWidth - 16) / w)) : zoom;
    svg.setAttribute('width', String(Math.round(w * z)));
    svg.setAttribute('height', String(Math.round(h * z)));
  };
  const review = () => {
    const files = deps.files();
    if (!files.some((f) => f.name.endsWith('.java'))) return ctx.toast('Write or collect some classes first.', 'warn');
    deps.send(designReviewPrompt(lastText, files, lastChecks));
  };
  const hdr = el('div', 'pane-hdr');
  hdr.append(
    el('span', 'pane-title', 'Design'),
    count,
    el('span', 'spacer'),
    btn('−', 'tiny ghost', () => ((zoom = (zoom === 'fit' ? 1 : zoom) / 1.2), applyZoom()), 'Zoom out'),
    btn('Fit', 'tiny ghost', () => ((zoom = 'fit'), applyZoom()), 'Fit to width'),
    btn('+', 'tiny ghost', () => ((zoom = (zoom === 'fit' ? 1 : zoom) * 1.2), applyZoom()), 'Zoom in'),
    btn('Review my design', 'tiny primary', review, 'Claude reviews your class design like an interviewer'),
  );
  const intro = el('p', 'muted small-print design-note', 'Drawn from your code: updates as you write and after ⇣ Collect. Arrows: ▷ extends/implements, ◆ owns, → uses.');
  const body = el('div', 'design-live');
  body.append(intro, canvas, el('h4', '', 'Design checks'), checksEl);
  root.append(hdr, body);

  let timer = null;
  const view = {
    root,
    load() {
      const files = deps.files().filter((f) => f.name.endsWith('.java'));
      if (!files.length) {
        svg = null;
        count.textContent = '';
        canvas.replaceChildren(el('p', 'muted empty', 'No classes yet. Write them in Code, or press ⇣ Collect to bring in the code from your lesson; the diagram appears here.'));
        checksEl.replaceChildren();
        return;
      }
      const model = deps.toModel(files);
      lastText = model.classes.length ? deps.toText(model) : '';
      count.textContent = `${model.classes.length} type${model.classes.length === 1 ? '' : 's'}`;
      if (lastText.trim()) {
        svg = deps.render(deps.parse(lastText));
        canvas.replaceChildren(svg);
        requestAnimationFrame(applyZoom);
      } else canvas.replaceChildren(el('p', 'muted empty', 'No classes found in your files yet.'));
      lastChecks = designChecks(files);
      deps.record?.(files, lastChecks); // patterns applied / design smells -> LLD sheet
      checksEl.replaceChildren(
        ...(lastChecks.length
          ? lastChecks.map((c) => {
              const row = el('div', 'check');
              const where = btn(`${c.file}:${c.line}`, 'tiny ghost', () => deps.jump(c.file, c.line), 'Go to the code');
              const title = el('div', 'check-title');
              title.append(el('strong', '', c.title), where);
              row.append(title, el('p', 'check-why', c.why), el('p', 'check-fix', `Fix: ${c.fix}`));
              return row;
            })
          : [el('p', 'empty ok', 'No design smells found. Press Review my design for an interviewer’s take.')]),
      );
    },
    /** Files change on every keystroke: redraw at most every 800 ms while the tab is showing. */
    refreshSoon() {
      if (root.hidden) return;
      clearTimeout(timer);
      timer = setTimeout(() => view.load(), 800);
    },
    requestReview: review,
  };
  return view;
}

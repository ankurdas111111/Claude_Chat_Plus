// HLD whiteboard: the HLD track's first tab. A place to think out a system design: drag components from the
// palette, write on them, draw arrows between them, add notes and zones, one page per design, all kept.
// Nothing grades you here; "Discuss with Claude" only puts the design in the message box when you want it.
import { h, store } from './dom.js';
import { styleSheets } from './dsa-view.js';
import * as B from '../prep/board.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, String(v));
  for (const c of kids.flat()) if (c != null) el.append(c);
  return el;
};

const CSS = `
:host { display: flex !important; flex-direction: column; flex: 1; min-height: 0; }
.bd { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; background: var(--bg); color: var(--text); font: 13px/1.45 var(--sans); }
.bd-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 10px; border-bottom: 1px solid var(--border); background: var(--bg-2); }
.bd-bar .sep { width: 1px; height: 22px; background: var(--border); margin: 0 2px; }
.ib { min-width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); cursor: pointer; font-size: 13px; padding: 0 8px; }
.ib:hover:not(:disabled) { border-color: var(--accent); }
.ib:disabled { opacity: .45; cursor: default; }
.ib[aria-pressed="true"] { background: var(--bg-3); border-color: var(--accent); }
.bd-main { flex: 1; min-height: 0; display: flex; }
.pal { flex: none; width: 112px; overflow: auto; padding: 8px; border-right: 1px solid var(--border); background: var(--bg-2); display: flex; flex-direction: column; gap: 6px; }
.pal button { display: flex; align-items: center; gap: 6px; width: 100%; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); padding: 6px 7px; cursor: grab; font-size: 11.5px; text-align: left; touch-action: none; }
.pal button:hover { border-color: var(--accent); }
.pal .sw { width: 12px; height: 12px; border-radius: 3px; flex: none; border: 1.5px solid currentColor; }
.pal .lbl { font-size: 10.5px; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; margin: 4px 0 0; }
.cv { flex: 1; min-width: 0; position: relative; }
svg.board { width: 100%; height: 100%; display: block; background-color: var(--bg); cursor: default; touch-action: none; }
svg.board.panning { cursor: grabbing; }
.grid-dot { fill: var(--border); }
.node-body { stroke-width: 1.5; }
.node.sel .node-body { stroke: var(--accent) !important; stroke-width: 2.5; }
.node text { fill: var(--text); font: 13px var(--sans); pointer-events: none; }
.node text.kind { fill: var(--muted); font-size: 9.5px; letter-spacing: .08em; text-transform: uppercase; }
.node.note text { fill: #2b2510; }
.edge path.line { fill: none; stroke: var(--muted); stroke-width: 1.8; }
.edge path.hit { fill: none; stroke: transparent; stroke-width: 14; cursor: pointer; }
.edge.sel path.line { stroke: var(--accent); stroke-width: 2.6; }
.edge.dashed path.line { stroke-dasharray: 7 5; }
.edge text { fill: var(--text); font: 11.5px var(--sans); paint-order: stroke; stroke: var(--bg); stroke-width: 4px; pointer-events: none; }
.arrowhead { fill: var(--muted); }
.edge.sel .arrowhead { fill: var(--accent); }
.dot { fill: var(--bg); stroke: var(--accent); stroke-width: 1.5; cursor: crosshair; opacity: 0; }
.node:hover .dot, .node.sel .dot { opacity: 1; }
.resize { fill: var(--accent); cursor: nwse-resize; }
.ghost { stroke: var(--accent); stroke-width: 1.8; stroke-dasharray: 4 4; fill: none; pointer-events: none; }
.marquee { fill: color-mix(in srgb, var(--accent) 10%, transparent); stroke: var(--accent); stroke-dasharray: 4 3; pointer-events: none; }
foreignObject textarea { width: 100%; height: 100%; box-sizing: border-box; resize: none; border: 2px solid var(--accent); border-radius: 6px; background: var(--bg); color: var(--text); font: 13px/1.4 var(--sans); padding: 6px; outline: none; }
.empty-hint { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); text-align: center; color: var(--muted); pointer-events: none; max-width: 360px; }
.empty-hint b { color: var(--text); }
.d-toast { position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 2; padding: 10px 12px; border-radius: 10px; background: var(--text); color: var(--bg); }
.title-in { width: 200px; }
`;
/** Colours per kind (stroke, fill): distinct but calm on the dark workspace. */
const LOOK = {
  client: ['#9ccbff', '#1f2a38'],
  lb: ['#c4a7ff', '#2a2438'],
  service: ['#e39a7d', '#33261f'],
  db: ['#7fcf8d', '#1f3324'],
  cache: ['#f0b48a', '#382a1f'],
  queue: ['#e7c46b', '#36301c'],
  storage: ['#8fd3d3', '#1d3133'],
  cdn: ['#a6b4ff', '#22263a'],
  external: ['#b8bcc6', '#26272b'],
  note: ['#d8c26a', '#f6e7a1'],
  text: ['transparent', 'transparent'],
  zone: ['#6d7079', 'transparent'],
};
const GROUPS = [
  ['Components', ['client', 'lb', 'service', 'db', 'cache', 'queue', 'storage', 'cdn', 'external']],
  ['Think', ['note', 'text', 'zone']],
];

let sheet = null;
const sheets = () => {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
  }
  return [styleSheets()[0], styleSheets()[1], sheet];
};

/** Lines that fit a width (about 7 px a character), at most `max`. */
function wrap(text, w, max) {
  const per = Math.max(6, Math.floor((w - 16) / 7));
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      if ((line + ' ' + word).trim().length > per && line) {
        out.push(line);
        line = word;
      } else line = (line + ' ' + word).trim();
    }
    out.push(line);
  }
  return out.length > max ? [...out.slice(0, max - 1), `${out[max - 1]}…`] : out;
}

export class Whiteboard {
  /** @param {any} api content-script api (insert) @param {any} actions toast */
  constructor(api, actions) {
    this.api = api;
    this.actions = actions;
    this.data = B.normalizeBoards(null);
    this.loaded = false;
    this.sel = new Set();
    this.hist = B.history();
    /** Pages deleted in this tab: a save must not bring them back from another tab's copy. */
    this.deleted = new Set();
    /** @type {HTMLElement | null} */
    this.host = null;
  }

  get page() {
    return this.data.current ? this.data.pages[this.data.current] : null;
  }

  say(text, tone = 'ok') {
    const el = this.ui?.toast;
    if (!el || !this.host?.isConnected) return this.actions.toast(text, tone, true);
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (el.hidden = true), 4000);
  }

  async load() {
    try {
      this.data = B.normalizeBoards(await store.read(B.BOARDS_KEY, null));
      this.loaded = true;
    } catch {
      this.say('Could not read your whiteboards: browser storage is unavailable.', 'error');
    }
  }

  async mount(container) {
    if (!this.loaded) await this.load();
    if (!this.host) this.build();
    if (this.host.parentNode !== container) container.replaceChildren(this.host);
    this.render();
  }

  // ---------- saving ----------

  /** Change the current page (snapshot for undo first unless `quiet`), redraw, save soon. */
  edit(next, { quiet = false } = {}) {
    const p = this.page;
    if (!p || next === p) return;
    if (!quiet) this.hist.push(p);
    this.data = { ...this.data, pages: { ...this.data.pages, [p.id]: { ...next, updatedAt: Date.now() } } };
    this.draw();
    this.saveSoon();
  }

  saveSoon() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 500);
  }

  async save() {
    clearTimeout(this.saveTimer);
    let cur;
    try {
      cur = B.normalizeBoards(await store.read(B.BOARDS_KEY, null));
    } catch {
      cur = this.data;
    }
    // Another tab's pages are kept; this tab's pages win for what it edited.
    const merged = B.normalizeBoards({ pages: { ...cur.pages, ...this.data.pages }, order: [...new Set([...this.data.order, ...cur.order])].filter((id) => this.data.pages[id] || (cur.pages[id] && !this.deleted.has(id))), current: this.data.current });
    for (const id of this.deleted) delete merged.pages[id];
    if (!(await store.set(B.BOARDS_KEY, merged))) this.say('Not saved: browser storage is unavailable or full.', 'error');
  }

  // ---------- pages ----------

  newPage() {
    const title = `Design ${this.data.order.length + 1}`;
    const p = B.emptyPage(title);
    this.data = { pages: { ...this.data.pages, [p.id]: p }, order: [p.id, ...this.data.order], current: p.id };
    this.sel.clear();
    this.hist.clear();
    this.render();
    this.save();
    this.renaming = true;
    this.renderBar();
  }

  openPage(id) {
    if (!this.data.pages[id]) return;
    this.data = { ...this.data, current: id };
    this.sel.clear();
    this.hist.clear();
    this.render();
    this.save();
  }

  deletePage() {
    const p = this.page;
    if (!p) return;
    if (this.armed !== p.id) {
      this.armed = p.id;
      this.say(`Press Delete page again to delete "${p.title}".`, 'warn');
      setTimeout(() => (this.armed = null), 5000);
      return;
    }
    this.armed = null;
    this.deleted.add(p.id);
    const pages = { ...this.data.pages };
    delete pages[p.id];
    const order = this.data.order.filter((id) => id !== p.id);
    this.data = { pages, order, current: order[0] ?? null };
    this.sel.clear();
    this.hist.clear();
    this.render();
    this.save();
  }

  // ---------- building ----------

  build() {
    this.host = document.createElement('cx-board');
    this.host.dataset.theme = 'dark';
    const root = this.host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = sheets();
    for (const t of ['keypress', 'keyup']) this.host.addEventListener(t, (e) => e.stopPropagation());
    this.host.addEventListener('keydown', (e) => {
      e.stopPropagation();
      this.onKey(e);
    });
    this.svg = s('svg', { class: 'board', tabindex: '0', role: 'img', 'aria-label': 'Whiteboard' });
    this.world = s('g');
    const defs = s('defs', {}, s('marker', { id: 'ah', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '8', markerHeight: '8', orient: 'auto-start-reverse' }, s('path', { d: 'M0 0 L10 5 L0 10 z', class: 'arrowhead' })), s('pattern', { id: 'dots', width: '24', height: '24', patternUnits: 'userSpaceOnUse' }, s('circle', { cx: '1', cy: '1', r: '1', class: 'grid-dot' })));
    this.bg = s('rect', { x: '-100000', y: '-100000', width: '200000', height: '200000', fill: 'url(#dots)' });
    this.world.append(this.bg);
    this.layers = { zones: s('g'), edges: s('g'), nodes: s('g'), over: s('g') };
    this.world.append(this.layers.zones, this.layers.edges, this.layers.nodes, this.layers.over);
    this.svg.append(defs, this.world);
    this.ui = {
      bar: h('div', { class: 'bd-bar' }),
      pal: h('div', { class: 'pal', 'aria-label': 'Add to the board' }),
      hint: h('div', { class: 'empty-hint' }),
      toast: h('div', { class: 'd-toast', role: 'status', hidden: true }),
    };
    for (const [label, kinds] of GROUPS) {
      this.ui.pal.append(h('div', { class: 'lbl' }, label));
      for (const k of kinds) this.ui.pal.append(this.paletteButton(k));
    }
    const cv = h('div', { class: 'cv' }, this.svg, this.ui.hint);
    root.append(h('div', { class: 'bd', role: 'region', 'aria-label': 'HLD whiteboard' }, this.ui.bar, h('div', { class: 'bd-main' }, this.ui.pal, cv), this.ui.toast));
    this.bindCanvas();
  }

  paletteButton(kind) {
    const sw = h('span', { class: 'sw' });
    sw.setAttribute('data-k', kind);
    const btn = h('button', { type: 'button', title: `${B.KINDS[kind].label}: click to add, or drag onto the board` }, sw, B.KINDS[kind].label);
    // The swatch takes the kind's colour through an attribute selector (no inline styles in the shadow root).
    if (!this.swatchCss) {
      this.swatchCss = new CSSStyleSheet();
      this.swatchCss.replaceSync(Object.entries(LOOK).map(([k, [st]]) => `.sw[data-k="${k}"] { color: ${st === 'transparent' ? 'var(--muted)' : st}; }`).join('\n'));
      queueMicrotask(() => (this.host.shadowRoot.adoptedStyleSheets = [...sheets(), this.swatchCss]));
    }
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      const up = (ev) => {
        btn.removeEventListener('pointerup', up);
        const r = this.svg.getBoundingClientRect();
        const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
        const at = inside ? this.toWorld(ev.clientX, ev.clientY) : this.freeSpot(kind);
        this.add(kind, at.x, at.y);
      };
      btn.addEventListener('pointerup', up);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const c = this.freeSpot(kind);
      this.add(kind, c.x, c.y);
    });
    return btn;
  }

  /** Near the middle of the view, the first place a new box covers nothing (left to right, then down). */
  freeSpot(kind) {
    const c = this.viewCentre();
    const k = B.KINDS[kind];
    const nodes = (this.page?.nodes ?? []).filter((n) => n.kind !== 'zone');
    const clear = (x, y) => nodes.every((n) => x - k.w / 2 > n.x + n.w + 16 || x + k.w / 2 < n.x - 16 || y - k.h / 2 > n.y + n.h + 16 || y + k.h / 2 < n.y - 16);
    for (let row = 0; row < 8; row += 1)
      for (let col = 0; col < 6; col += 1) {
        const x = c.x + col * (k.w + 40);
        const y = c.y + row * (k.h + 40);
        if (clear(x, y)) return { x, y };
      }
    return c;
  }

  add(kind, x, y) {
    if (!this.page) this.newPage();
    const r = B.addNode(this.page, kind, x, y);
    if (!r.id) return this.say('This page is full.', 'warn');
    this.edit(r.page);
    this.sel = new Set([r.id]);
    this.draw();
    if (kind === 'note' || kind === 'text') this.editText(r.id);
  }

  // ---------- geometry ----------

  toWorld(cx, cy) {
    const r = this.svg.getBoundingClientRect();
    const v = this.page?.view ?? { x: 0, y: 0, zoom: 1 };
    return { x: (cx - r.left - v.x) / v.zoom, y: (cy - r.top - v.y) / v.zoom };
  }

  viewCentre() {
    const r = this.svg.getBoundingClientRect();
    return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  setView(view) {
    const p = this.page;
    if (!p) return;
    this.data = { ...this.data, pages: { ...this.data.pages, [p.id]: { ...p, view } } };
    this.world.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.zoom})`);
    this.saveSoon();
  }

  zoomBy(f, cx, cy) {
    const p = this.page;
    if (!p) return;
    const r = this.svg.getBoundingClientRect();
    const px = cx ?? r.left + r.width / 2;
    const py = cy ?? r.top + r.height / 2;
    const v = p.view;
    const zoom = Math.max(0.25, Math.min(3, v.zoom * f));
    const wx = (px - r.left - v.x) / v.zoom;
    const wy = (py - r.top - v.y) / v.zoom;
    this.setView({ zoom, x: px - r.left - wx * zoom, y: py - r.top - wy * zoom });
    this.renderBar();
  }

  /** Fit everything on the page into view. */
  fit() {
    const p = this.page;
    if (!p) return;
    const r = this.svg.getBoundingClientRect();
    if (!p.nodes.length) return this.setView({ x: r.width / 2, y: r.height / 2, zoom: 1 });
    const x0 = Math.min(...p.nodes.map((n) => n.x));
    const y0 = Math.min(...p.nodes.map((n) => n.y));
    const x1 = Math.max(...p.nodes.map((n) => n.x + n.w));
    const y1 = Math.max(...p.nodes.map((n) => n.y + n.h));
    const zoom = Math.max(0.25, Math.min(1.5, Math.min((r.width - 60) / (x1 - x0 || 1), (r.height - 60) / (y1 - y0 || 1))));
    this.setView({ zoom, x: r.width / 2 - ((x0 + x1) / 2) * zoom, y: r.height / 2 - ((y0 + y1) / 2) * zoom });
    this.renderBar();
  }

  // ---------- rendering ----------

  render() {
    if (!this.host) return;
    this.renderBar();
    const p = this.page;
    if (p) {
      const v = p.view;
      if (!v.x && !v.y && v.zoom === 1) setTimeout(() => this.fit(), 0); // a timer: no animation frames in a background window
      this.world.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.zoom})`);
    }
    this.draw();
  }

  renderBar() {
    const p = this.page;
    const bar = this.ui.bar;
    const pick = h('select', { 'aria-label': 'Design page', onChange: (e) => this.openPage(e.target.value) }, ...(this.data.order.length ? this.data.order.map((id) => new Option(this.data.pages[id].title, id)) : [new Option('No pages yet', '')]));
    pick.value = p?.id ?? '';
    pick.disabled = !p;
    const title = this.renaming && p ? h('input', { type: 'text', class: 'title-in', 'aria-label': 'Page name', value: p.title }) : null;
    if (title) {
      const done = (keep) => {
        this.renaming = false;
        if (keep && title.value.trim()) this.edit({ ...p, title: title.value.trim().slice(0, 80) }, { quiet: true });
        this.renderBar();
      };
      title.addEventListener('keydown', (e) => (e.key === 'Enter' ? done(true) : e.key === 'Escape' ? done(false) : null));
      title.addEventListener('blur', () => this.renaming && done(true));
      queueMicrotask(() => (title.focus(), title.select()));
    }
    const edge = p?.edges.find((e) => this.sel.has(e.id));
    const ib = (label, title, onClick, extra = {}) => h('button', { type: 'button', class: 'ib', title, 'aria-label': title, onClick, ...extra }, label);
    bar.replaceChildren(
      ...[
      title ?? pick,
      ib('+ Page', 'New design page', () => this.newPage()),
      p ? ib('Rename', 'Rename this page', () => ((this.renaming = true), this.renderBar())) : null,
      p ? ib('Delete page', 'Delete this page (press twice)', () => this.deletePage()) : null,
      h('span', { class: 'sep' }),
      ib('↶', 'Undo (⌘/Ctrl+Z)', () => this.undo()),
      ib('↷', 'Redo (⌘/Ctrl+Shift+Z)', () => this.redo()),
      ib('−', 'Zoom out', () => this.zoomBy(1 / 1.2)),
      ib(`${Math.round((p?.view.zoom ?? 1) * 100)}%`, 'Fit the design in view', () => this.fit()),
      ib('+', 'Zoom in', () => this.zoomBy(1.2)),
      edge ? ib('Async (dashed)', 'Dashed arrow: asynchronous flow', () => this.edit(B.toggleDashed(p, edge.id)), { 'aria-pressed': String(edge.dashed) }) : null,
      this.sel.size ? ib('Delete', 'Delete the selection (Delete key)', () => this.removeSel()) : null,
      h('span', { class: 'spacer' }),
      p ? ib('Copy as text', 'Copy the design as text', () => this.copyText()) : null,
      p ? ib('Discuss with Claude', 'Put this design in Claude’s message box: add your question, then send', () => this.discuss()) : null,
      ].filter(Boolean),
    );
  }

  draw() {
    const p = this.page;
    for (const l of Object.values(this.layers)) l.replaceChildren();
    this.ui.hint.hidden = !!p?.nodes.length;
    this.ui.hint.replaceChildren(
      p ? h('div', {}, h('b', {}, 'Sketch your design here.'), h('p', {}, 'Drag components from the left (or click one), double-click to write on it, drag from a blue dot to another box to draw an arrow. Notes are for your thinking. Each page is one design; all are kept.')) : h('div', {}, h('b', {}, 'No design pages yet.'), h('p', {}, 'Press + Page, or drag a component from the left to start one.')),
    );
    if (!p) return;
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    for (const e of p.edges) {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (!a || !b) continue;
      const p1 = B.edgePoint(a, b.x + b.w / 2, b.y + b.h / 2);
      const p2 = B.edgePoint(b, a.x + a.w / 2, a.y + a.h / 2);
      const d = `M${p1.x} ${p1.y} L${p2.x} ${p2.y}`;
      const g = s('g', { class: `edge${e.dashed ? ' dashed' : ''}${this.sel.has(e.id) ? ' sel' : ''}`, 'data-id': e.id }, s('path', { d, class: 'hit' }), s('path', { d, class: 'line', 'marker-end': 'url(#ah)' }));
      if (e.label) g.append(s('text', { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 - 6, 'text-anchor': 'middle' }, e.label));
      this.layers.edges.append(g);
    }
    for (const n of p.nodes) (n.kind === 'zone' ? this.layers.zones : this.layers.nodes).append(this.nodeEl(n));
  }

  nodeEl(n) {
    const [stroke, fill] = LOOK[n.kind];
    const sel = this.sel.has(n.id);
    const g = s('g', { class: `node ${n.kind}${sel ? ' sel' : ''}`, 'data-id': n.id, transform: `translate(${n.x} ${n.y})` });
    const { w, h: hh } = n;
    let body;
    if (n.kind === 'db') {
      const ry = 9;
      body = s('path', { class: 'node-body', d: `M0 ${ry} A${w / 2} ${ry} 0 0 1 ${w} ${ry} L${w} ${hh - ry} A${w / 2} ${ry} 0 0 1 0 ${hh - ry} Z M0 ${ry} A${w / 2} ${ry} 0 0 0 ${w} ${ry}`, fill, stroke });
    } else if (n.kind === 'queue') {
      body = s('g', {}, s('rect', { class: 'node-body', width: w, height: hh, rx: 6, fill, stroke }), ...[1, 2, 3].map((i) => s('line', { x1: w - i * 12, y1: 6, x2: w - i * 12, y2: hh - 6, stroke, 'stroke-width': 1 })));
    } else if (n.kind === 'zone') {
      body = s('rect', { class: 'node-body', width: w, height: hh, rx: 12, fill: 'transparent', stroke, 'stroke-dasharray': '8 6' });
    } else {
      const rx = n.kind === 'lb' || n.kind === 'cdn' ? hh / 2 : n.kind === 'note' ? 3 : 10;
      body = s('rect', { class: 'node-body', width: w, height: hh, rx, fill, stroke, 'stroke-dasharray': n.kind === 'external' ? '5 4' : null });
    }
    g.append(body);
    if (n.kind === 'zone') g.append(s('text', { x: 10, y: 18 }, n.text || 'Zone'));
    else {
      const showKind = !['note', 'text'].includes(n.kind) && n.text !== B.KINDS[n.kind].label;
      if (showKind) g.append(s('text', { x: w / 2, y: 13, 'text-anchor': 'middle', class: 'kind' }, B.KINDS[n.kind].label));
      const lines = wrap(n.text || (n.kind === 'note' ? 'Double-click to write' : n.kind === 'text' ? 'Text' : ''), w, Math.max(1, Math.floor((hh - (showKind ? 16 : 8)) / 16)));
      const top = n.kind === 'note' ? 20 : hh / 2 - ((lines.length - 1) * 16) / 2 + 4 + (showKind ? 5 : 0);
      lines.forEach((l, i) => g.append(s('text', { x: n.kind === 'note' || n.kind === 'text' ? 8 : w / 2, y: top + i * 16, 'text-anchor': n.kind === 'note' || n.kind === 'text' ? 'start' : 'middle' }, l)));
    }
    if (n.kind !== 'zone' && n.kind !== 'text') for (const [cx, cy] of [[w / 2, 0], [w, hh / 2], [w / 2, hh], [0, hh / 2]]) g.append(s('circle', { class: 'dot', cx, cy, r: 5, 'data-dot': n.id }));
    if (sel) g.append(s('rect', { class: 'resize', x: w - 6, y: hh - 6, width: 10, height: 10, rx: 2, 'data-resize': n.id }));
    return g;
  }

  // ---------- pointer ----------

  bindCanvas() {
    const svg = this.svg;
    svg.addEventListener('wheel', (e) => {
      if (!this.page) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) this.zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY);
      else this.setView({ ...this.page.view, x: this.page.view.x - e.deltaX, y: this.page.view.y - e.deltaY });
    }, { passive: false });
    svg.addEventListener('dblclick', (e) => {
      const id = e.target.closest?.('[data-id]')?.getAttribute('data-id');
      if (id) return this.editText(id);
      const at = this.toWorld(e.clientX, e.clientY);
      this.add('text', at.x, at.y);
    });
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.editing) return;
      svg.focus({ preventScroll: true });
      const t = /** @type {Element} */ (e.target);
      const p = this.page;
      const start = this.toWorld(e.clientX, e.clientY);
      svg.setPointerCapture(e.pointerId);
      const dot = t.getAttribute?.('data-dot');
      const rs = t.getAttribute?.('data-resize');
      const hit = t.closest?.('[data-id]')?.getAttribute('data-id');
      let move = null;
      let up = null;
      if (p && dot) {
        // Draw an arrow: release over another box.
        const from = p.nodes.find((n) => n.id === dot);
        const ghost = s('path', { class: 'ghost' });
        this.layers.over.append(ghost);
        move = (ev) => {
          const at = this.toWorld(ev.clientX, ev.clientY);
          const a = B.edgePoint(from, at.x, at.y);
          ghost.setAttribute('d', `M${a.x} ${a.y} L${at.x} ${at.y}`);
        };
        up = (ev) => {
          ghost.remove();
          const at = this.toWorld(ev.clientX, ev.clientY);
          const target = [...p.nodes].reverse().find((n) => n.id !== from.id && n.kind !== 'zone' && at.x >= n.x && at.x <= n.x + n.w && at.y >= n.y && at.y <= n.y + n.h);
          if (target) {
            const r = B.connect(this.page, from.id, target.id);
            this.edit(r.page);
            this.sel = new Set([r.id]);
            this.draw();
            this.renderBar();
          }
        };
      } else if (p && rs) {
        const n = p.nodes.find((x) => x.id === rs);
        let first = true;
        move = (ev) => {
          const at = this.toWorld(ev.clientX, ev.clientY);
          this.edit(B.resizeNode(this.page, n.id, n.w + (at.x - start.x), n.h + (at.y - start.y)), { quiet: !first });
          first = false;
        };
      } else if (p && hit) {
        const isEdge = p.edges.some((x) => x.id === hit);
        if (e.shiftKey) this.sel.has(hit) ? this.sel.delete(hit) : this.sel.add(hit);
        else if (!this.sel.has(hit)) this.sel = new Set([hit]);
        this.draw();
        this.renderBar();
        if (isEdge) return;
        const ids = [...this.sel].filter((id) => p.nodes.some((n) => n.id === id));
        // A zone drags what sits inside it.
        const inside = ids.flatMap((id) => {
          const z = p.nodes.find((n) => n.id === id);
          return z?.kind === 'zone' ? p.nodes.filter((n) => n.id !== z.id && n.x >= z.x && n.y >= z.y && n.x + n.w <= z.x + z.w && n.y + n.h <= z.y + z.h).map((n) => n.id) : [];
        });
        const moving = [...new Set([...ids, ...inside])];
        let last = start;
        let first = true;
        move = (ev) => {
          const at = this.toWorld(ev.clientX, ev.clientY);
          this.edit(B.moveNodes(this.page, moving, at.x - last.x, at.y - last.y), { quiet: !first });
          first = false;
          last = at;
        };
      } else if (p && e.shiftKey) {
        // Shift + drag on empty board: select what the box covers.
        const box = s('rect', { class: 'marquee' });
        this.layers.over.append(box);
        let rect = null;
        move = (ev) => {
          const at = this.toWorld(ev.clientX, ev.clientY);
          rect = { x: Math.min(at.x, start.x), y: Math.min(at.y, start.y), w: Math.abs(at.x - start.x), h: Math.abs(at.y - start.y) };
          for (const [k, v] of Object.entries({ x: rect.x, y: rect.y, width: rect.w, height: rect.h })) box.setAttribute(k, String(v));
        };
        up = () => {
          box.remove();
          if (rect) this.sel = new Set(p.nodes.filter((n) => n.x >= rect.x && n.y >= rect.y && n.x + n.w <= rect.x + rect.w && n.y + n.h <= rect.y + rect.h).map((n) => n.id));
          this.draw();
          this.renderBar();
        };
      } else if (p) {
        // Empty board: pan, and clear the selection on a plain click.
        const v0 = { ...p.view };
        let moved = false;
        svg.classList.add('panning');
        move = (ev) => {
          moved = true;
          this.setView({ ...v0, x: v0.x + (ev.clientX - e.clientX), y: v0.y + (ev.clientY - e.clientY) });
        };
        up = () => {
          svg.classList.remove('panning');
          if (!moved && this.sel.size) {
            this.sel.clear();
            this.draw();
            this.renderBar();
          }
        };
      }
      const end = (ev) => {
        svg.removeEventListener('pointermove', move);
        svg.removeEventListener('pointerup', end);
        up?.(ev);
      };
      if (move) svg.addEventListener('pointermove', move);
      svg.addEventListener('pointerup', end);
    });
  }

  /** Write on a box, note, zone or arrow, in place. Enter keeps it (Shift+Enter: new line), Esc cancels. */
  editText(id) {
    const p = this.page;
    const n = p?.nodes.find((x) => x.id === id);
    const e = p?.edges.find((x) => x.id === id);
    if (!n && !e) return;
    let box;
    if (n) box = { x: n.x, y: n.y, w: Math.max(n.w, 140), h: Math.max(n.h, 48) };
    else {
      const a = p.nodes.find((x) => x.id === e.from);
      const b = p.nodes.find((x) => x.id === e.to);
      box = { x: (a.x + a.w / 2 + b.x + b.w / 2) / 2 - 70, y: (a.y + a.h / 2 + b.y + b.h / 2) / 2 - 18, w: 140, h: 36 };
    }
    const ta = h('textarea', { 'aria-label': n ? 'Text on the box' : 'Arrow label' });
    ta.value = n ? n.text : e.label;
    const fo = s('foreignObject', { x: box.x, y: box.y, width: box.w, height: box.h });
    fo.append(ta);
    this.layers.over.append(fo);
    this.editing = true;
    const done = (keep) => {
      if (!this.editing) return;
      this.editing = false;
      fo.remove();
      if (keep && ta.value !== (n ? n.text : e.label)) this.edit(B.setText(this.page, id, ta.value));
      this.svg.focus({ preventScroll: true });
    };
    ta.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') done(false);
      else if (ev.key === 'Enter' && !ev.shiftKey && !(n && n.kind === 'note')) {
        ev.preventDefault();
        done(true);
      }
    });
    ta.addEventListener('blur', () => done(true));
    queueMicrotask(() => (ta.focus(), ta.select()));
  }

  // ---------- keys and commands ----------

  onKey(e) {
    if (this.editing || e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA' || e.target?.tagName === 'SELECT') return;
    const mod = e.metaKey || e.ctrlKey;
    const p = this.page;
    if (mod && e.key.toLowerCase() === 'z') return e.preventDefault(), e.shiftKey ? this.redo() : this.undo();
    if (!p) return;
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      const r = B.duplicate(p, [...this.sel]);
      this.edit(r.page);
      this.sel = new Set(r.ids);
      return this.draw();
    }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      this.sel = new Set(p.nodes.map((n) => n.id));
      return this.draw();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel.size) return e.preventDefault(), this.removeSel();
    if (e.key === 'Escape' && this.sel.size) return (this.sel.clear(), this.draw(), this.renderBar());
    if (e.key === 'Enter' && this.sel.size === 1) return e.preventDefault(), this.editText([...this.sel][0]);
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d && this.sel.size) {
      e.preventDefault();
      this.edit(B.moveNodes(p, [...this.sel], d[0], d[1]));
    }
  }

  removeSel() {
    const p = this.page;
    if (!p || !this.sel.size) return;
    this.edit(B.removeItems(p, [...this.sel]));
    this.sel.clear();
    this.draw();
    this.renderBar();
  }

  undo() {
    const p = this.page;
    const prev = p && this.hist.undo(p);
    if (prev) this.edit(prev, { quiet: true });
  }

  redo() {
    const p = this.page;
    const next = p && this.hist.redo(p);
    if (next) this.edit(next, { quiet: true });
  }

  async copyText() {
    try {
      await navigator.clipboard.writeText(B.pageText(this.page));
      this.say('Copied the design as text.');
    } catch {
      this.say('Could not copy: the browser blocked the clipboard.', 'warn');
    }
  }

  async discuss() {
    try {
      await this.api.insert(`Here is my HLD sketch. Discuss it with me: no grading, just help me think it through.\n\n${B.pageText(this.page)}\n\nMy question: `);
      this.say('The design is in Claude’s message box: add your question and send it.');
    } catch (e) {
      this.say(e?.message ?? "Couldn't reach Claude's message box.", 'warn');
    }
  }
}

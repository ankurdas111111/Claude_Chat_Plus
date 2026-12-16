// HLD whiteboard: pages of system-design sketches you draw to think, not to be graded. A page holds nodes
// (components, notes, text, zones) and edges (arrows between nodes). Pure (test/unit/board.test.mjs).

export const BOARDS_KEY = 'ccpBoards';

/** Kinds on the palette: label, default size, and how it is drawn (view decides the shape). */
export const KINDS = {
  client: { label: 'Client', w: 120, h: 52 },
  lb: { label: 'Load balancer', w: 140, h: 52 },
  service: { label: 'Service', w: 140, h: 60 },
  db: { label: 'Database', w: 130, h: 70 },
  cache: { label: 'Cache', w: 120, h: 52 },
  queue: { label: 'Queue', w: 150, h: 48 },
  storage: { label: 'Object storage', w: 140, h: 60 },
  cdn: { label: 'CDN', w: 110, h: 52 },
  external: { label: 'External API', w: 140, h: 52 },
  note: { label: 'Note', w: 180, h: 110 },
  text: { label: 'Text', w: 160, h: 32 },
  zone: { label: 'Zone', w: 320, h: 220 },
};

const MAX_PAGES = 100;
const MAX_ITEMS = 400;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const emptyPage = (title = 'Untitled design', now = Date.now()) => ({ id: uid('b'), title: title.slice(0, 80), nodes: [], edges: [], view: { x: 0, y: 0, zoom: 1 }, createdAt: now, updatedAt: now });

/** ccpBoards: { pages: { [id]: page }, order: [id] (newest first), current: id | null } */
export function normalizeBoards(v) {
  const d = v && typeof v === 'object' ? v : {};
  const pages = {};
  for (const [id, p] of Object.entries(d.pages && typeof d.pages === 'object' ? d.pages : {})) {
    if (!p || typeof p !== 'object') continue;
    const nodes = (Array.isArray(p.nodes) ? p.nodes : []).filter((n) => n && KINDS[n.kind]).slice(0, MAX_ITEMS).map((n) => ({ id: String(n.id), kind: n.kind, x: num(n.x), y: num(n.y), w: clamp(num(n.w, KINDS[n.kind].w), 40, 2000), h: clamp(num(n.h, KINDS[n.kind].h), 24, 2000), text: String(n.text ?? '').slice(0, 2000) }));
    const ids = new Set(nodes.map((n) => n.id));
    const edges = (Array.isArray(p.edges) ? p.edges : []).filter((e) => e && ids.has(e.from) && ids.has(e.to) && e.from !== e.to).slice(0, MAX_ITEMS).map((e) => ({ id: String(e.id), from: e.from, to: e.to, label: String(e.label ?? '').slice(0, 120), dashed: !!e.dashed }));
    const view = p.view && typeof p.view === 'object' ? { x: num(p.view.x), y: num(p.view.y), zoom: clamp(num(p.view.zoom, 1), 0.25, 3) } : { x: 0, y: 0, zoom: 1 };
    pages[id] = { id, title: String(p.title ?? 'Untitled design').slice(0, 80), nodes, edges, view, createdAt: num(p.createdAt), updatedAt: num(p.updatedAt) };
  }
  const order = (Array.isArray(d.order) ? d.order : []).filter((id) => pages[id]);
  for (const id of Object.keys(pages)) if (!order.includes(id)) order.push(id);
  return { pages, order: order.slice(0, MAX_PAGES), current: pages[d.current] ? d.current : order[0] ?? null };
}

// ---------- edits on one page (each returns a new page) ----------

export function addNode(page, kind, x, y, text) {
  const k = KINDS[kind];
  if (!k || page.nodes.length >= MAX_ITEMS) return { page, id: null };
  const n = { id: uid('n'), kind, x: Math.round(x - k.w / 2), y: Math.round(y - k.h / 2), w: k.w, h: k.h, text: text ?? (kind === 'note' || kind === 'text' ? '' : k.label) };
  // Zones sit behind everything else.
  const nodes = kind === 'zone' ? [n, ...page.nodes] : [...page.nodes, n];
  return { page: { ...page, nodes }, id: n.id };
}

export const moveNodes = (page, ids, dx, dy) => ({ ...page, nodes: page.nodes.map((n) => (ids.includes(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n)) });

export const resizeNode = (page, id, w, h) => ({ ...page, nodes: page.nodes.map((n) => (n.id === id ? { ...n, w: clamp(Math.round(w), 40, 2000), h: clamp(Math.round(h), 24, 2000) } : n)) });

export const setText = (page, id, text) => ({ ...page, nodes: page.nodes.map((n) => (n.id === id ? { ...n, text: String(text).slice(0, 2000) } : n)), edges: page.edges.map((e) => (e.id === id ? { ...e, label: String(text).slice(0, 120) } : e)) });

/** Arrow from one node to another; a repeat of the same arrow is not added twice. */
export function connect(page, from, to) {
  if (from === to || !page.nodes.some((n) => n.id === from) || !page.nodes.some((n) => n.id === to)) return { page, id: null };
  const same = page.edges.find((e) => e.from === from && e.to === to);
  if (same) return { page, id: same.id };
  const e = { id: uid('e'), from, to, label: '', dashed: false };
  return { page: { ...page, edges: [...page.edges, e] }, id: e.id };
}

export const toggleDashed = (page, id) => ({ ...page, edges: page.edges.map((e) => (e.id === id ? { ...e, dashed: !e.dashed } : e)) });

/** Remove nodes and edges by id; arrows to a removed node go too. */
export function removeItems(page, ids) {
  const gone = new Set(ids);
  const nodes = page.nodes.filter((n) => !gone.has(n.id));
  const keep = new Set(nodes.map((n) => n.id));
  return { ...page, nodes, edges: page.edges.filter((e) => !gone.has(e.id) && keep.has(e.from) && keep.has(e.to)) };
}

/** Copies of the selected nodes (and the arrows between them), shifted so they do not cover the originals. */
export function duplicate(page, ids) {
  const map = new Map();
  const copies = page.nodes.filter((n) => ids.includes(n.id)).map((n) => {
    const c = { ...n, id: uid('n'), x: n.x + 24, y: n.y + 24 };
    map.set(n.id, c.id);
    return c;
  });
  const edges = page.edges.filter((e) => map.has(e.from) && map.has(e.to)).map((e) => ({ ...e, id: uid('e'), from: map.get(e.from), to: map.get(e.to) }));
  return { page: { ...page, nodes: [...page.nodes, ...copies], edges: [...page.edges, ...edges] }, ids: copies.map((c) => c.id) };
}

/** Where an arrow leaves a box towards a point: the box edge on the line between their centres. */
export function edgePoint(n, tx, ty) {
  const cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const s = Math.min(Math.abs(n.w / 2 / (dx || 1e-9)), Math.abs(n.h / 2 / (dy || 1e-9)));
  return { x: cx + dx * s, y: cy + dy * s };
}

/** The page as plain text (to think with, or to hand Claude): components, zones, flows and notes. */
export function pageText(page) {
  const name = (id) => {
    const n = page.nodes.find((x) => x.id === id);
    return n ? n.text.split('\n')[0] || KINDS[n.kind].label : '?';
  };
  const parts = [`Design: ${page.title}`];
  const comps = page.nodes.filter((n) => !['note', 'text', 'zone'].includes(n.kind));
  if (comps.length) parts.push('Components:', ...comps.map((n) => `- ${n.text.split('\n')[0] || KINDS[n.kind].label} (${KINDS[n.kind].label.toLowerCase()})`));
  const zones = page.nodes.filter((n) => n.kind === 'zone');
  if (zones.length) parts.push('Zones:', ...zones.map((z) => `- ${z.text || 'Zone'}: ${comps.filter((c) => c.x >= z.x && c.y >= z.y && c.x + c.w <= z.x + z.w && c.y + c.h <= z.y + z.h).map((c) => name(c.id)).join(', ') || 'empty'}`));
  if (page.edges.length) parts.push('Flows:', ...page.edges.map((e) => `- ${name(e.from)} ${e.dashed ? '-->' : '->'} ${name(e.to)}${e.label ? ` : ${e.label}` : ''}${e.dashed ? ' (async)' : ''}`));
  const notes = page.nodes.filter((n) => (n.kind === 'note' || n.kind === 'text') && n.text.trim());
  if (notes.length) parts.push('Notes:', ...notes.map((n) => `- ${n.text.trim().replace(/\n+/g, ' / ')}`));
  return parts.join('\n');
}

/** Undo/redo over whole-page snapshots (pages are small). */
export function history(limit = 100) {
  let past = [];
  let future = [];
  return {
    push(page) {
      past = [...past, page].slice(-limit);
      future = [];
    },
    undo(page) {
      if (!past.length) return null;
      future = [page, ...future];
      const prev = past[past.length - 1];
      past = past.slice(0, -1);
      return prev;
    },
    redo(page) {
      if (!future.length) return null;
      past = [...past, page];
      const [next, ...rest] = future;
      future = rest;
      return next;
    },
    clear() {
      past = [];
      future = [];
    },
  };
}

/** Backup restore: pages from both sides; for the same page the newer edit wins. */
export function mergeBoards(current, incoming) {
  const a = normalizeBoards(current);
  const b = normalizeBoards(incoming);
  const pages = { ...a.pages };
  for (const [id, p] of Object.entries(b.pages)) if (!pages[id] || p.updatedAt > pages[id].updatedAt) pages[id] = p;
  return normalizeBoards({ pages, order: [...new Set([...a.order, ...b.order])], current: a.current ?? b.current });
}

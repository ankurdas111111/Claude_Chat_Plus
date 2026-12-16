import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../../src/prep/board.js';

test('add, connect, label, move and remove keep the page consistent', () => {
  let p = B.emptyPage('URL shortener');
  let r = B.addNode(p, 'client', 100, 100);
  p = r.page;
  const c = r.id;
  r = B.addNode(p, 'service', 400, 100);
  p = r.page;
  const s = r.id;
  r = B.connect(p, c, s);
  p = B.setText(r.page, r.id, 'HTTPS');
  assert.equal(B.connect(p, c, s).page.edges.length, 1, 'same arrow once');
  assert.equal(B.connect(p, c, c).id, null, 'no arrow to itself');
  p = B.moveNodes(p, [c], 10, -5);
  assert.deepEqual([p.nodes[0].x, p.nodes[0].y], [50, 69]);
  p = B.removeItems(p, [s]);
  assert.equal(p.edges.length, 0, 'arrows to a removed node go too');
});

test('zones go behind; duplicate copies selected nodes and the arrows between them', () => {
  let p = B.emptyPage();
  p = B.addNode(p, 'service', 0, 0).page;
  p = B.addNode(p, 'zone', 0, 0).page;
  assert.equal(p.nodes[0].kind, 'zone');
  const ids = p.nodes.map((n) => n.id);
  const r = B.addNode(p, "db", 300, 0);
  p = B.connect(r.page, ids[1], r.id).page;
  const d = B.duplicate(p, [ids[1], r.id]);
  assert.equal(d.ids.length, 2);
  assert.equal(d.page.edges.length, 2);
});

test('the page as text lists components, zones, flows (async dashed) and notes', () => {
  let p = B.emptyPage('Chat app');
  const a = B.addNode(p, 'client', 100, 100);
  const b = B.addNode(a.page, 'queue', 400, 100, 'Kafka');
  const e = B.connect(b.page, a.id, b.id);
  p = B.toggleDashed(B.setText(e.page, e.id, 'messages'), e.id);
  const n = B.addNode(p, 'note', 0, 300);
  p = B.setText(n.page, n.id, 'Fan-out on write\nfor small groups');
  const t = B.pageText(p);
  assert.match(t, /Design: Chat app/);
  assert.match(t, /Kafka \(queue\)/);
  assert.match(t, /Client --> Kafka : messages \(async\)/);
  assert.match(t, /Fan-out on write \/ for small groups/);
});

test('arrows leave a box on its edge towards the target', () => {
  const n = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepEqual(B.edgePoint(n, 500, 25), { x: 100, y: 25 });
  assert.deepEqual(B.edgePoint(n, 50, -500), { x: 50, y: 0 });
});

test('undo and redo walk page snapshots', () => {
  const h = B.history();
  const p0 = B.emptyPage();
  h.push(p0);
  const p1 = B.addNode(p0, 'cdn', 0, 0).page;
  assert.equal(h.undo(p1), p0);
  assert.equal(h.redo(p0), p1);
  assert.equal(h.redo(p1), null);
});

test('stored boards are cleaned; a backup merge keeps both sides, newer page wins', () => {
  const p = { ...B.addNode(B.emptyPage('A'), 'db', 0, 0).page, updatedAt: 5 };
  const bad = { pages: { [p.id]: { ...p, nodes: [...p.nodes, { id: 'x', kind: 'rocket' }], edges: [{ id: 'e', from: 'x', to: 'y' }] } }, order: [], current: 'nope' };
  const n = B.normalizeBoards(bad);
  assert.equal(n.pages[p.id].nodes.length, 1);
  assert.equal(n.pages[p.id].edges.length, 0);
  assert.equal(n.current, p.id);
  const q = { ...B.emptyPage('B'), updatedAt: 9 };
  const m = B.mergeBoards({ pages: { [p.id]: p } }, { pages: { [q.id]: q, [p.id]: { ...p, title: 'old', updatedAt: 1 } } });
  assert.equal(Object.keys(m.pages).length, 2);
  assert.equal(m.pages[p.id].title, 'A');
});

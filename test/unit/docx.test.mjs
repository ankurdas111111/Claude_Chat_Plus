import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { buildDocx, xmlText, xmlAttr, imageSize, imageEmu, decodeDataUrl } from '../../src/prep/docx.js';
import { newNote } from '../../src/prep/notes.js';
import { readZip } from './zip-reader.mjs';
import { assertWellFormed } from './xml-check.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b) => (b.reduce((c, x) => crcTable[(c ^ x) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A real PNG (solid colour) as a data URL. */
function png(w, h) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 200)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  const file = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${file.toString('base64')}`;
}
/** A JPEG header with a size (enough for the size reader). */
const jpeg = (w, h) => `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0, 0xff, 0xd9]).toString('base64')}`;

const MD = [
  '# Heap basics',
  'A **min-heap** keeps the smallest item at the root; `offer` is O(log n).',
  '## Steps',
  '1. Add at the end',
  '2. Sift up',
  '   - compare with parent',
  '- plain bullet',
  '> Remember: *heap* is not sorted.',
  '```java',
  'PriorityQueue<Integer> q = new PriorityQueue<>();',
  '  q.add(1);',
  '```',
  '| Op | Cost |',
  '|---|--:|',
  '| push | O(log n) |',
  '',
  '![Shot](ccp-img:i1)',
  '![Photo](ccp-img:i2)',
  '![Tiny](ccp-img:i3)',
  '![Gone](ccp-img:nope)',
  '[docs](https://example.com/a?b=1&c=2)',
].join('\n');

function build(opts = {}) {
  const notes = [
    newNote({ id: 'b', title: 'Second <note> & "more"', md: 'later', now: new Date(2026, 5, 2).getTime() }),
    newNote({ id: 'a', title: 'Heap basics', md: MD, now: new Date(2026, 5, 1).getTime() }),
  ];
  const images = { i1: png(3000, 1000), i2: jpeg(400, 800), i3: png(100, 50) };
  const out = buildDocx({ notes, images, now: Date.UTC(2026, 11, 12), ...opts });
  const files = Object.fromEntries(readZip(out).map((f) => [f.name, f.data]));
  const text = (n) => new TextDecoder().decode(files[n]);
  return { out, files, text };
}

test('the package: parts, content types, every XML part well formed', () => {
  const { files, text } = build();
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml']) assert.ok(files[n], n);
  assert.equal(Object.keys(files)[0], '[Content_Types].xml');
  const types = text('[Content_Types].xml');
  assert.match(types, /Extension="png" ContentType="image\/png"/);
  assert.match(types, /Extension="jpeg" ContentType="image\/jpeg"/);
  for (const n of Object.keys(files)) if (/\.(xml|rels)$/.test(n)) assertWellFormed(text(n), n);
});

test('every r:embed and r:id has a relationship whose target exists', () => {
  const { files, text } = build();
  const doc = text('word/document.xml');
  const rels = new Map([...text('word/_rels/document.xml.rels').matchAll(/<Relationship Id="([^"]+)" Type="[^"]+\/(\w+)" Target="([^"]+)"/g)].map((m) => [m[1], { type: m[2], target: m[3] }]));
  const embeds = [...doc.matchAll(/r:embed="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(embeds.length, 3);
  for (const id of embeds) {
    assert.equal(rels.get(id)?.type, 'image', id);
    assert.ok(files[`word/${rels.get(id).target}`], `media ${rels.get(id).target}`);
  }
  for (const m of doc.matchAll(/r:id="([^"]+)"/g)) assert.equal(rels.get(m[1])?.type, 'hyperlink');
  assert.match(text('word/_rels/document.xml.rels'), /Target="https:\/\/example.com\/a\?b=1&amp;c=2" TargetMode="External"/);
  assert.deepEqual(Object.keys(files).filter((n) => n.startsWith('word/media/')).sort(), ['word/media/image1.png', 'word/media/image2.jpeg', 'word/media/image3.png']);
  assert.deepEqual([...files['word/media/image1.png'].subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});

test('images are at most 6 in wide, keep their aspect, and are never enlarged', () => {
  const { text } = build();
  const sizes = [...text('word/document.xml').matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(sizes.length, 3);
  assert.deepEqual(sizes[0], [5486400, 1828800]); // 3000x1000 px -> 6 in x 2 in
  assert.ok(Math.abs(sizes[1][0] / sizes[1][1] - 0.5) < 0.001 && sizes[1][1] <= 8.5 * 914400); // 400x800: tall, limited by height
  assert.deepEqual(sizes[2], [100 * 9525, 50 * 9525]); // small stays small
  for (const [cx] of sizes) assert.ok(cx <= 6 * 914400);
  assert.match(text('word/document.xml'), /\[image not available: Gone\]/);
});

test('structure: title page, one Heading1 per note oldest first with its date, H2/H3, lists, code, quote, table', () => {
  const { text } = build();
  const doc = text('word/document.xml');
  assert.match(doc, /<w:pStyle w:val="Title"\/>.*?Learning notes/);
  assert.match(doc, /2 notes · 1 Jun 2026 to 2 Jun 2026/);
  const h1 = [...doc.matchAll(/<w:pStyle w:val="Heading1"\/>.*?<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
  assert.deepEqual(h1, ['Heap basics', 'Second &lt;note&gt; &amp; "more"']);
  assert.equal([...doc.matchAll(/<w:pageBreakBefore\/>/g)].length, 2);
  assert.match(doc, /<w:pStyle w:val="NoteDate"\/>.*?1 Jun 2026/);
  assert.match(doc, /<w:pStyle w:val="Heading2"\/>.*?Heap basics/); // # inside a note -> Heading 2
  assert.match(doc, /<w:pStyle w:val="Heading3"\/>.*?Steps/); // ## -> Heading 3
  assert.match(doc, /<w:rStyle w:val="InlineCode"\/>/);
  assert.match(doc, /<w:b\/><\/w:rPr><w:t xml:space="preserve">min-heap/);
  assert.match(doc, /<w:pStyle w:val="Quote"\/>/);
  assert.equal([...doc.matchAll(/<w:pStyle w:val="Code"\/>/g)].length, 2);
  assert.match(doc, /<w:tbl>.*<w:tblHeader\/>.*<\/w:tbl>/);
  assert.match(doc, /<w:jc w:val="right"\/>/);
});

test('lists use real numbering: bullets, a numbered list restarting at its own number, nested levels', () => {
  const { text } = build();
  const doc = text('word/document.xml');
  const num = text('word/numbering.xml');
  assert.match(num, /<w:numFmt w:val="bullet"\/>/);
  assert.match(num, /<w:numFmt w:val="decimal"\/>/);
  const used = new Set([...doc.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((m) => m[1]));
  for (const id of used) assert.match(num, new RegExp(`<w:num w:numId="${id}">`));
  assert.match(doc, /<w:ilvl w:val="1"\/><w:numId w:val="1"\/>/); // a nested bullet under the numbered list
  assert.match(doc, /<w:ilvl w:val="0"\/><w:numId w:val="1"\/>/); // the plain bullet
  const two = buildDocx({ notes: [newNote({ id: 'x', md: '1. a\n\ntext\n\n5. b' })] });
  assert.match(new TextDecoder().decode(readZip(two).find((f) => f.name === 'word/numbering.xml').data), /<w:num w:numId="3">.*<w:startOverride w:val="5"\/>/);
});

test('text is XML-escaped and characters XML 1.0 forbids are removed', () => {
  assert.equal(xmlText('a<b>&"\u0000\u0001\u000B￾\uD800x\u{1F600}'), 'a&lt;b&gt;&amp;"x\u{1F600}');
  assert.equal(xmlAttr('say "hi"\n'), 'say &quot;hi&quot; ');
  const { files } = build({ notes: [newNote({ id: 'n', title: 'T\u0001\uD800', md: 'x \u0000 <script>&amp;</script> \u001f' })], images: {} });
  const doc = new TextDecoder().decode(files['word/document.xml']);
  assertWellFormed(doc, 'document.xml');
  assert.match(doc, /&lt;script&gt;&amp;amp;&lt;\/script&gt;/);
});

test('a single note without a title page, and an empty notebook, still make a valid file', () => {
  const one = buildDocx({ notes: [newNote({ id: 'n', title: 'Solo', md: 'hi' })], titlePage: false });
  const doc = new TextDecoder().decode(readZip(one).find((f) => f.name === 'word/document.xml').data);
  assert.ok(!/w:val="Title"/.test(doc) && !/pageBreakBefore/.test(doc));
  assertWellFormed(doc);
  const none = readZip(buildDocx({ notes: [] }));
  assertWellFormed(new TextDecoder().decode(none.find((f) => f.name === 'word/document.xml').data));
  const blank = new TextDecoder().decode(readZip(buildDocx({ notes: [newNote({ id: 'e' })] })).find((f) => f.name === 'word/document.xml').data);
  assert.match(blank, /This note is empty\./);
});

test('image helpers', () => {
  assert.deepEqual(imageSize(decodeDataUrl(png(7, 5)).bytes), { w: 7, h: 5 });
  assert.deepEqual(imageSize(decodeDataUrl(jpeg(640, 480)).bytes), { w: 640, h: 480 });
  assert.equal(imageSize(Uint8Array.from([1, 2, 3])), null);
  assert.equal(decodeDataUrl('data:image/svg+xml;base64,AAAA'), null);
  assert.equal(decodeDataUrl('data:image/png;base64,@@@'), null);
  assert.deepEqual(imageEmu(1000, 500, 4 * 914400), { cx: 3657600, cy: 1828800 });
});

test('consecutive plain lines stay in one paragraph with one line break each, like the Read view', () => {
  const notes = [newNote({ id: 'p', title: 'Lines', md: 'int a = 1;\nint b = 2;\n\nnext para', now: 0 })];
  const doc = new TextDecoder().decode(readZip(buildDocx({ notes, images: {}, now: 0 })).find((f) => f.name === 'word/document.xml').data);
  assert.match(doc, /<w:t xml:space="preserve">int a = 1;<\/w:t><w:br\/><w:t xml:space="preserve">int b = 2;<\/w:t>/);
});

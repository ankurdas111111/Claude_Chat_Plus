// Notes -> .docx (OOXML in a STORE zip), no dependencies. Pure (test/unit/docx.test.mjs).
//
// Opens in Word, Pages, Google Docs and LibreOffice: real heading, list, code, quote and table styles, images as
// inline drawings (at most 6 in wide, aspect kept), one page per note. Text goes through xmlText(): XML-escaped,
// with the characters XML 1.0 forbids removed.
import { zip } from './zip.js';
import { parseMarkdown } from './note-format.js';
import { displayTitle, formatNoteDate, exportOrder } from './notes.js';

const EMU_PER_PX = 9525; // 96 dpi
const MAX_W = 6 * 914400; // 6 in
const MAX_H = 8.5 * 914400; // leaves room for the heading on an A4 page
const TEXT_W = 9026; // A4 with 1 in margins, in twips

// Everything outside the XML 1.0 Char production (lone surrogates included).
// eslint-disable-next-line no-control-regex -- tab, line feed and carriage return are the allowed controls
const INVALID = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

/** Text safe inside an XML element. @param {unknown} s */
export const xmlText = (s) => String(s ?? '').replace(INVALID, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Text safe inside a double-quoted attribute. */
export const xmlAttr = (s) => xmlText(s).replace(/"/g, '&quot;').replace(/[\t\n\r]/g, ' ');

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// ---------- images ----------

/** png/jpeg data URL -> { mime, bytes }, or null. @param {unknown} url */
export function decodeDataUrl(url) {
  if (typeof url !== 'string') return null;
  const comma = url.indexOf(',');
  const head = /^data:image\/(png|jpeg|jpg);base64$/.exec(url.slice(0, comma));
  if (!head) return null;
  try {
    const bin = atob(url.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return { mime: head[1] === 'png' ? 'image/png' : 'image/jpeg', bytes };
  } catch {
    return null;
  }
}

/** Pixel size read from the file header, or null when it is not a png/jpeg. @param {Uint8Array} b */
export function imageSize(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { w: v.getUint32(16), h: v.getUint32(20) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i += 1;
        continue;
      }
      const m = b[i + 1];
      if (m === 0xff) {
        i += 1;
        continue;
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2;
        continue;
      }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

/** EMU size for a picture of w x h px: at most `maxW` wide and 8.5 in tall, aspect kept, never enlarged. */
export function imageEmu(w, h, maxW = MAX_W) {
  const scale = Math.min(1, maxW / (w * EMU_PER_PX), MAX_H / (h * EMU_PER_PX));
  return { cx: Math.max(1, Math.round(w * EMU_PER_PX * scale)), cy: Math.max(1, Math.round(h * EMU_PER_PX * scale)) };
}

// ---------- document parts ----------

/** The state of one build: relationships, media, ids. */
function newCtx(images) {
  return {
    images,
    rels: /** @type {string[]} */ ([]),
    media: /** @type {Map<string, any>} */ (new Map()),
    links: /** @type {Map<string, string>} */ (new Map()),
    nextRel: 3, // rId1 styles, rId2 numbering
    nextDoc: 1,
    nextBookmark: 1,
    orderedNums: /** @type {number[]} */ ([]), // start number of each ordered-list instance (numId = index + 2)
  };
}

/** @typedef {ReturnType<typeof newCtx>} Ctx */

function mediaFor(ctx, id) {
  if (ctx.media.has(id)) return ctx.media.get(id);
  const img = decodeDataUrl(ctx.images?.[id]);
  const size = img && imageSize(img.bytes);
  let entry = null;
  if (img && size && size.w > 0 && size.h > 0) {
    const ext = img.mime === 'image/png' ? 'png' : 'jpeg';
    const rId = `rId${ctx.nextRel++}`;
    entry = { rId, name: `image${ctx.media.size + 1}.${ext}`, bytes: img.bytes, ...size };
    ctx.rels.push(`<Relationship Id="${rId}" Type="${REL}/image" Target="media/${entry.name}"/>`);
  }
  ctx.media.set(id, entry);
  return entry;
}

function linkId(ctx, href) {
  if (!ctx.links.has(href)) {
    const rId = `rId${ctx.nextRel++}`;
    ctx.links.set(href, rId);
    ctx.rels.push(`<Relationship Id="${rId}" Type="${REL}/hyperlink" Target="${xmlAttr(href)}" TargetMode="External"/>`);
  }
  return ctx.links.get(href);
}

const t = (s) => `<w:t xml:space="preserve">${xmlText(s)}</w:t>`;

/** Text with line breaks and tabs as Word wants them. */
function textParts(s) {
  return String(s)
    .split(/(\n|\t)/)
    .map((x) => (x === '\n' ? '<w:br/>' : x === '\t' ? '<w:tab/>' : x ? t(x) : ''))
    .join('');
}

function pictureRun(ctx, run, maxW) {
  const m = mediaFor(ctx, run.img);
  if (!m) return `<w:r><w:rPr><w:i/></w:rPr>${t(`[image not available: ${run.alt}]`)}</w:r>`;
  const { cx, cy } = imageEmu(m.w, m.h, maxW);
  const id = ctx.nextDoc++;
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${id}" name="Picture ${id}" descr="${xmlAttr(run.alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${m.name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${m.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  );
}

/** @param {import('./note-format.js').Run[]} runs @param {Ctx} ctx @param {{ bold?: boolean, maxW?: number }} [o] */
function runsXml(runs, ctx, { bold = false, maxW = MAX_W } = {}) {
  return runs
    .map((r) => {
      if ('img' in r) return pictureRun(ctx, r, maxW);
      const href = r.href && /^(https?:|mailto:)/.test(r.href) ? r.href : '';
      const pr = (href ? '<w:rStyle w:val="Hyperlink"/>' : r.code ? '<w:rStyle w:val="InlineCode"/>' : '') + (r.b || bold ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '');
      const run = `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${textParts(r.text)}</w:r>`;
      return href ? `<w:hyperlink r:id="${linkId(ctx, href)}" w:history="1">${run}</w:hyperlink>` : run;
    })
    .join('');
}

/** @param {string} inner @param {{ style?: string, keepNext?: boolean, pageBreakBefore?: boolean, num?: { id: number, lvl: number }, jc?: string, after?: number }} [o] */
function para(inner, { style, keepNext, pageBreakBefore, num, jc, after } = {}) {
  const pr =
    (style ? `<w:pStyle w:val="${style}"/>` : '') +
    (keepNext ? '<w:keepNext/>' : '') +
    (pageBreakBefore ? '<w:pageBreakBefore/>' : '') +
    (num ? `<w:numPr><w:ilvl w:val="${num.lvl}"/><w:numId w:val="${num.id}"/></w:numPr>` : '') +
    (after ? `<w:spacing w:after="${after}"/>` : '') +
    (jc ? `<w:jc w:val="${jc}"/>` : '');
  return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${inner}</w:p>`;
}

/** @param {import('./note-format.js').Block} b @param {Ctx} ctx @param {{ quote?: boolean }} [o] */
function blockXml(b, ctx, { quote = false } = {}) {
  switch (b.type) {
    case 'heading':
      // Inside a note the note's own title is Heading 1, so # and ## become Heading 2, deeper ones Heading 3.
      return para(runsXml(b.runs, ctx), { style: `Heading${Math.min(b.level + 1, 3)}` });
    case 'para':
      return para(runsXml(b.runs, ctx), { style: quote ? 'Quote' : undefined });
    case 'list': {
      let orderedId = 0;
      return b.items
        .map((it, k) => {
          let id = 1; // numId 1 = bullets
          if (it.ordered) {
            if (!orderedId) {
              ctx.orderedNums.push(it.num || 1);
              orderedId = ctx.orderedNums.length + 1;
            }
            id = orderedId;
          }
          return para(runsXml(it.runs, ctx), { style: 'ListParagraph', num: { id, lvl: it.depth }, after: k === b.items.length - 1 ? 160 : undefined }); // air after the list
        })
        .join('');
    }
    case 'code': {
      const lines = b.text.replace(/\t/g, '    ').split('\n');
      return lines.map((l, k) => para(l ? `<w:r>${t(l)}</w:r>` : '', { style: 'Code', after: k === lines.length - 1 ? 160 : undefined })).join('');
    }
    case 'quote':
      return b.blocks.map((c) => blockXml(c, ctx, { quote: true })).join('');
    case 'hr':
      return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr></w:pPr></w:p>';
    case 'table': {
      const cols = Math.max(1, b.header.length);
      const w = Math.floor(TEXT_W / cols);
      const cell = (runs, i, head) =>
        `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}</w:tcPr>` +
        para(runsXml(runs, ctx, { bold: head, maxW: w * 635 }), { style: 'TableText', jc: b.align[i] && b.align[i] !== 'left' ? b.align[i] : undefined }) +
        '</w:tc>';
      const row = (cs, head) => `<w:tr>${head ? '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cs.map((c, i) => cell(c, i, head)).join('')}</w:tr>`;
      return (
        `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${TEXT_W}" w:type="dxa"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
        `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
        row(b.header, true) +
        b.rows.map((r) => row(r, false)).join('') +
        '</w:tbl><w:p/>'
      );
    }
    default:
      return '';
  }
}

// ---------- fixed parts ----------

const font = (f) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>`;
const pStyle = (id, name, { basedOn = 'Normal', next = '', pPr = '', rPr = '', q = true } = {}) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${basedOn}"/>${next ? `<w:next w:val="${next}"/>` : ''}${q ? '<w:qFormat/>' : ''}${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}</w:style>`;
const heading = (n, sz, before) =>
  pStyle(`Heading${n}`, `heading ${n}`, { next: 'Normal', pPr: `<w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/>`, rPr: `<w:b/><w:color w:val="1F3864"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` });

const STYLES =
  `${XML}<w:styles ${NS}>` +
  `<w:docDefaults><w:rPrDefault><w:rPr>${font('Calibri')}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>' +
  '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
  '<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/></w:style>' +
  pStyle('Title', 'Title', { next: 'Normal', pPr: '<w:spacing w:before="2400" w:after="160"/>', rPr: '<w:b/><w:color w:val="1F3864"/><w:sz w:val="64"/><w:szCs w:val="64"/>' }) +
  pStyle('Subtitle', 'Subtitle', { next: 'Normal', pPr: '<w:spacing w:after="480"/>', rPr: '<w:color w:val="595959"/><w:sz w:val="28"/><w:szCs w:val="28"/>' }) +
  heading(1, 36, 240) +
  heading(2, 30, 280) +
  heading(3, 26, 200) +
  pStyle('NoteDate', 'Note Date', { next: 'Normal', pPr: '<w:spacing w:after="240"/>', rPr: '<w:color w:val="6B6B6B"/><w:sz w:val="20"/><w:szCs w:val="20"/>' }) +
  pStyle('ContentsHeading', 'Contents Heading', { next: 'Normal', pPr: '<w:keepNext/><w:spacing w:before="360" w:after="120"/>', rPr: '<w:b/><w:sz w:val="28"/><w:szCs w:val="28"/>' }) +
  pStyle('ContentsEntry', 'Contents Entry', { pPr: `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT_W}"/></w:tabs><w:spacing w:after="60"/>` }) +
  pStyle('ListParagraph', 'List Paragraph', { pPr: '<w:spacing w:after="60"/><w:ind w:left="720"/>' }) +
  pStyle('Code', 'Code', {
    pPr: '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="BFBFBF"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="200" w:right="120"/>',
    rPr: `${font('Courier New')}<w:sz w:val="19"/><w:szCs w:val="19"/>`,
  }) +
  pStyle('Quote', 'Quote', { next: 'Normal', pPr: '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="A0A0A0"/></w:pBdr><w:ind w:left="400"/>', rPr: '<w:i/><w:color w:val="595959"/>' }) +
  pStyle('TableText', 'Table Text', { pPr: '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>', q: false }) +
  `<w:style w:type="character" w:styleId="InlineCode"><w:name w:val="Inline Code"/><w:basedOn w:val="DefaultParagraphFont"/><w:qFormat/><w:rPr>${font('Courier New')}<w:sz w:val="20"/><w:szCs w:val="20"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:rPr></w:style>` +
  '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>' +
  '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>' +
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('') +
  '</w:tblBorders></w:tblPr></w:style></w:styles>';

const bulletLvl = (i, ch) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${ch}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + 360 * i}" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:hint="default"/></w:rPr></w:lvl>`;
const decimalLvl = (i, fmt) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="%${i + 1}."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + 360 * i}" w:hanging="360"/></w:pPr></w:lvl>`;

/** numId 1 = bullets; numId n >= 2 = one numbered list that starts at `starts[n - 2]`. */
function numberingXml(starts) {
  return (
    `${XML}<w:numbering ${NS}>` +
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${bulletLvl(0, '•')}${bulletLvl(1, '◦')}${bulletLvl(2, '▪')}</w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${decimalLvl(0, 'decimal')}${decimalLvl(1, 'lowerLetter')}${decimalLvl(2, 'lowerRoman')}</w:abstractNum>` +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    starts.map((s, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${Math.max(1, s)}"/></w:lvlOverride><w:lvlOverride w:ilvl="1"><w:startOverride w:val="1"/></w:lvlOverride><w:lvlOverride w:ilvl="2"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('') +
    '</w:numbering>'
  );
}

const isoDate = (d) => d.toISOString().replace(/\.\d+Z$/, 'Z');

/**
 * @param {{ title?: string, notes: import('./notes.js').Note[], images?: Record<string, string>, now?: number, titlePage?: boolean }} o
 * `images`: { [imgId]: data URL }. `titlePage` (default true): a title page with the date range and contents.
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function buildDocx({ title = 'Learning notes', notes, images = {}, now = Date.now(), titlePage = true }) {
  const ctx = newCtx(images);
  const list = exportOrder(notes);
  const body = [];
  if (titlePage) {
    const first = list[0];
    const last = list[list.length - 1];
    const range = first ? (formatNoteDate(first.createdAt) === formatNoteDate(last.updatedAt) ? formatNoteDate(first.createdAt) : `${formatNoteDate(first.createdAt)} to ${formatNoteDate(last.updatedAt)}`) : '';
    body.push(para(`<w:r>${t(title)}</w:r>`, { style: 'Title' }));
    body.push(para(`<w:r>${t(`${list.length} note${list.length === 1 ? '' : 's'}${range ? ` · ${range}` : ''}`)}</w:r>`, { style: 'Subtitle' }));
    body.push(para(`<w:r>${t('Contents')}</w:r>`, { style: 'ContentsHeading' }));
    list.forEach((n, i) => body.push(para(`<w:hyperlink w:anchor="note_${i + 1}" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>${t(`${i + 1}. ${displayTitle(n)}`)}</w:r></w:hyperlink><w:r><w:tab/>${t(formatNoteDate(n.createdAt))}</w:r>`, { style: 'ContentsEntry' })));
  }
  list.forEach((n, i) => {
    const bm = ctx.nextBookmark++;
    const name = displayTitle(n);
    body.push(para(`<w:bookmarkStart w:id="${bm}" w:name="note_${i + 1}"/><w:r>${t(name)}</w:r><w:bookmarkEnd w:id="${bm}"/>`, { style: 'Heading1', pageBreakBefore: titlePage || i > 0 }));
    const made = formatNoteDate(n.createdAt);
    const edited = formatNoteDate(n.updatedAt);
    body.push(para(`<w:r>${t(`${made}${edited && edited !== made ? ` · edited ${edited}` : ''}`)}</w:r>`, { style: 'NoteDate' }));
    const blocks = parseMarkdown(n.md);
    if (!blocks.length) body.push(para(`<w:r><w:rPr><w:i/></w:rPr>${t('This note is empty.')}</w:r>`));
    for (const b of blocks) body.push(blockXml(b, ctx));
  });
  const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  const doc = `${XML}<w:document ${NS}><w:body>${body.join('')}${sect}</w:body></w:document>`;
  const rels = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/>${ctx.rels.join('')}</Relationships>`;
  const when = isoDate(new Date(now));
  const core = `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(titlePage ? title : displayTitle(list[0] ?? { title, md: '' }))}</dc:title><dc:creator>Claude Chat Plus</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified></cp:coreProperties>`;
  const types =
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  const rootRels = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const files = [
    { name: '[Content_Types].xml', data: types },
    { name: '_rels/.rels', data: rootRels },
    { name: 'docProps/core.xml', data: core },
    { name: 'word/document.xml', data: doc },
    { name: 'word/styles.xml', data: STYLES },
    { name: 'word/numbering.xml', data: numberingXml(ctx.orderedNums) },
    { name: 'word/_rels/document.xml.rels', data: rels },
    ...[...ctx.media.values()].filter(Boolean).map((m) => ({ name: `word/media/${m.name}`, data: m.bytes })),
  ];
  return zip(files, { now: new Date(now) });
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

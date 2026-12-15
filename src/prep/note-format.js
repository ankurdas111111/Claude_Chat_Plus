// Markdown -> blocks for the Notes tab. One parser feeds the Read view and the .docx writer, so they cannot drift
// apart. Pure (test/unit/note-format.test.mjs). Covers what pasted Claude replies contain: headings, paragraphs,
// bullet/numbered lists, fenced code, quotes, pipe tables, bold/italic/inline code/links, and image tokens.
//
// Image token: ![alt](ccp-img:<id>); the data lives under the storage key ccpNoteImg:<id> (see notes.js).

/**
 * @typedef {{ text: string, b?: boolean, i?: boolean, code?: boolean, href?: string } | { img: string, alt: string }} Run
 * @typedef {{ depth: number, ordered: boolean, num: number, runs: Run[] }} Item
 * @typedef {{ type: 'heading', level: number, runs: Run[] }
 *   | { type: 'para', runs: Run[] }
 *   | { type: 'list', items: Item[] }
 *   | { type: 'code', lang: string, text: string }
 *   | { type: 'quote', blocks: Block[] }
 *   | { type: 'table', align: string[], header: Run[][], rows: Run[][][] }
 *   | { type: 'hr' }} Block
 */

export const IMG_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const IMG_AT = /!\[([^\]\n]*)\]\(ccp-img:([A-Za-z0-9_-]{1,64})\)/y;
const LINK_AT = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/y;

const cleanAlt = (s) => String(s ?? '').replace(/[[\]()!\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Pasted image';

/** The markdown for one stored image. */
export const imageToken = (id, alt = 'Pasted image') => `![${cleanAlt(alt)}](ccp-img:${id})`;

/** Image ids used by a note's text, first use first, once each. @param {string} md */
export function imageIds(md) {
  const ids = new Set();
  for (const m of String(md ?? '').matchAll(/!\[[^\]\n]*\]\(ccp-img:([A-Za-z0-9_-]{1,64})\)/g)) ids.add(m[1]);
  return [...ids];
}

// ---------- inline ----------

const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c) => c === undefined || /\s/.test(c);

/** Index of the closing `marker` for an opener ending at `from` (not escaped, content not edged by spaces), or -1. */
function findClose(s, marker, from) {
  for (let j = s.indexOf(marker, from); j !== -1; j = s.indexOf(marker, j + 1)) {
    if (s[j - 1] === '\\' || j === from || isSpace(s[j - 1])) continue;
    if (marker.length === 1 && (s[j + 1] === marker || s[j - 1] === marker)) continue; // part of ** or __
    if (marker[0] === '_' && isWord(s[j + marker.length])) continue; // snake_case is not emphasis
    return j;
  }
  return -1;
}

/** @returns {Run[]} */
function inline(s, fmt) {
  const out = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ text: buf, ...fmt });
    buf = '';
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && /[\\`*_{}[\]()#+\-.!|~>]/.test(s[i + 1])) {
      buf += s[i + 1];
      i += 2;
      continue;
    }
    if (c === '`') {
      let n = 1;
      while (s[i + n] === '`') n += 1;
      const fence = '`'.repeat(n);
      const end = s.indexOf(fence, i + n);
      if (end > i + n) {
        flush();
        let code = s.slice(i + n, end);
        if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1);
        out.push({ text: code, ...fmt, code: true });
        i = end + n;
        continue;
      }
      buf += fence;
      i += n;
      continue;
    }
    if (c === '!') {
      IMG_AT.lastIndex = i;
      const m = IMG_AT.exec(s);
      if (m) {
        flush();
        out.push({ img: m[2], alt: m[1] || 'Pasted image' });
        i += m[0].length;
        continue;
      }
    }
    if (c === '[') {
      LINK_AT.lastIndex = i;
      const m = LINK_AT.exec(s);
      if (m) {
        flush();
        out.push(...inline(m[1], { ...fmt, href: m[2] }));
        i += m[0].length;
        continue;
      }
    }
    if ((c === '*' || c === '_') && !isSpace(s[i + 1])) {
      const three = s.startsWith(c.repeat(3), i);
      const two = s.startsWith(c.repeat(2), i);
      const n = three ? 3 : two ? 2 : 1;
      const marker = c.repeat(n);
      const openOk = c === '*' || !isWord(s[i - 1]);
      const end = openOk ? findClose(s, marker, i + n) : -1;
      if (end !== -1) {
        flush();
        const style = n === 3 ? { b: true, i: true } : n === 2 ? { b: true } : { i: true };
        out.push(...inline(s.slice(i + n, end), { ...fmt, ...style }));
        i = end + n;
        continue;
      }
    }
    buf += c;
    i += 1;
  }
  flush();
  return out;
}

/** Inline Markdown -> runs, adjacent runs with the same look merged. @param {string} src @returns {Run[]} */
export function parseInline(src) {
  const merged = [];
  for (const r of inline(String(src ?? ''), {})) {
    const last = merged[merged.length - 1];
    if (last && 'text' in last && 'text' in r && !!last.b === !!r.b && !!last.i === !!r.i && !!last.code === !!r.code && last.href === r.href) last.text += r.text;
    else merged.push({ ...r });
  }
  return merged;
}

/** The words of some runs, no markup. @param {Run[]} runs */
export const runsText = (runs) => runs.map((r) => ('text' in r ? r.text : '')).join('');

// ---------- blocks ----------

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const QUOTE = /^ {0,3}>/;
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const indentOf = (s) => s.replace(/\t/g, '    ').length - s.replace(/^[ \t]+/, '').replace(/\t/g, '    ').length;

/** Cells of a table row; `\|` stays inside its cell. */
function cells(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
}

const startsBlock = (line, next) => FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || ITEM.test(line) || isTableStart(line, next);

function isTableStart(line, next) {
  return line.includes('|') && next !== undefined && next.includes('-') && TABLE_SEP.test(next) && cells(next).length === cells(line).length;
}

/** @param {string} md @returns {Block[]} */
export function parseMarkdown(md) {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  /** @type {Block[]} */
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const f = fence[1];
      const body = [];
      i += 1;
      while (i < lines.length && !(lines[i].trim().length >= f.length && [...lines[i].trim()].every((ch) => ch === f[0]))) body.push(lines[i++]);
      i += 1; // the closing fence (or the end of the text)
      blocks.push({ type: 'code', lang: fence[2], text: body.join('\n') });
      continue;
    }
    const head = HEADING.exec(line);
    if (head) {
      blocks.push({ type: 'heading', level: head[1].length, runs: parseInline(head[2]) });
      i += 1;
      continue;
    }
    if (HR.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }
    if (isTableStart(line, lines[i + 1])) {
      const header = cells(line);
      const align = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|') && !FENCE.test(lines[i]) && !QUOTE.test(lines[i])) {
        const row = cells(lines[i]);
        rows.push(header.map((_, k) => parseInline(row[k] ?? '')));
        i += 1;
      }
      blocks.push({ type: 'table', align, header: header.map(parseInline), rows });
      continue;
    }
    if (QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && QUOTE.test(lines[i])) inner.push(lines[i++].replace(/^ {0,3}> ?/, ''));
      blocks.push({ type: 'quote', blocks: parseMarkdown(inner.join('\n')) });
      continue;
    }
    if (ITEM.test(line)) {
      /** @type {Item[]} */
      const items = [];
      const stack = [];
      /** @type {{ item: Item, text: string, indent: number } | null} */
      let cur = null;
      const close = () => {
        if (cur) cur.item.runs = parseInline(cur.text);
        cur = null;
      };
      while (i < lines.length) {
        const l = lines[i];
        const m = ITEM.exec(l);
        if (m && !HR.test(l)) {
          close();
          const indent = indentOf(l);
          while (stack.length && indent < stack[stack.length - 1]) stack.pop();
          if (!stack.length || indent > stack[stack.length - 1]) stack.push(indent);
          const ordered = /\d/.test(m[2]);
          const task = /^\[([ xX])\][ \t]+/.exec(m[3]);
          const item = { depth: Math.min(stack.length - 1, 2), ordered, num: ordered ? parseInt(m[2], 10) : 0, runs: [] };
          items.push(item);
          cur = { item, text: task ? `${task[1] === ' ' ? '☐' : '☑'} ${m[3].slice(task[0].length)}` : m[3], indent };
          i += 1;
        } else if (cur && l.trim() && indentOf(l) > cur.indent && !FENCE.test(l)) {
          cur.text += `\n${l.trim()}`;
          i += 1;
        } else if (!l.trim() && cur && ITEM.test(lines[i + 1] ?? '')) {
          i += 1; // a blank line between items keeps one list
        } else break;
      }
      close();
      blocks.push({ type: 'list', items });
      continue;
    }
    const para = [line.trim()];
    i += 1;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1])) para.push(lines[i++].trim());
    blocks.push({ type: 'para', runs: parseInline(para.join('\n')) });
  }
  return blocks;
}

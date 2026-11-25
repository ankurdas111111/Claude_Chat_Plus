// Inline code questions from the workspace go to a separate "code helper" chat, never the lesson chat.
// This file builds the message sent there and renders Claude's reply for the inline card.
// Pure; unit-tested in test/unit/helper.test.mjs.

/** First characters of every helper message: lets the helper tab recognise its own traffic. */
export const HELPER_MARK = '[Code helper]';

/** chrome.storage key the helper tab streams the reply under; the asking workspace listens for it. */
export const replyKey = (id) => `ccpHelperReply:${id}`;

export const lineRange = (from, to) => (to && to !== from ? `lines ${from}–${to}` : `line ${from}`);

export const ASK_CHIPS = [
  { label: 'Explain', question: 'Explain what this code does, line by line where it matters.' },
  { label: 'Why error?', question: 'Why does this fail or print this, and what is the smallest fix?' },
  { label: 'Improve', question: 'How would a senior Java engineer improve this? Name the change and why.' },
  { label: 'Complexity', question: 'What is the time and space complexity, and why?' },
  { label: 'Hint only', question: 'Give me only a hint toward the problem. Do not give the fixed code.' },
];

const fence = (text, lang = '') => {
  const f = text.includes('```') ? '````' : '```';
  return `${f}${lang}\n${text.replace(/\n+$/, '')}\n${f}`;
};

export function helperMessage({ first, title = 'my lesson', file = '', from, to, code = '', output = '', fileCode = '', question = '', language = 'java' }) {
  const parts = [HELPER_MARK];
  if (first)
    parts.push(
      `This is my code-helper chat for my lesson "${title}". I will send code from my editor (or my program's output) with a question. Answer briefly and only about what I send, in ${language === 'java' ? 'Java' : language}. Don't rewrite my whole program unless I ask.`,
    );
  if (output) {
    parts.push(`My program printed this:\n${fence(output)}`);
    if (fileCode) parts.push(`The open file (${file}):\n${fence(fileCode, language)}`);
  } else if (code) {
    const where = file ? `${file}${from ? `, ${lineRange(from, to)}` : ''}:` : 'My code:';
    parts.push(`${where}\n${fence(code, language)}`);
  }
  parts.push(`Question: ${question.trim() || 'Explain this.'}`);
  return parts.join('\n\n');
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Inline markdown on already-escaped text. */
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}

/**
 * Small, safe Markdown → HTML for Claude's reply. Everything is HTML-escaped first; only the tags made
 * here are produced, so a reply can never inject markup into the workspace.
 */
export function mdToHtml(md) {
  const lines = String(md ?? '').replace(/\r/g, '').split('\n');
  const out = [];
  /** @type {{ tag: string, items: string[] } | null} */
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(esc(para.join(' ')))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(esc(i))}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const f = /^(`{3,})\s*([\w+#-]*)\s*$/.exec(line);
    if (f) {
      flushPara();
      flushList();
      const body = [];
      for (i += 1; i < lines.length && lines[i].trimEnd() !== f[1]; i += 1) body.push(lines[i]);
      out.push(`<pre${f[2] ? ` data-lang="${esc(f[2])}"` : ''}><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    const hd = /^#{1,6}\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (hd) {
      flushPara();
      flushList();
      out.push(`<h4>${inline(esc(hd[1]))}</h4>`);
    } else if (ul || ol) {
      flushPara();
      const tag = ul ? 'ul' : 'ol';
      if (list?.tag !== tag) flushList();
      list ??= { tag, items: [] };
      list.items.push((ul ?? ol)[1]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return out.join('');
}

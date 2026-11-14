// Study helpers: learning lenses for selected text, and exports of what you saved (passages from the chat
// plus the review notebook) as Markdown notes or an Anki deck. Pure; unit-tested in test/unit/study.test.mjs.

/** Ways to look at a selected passage, sent to the doubts chat as the question. */
export const LENSES = [
  { id: 'simpler', label: 'Simpler', question: 'Explain this more simply, in two or three sentences, as if I am new to it.' },
  { id: 'java', label: 'Java example', question: 'Show this in a short, runnable Java example (one class with main) and say what it prints.' },
  { id: 'lld', label: 'LLD angle', question: 'Where does this matter in low-level design? Name the design principle or pattern it relates to and give one class-design example.' },
  { id: 'interview', label: 'Interview Q', question: 'Ask me one interview question that tests this. Do not give the answer until I reply.' },
  { id: 'mistake', label: 'Common mistake', question: 'What is the most common mistake people make with this, and how do I spot it in code?' },
];

const day = (t) => new Date(t).toISOString().slice(0, 10);
const quote = (s) => String(s).trim().split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');

/** passages: saved passages [{ title, snippet, note, at }]; mistakes: review-notebook entries. */
export function studyNotesMarkdown({ passages = [], mistakes = [], at = new Date() }) {
  const out = [`# Study notes`, '', `_Exported ${day(at)} from Claude Chat Plus_`];
  if (!passages.length && !mistakes.length) return `${out.join('\n')}\n\nNothing saved yet. Select text in a chat and press Save, or add mistakes to the review notebook.\n`;
  const byChat = new Map();
  for (const p of passages) {
    const k = p.title || 'Claude conversation';
    if (!byChat.has(k)) byChat.set(k, []);
    byChat.get(k).push(p);
  }
  for (const [title, list] of byChat) {
    out.push('', `## ${title}`);
    for (const p of list) {
      out.push('', quote(p.snippet));
      if (p.note?.trim()) out.push('', `**Note:** ${p.note.trim()}`);
      out.push('', `<sub>Saved ${day(p.at)}</sub>`);
    }
  }
  if (mistakes.length) {
    out.push('', '## Mistakes to remember');
    for (const m of mistakes) {
      out.push('', `### ${m.title}`);
      if (m.topic) out.push('', `_Topic: ${m.topic}_`);
      if (m.what) out.push('', `**What I did:** ${m.what}`);
      if (m.principle) out.push('', `**Principle:** ${m.principle}`);
      if (m.question) out.push('', `**Practice:** ${m.question}`);
    }
  }
  return `${out.join('\n')}\n`;
}

/** One CSV field, quoted when it holds a comma, quote or line break (RFC 4180). */
export function csvField(s) {
  const v = String(s ?? '');
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const tag = (s) => String(s ?? '').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '');

/**
 * Anki import file (File → Import, plain text): Front, Back, Tags. The # header lines tell Anki the
 * separator and which column holds tags, so no import settings need changing.
 */
export function ankiCsv({ passages = [], mistakes = [] }) {
  const rows = [];
  for (const m of mistakes) {
    const front = m.question?.trim() || (m.principle?.trim() ? m.title : '');
    if (!front) continue;
    const back = [m.principle?.trim(), m.what?.trim() ? `Wrong: ${m.what.trim()}` : ''].filter(Boolean).join('\n\n') || m.title;
    rows.push([front, back, ['claude-chat-plus', 'mistake', tag(m.topic)].filter(Boolean).join(' ')]);
  }
  for (const p of passages) {
    const front = p.note?.trim() || `Explain: ${String(p.snippet).trim().slice(0, 120)}`;
    rows.push([front, String(p.snippet).trim(), ['claude-chat-plus', 'passage', tag(p.title)].filter(Boolean).join(' ')]);
  }
  const head = ['#separator:comma', '#html:false', '#tags column:3'];
  return `${[...head, ...rows.map((r) => r.map(csvField).join(','))].join('\r\n')}\r\n`;
}

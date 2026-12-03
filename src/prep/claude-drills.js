// Drills written by Claude: an unlimited, personal supply (your weak spots, the lesson in this chat, any topic).
// Pure (test/unit/claude-drills.test.mjs).
//
// Claude answers a drillRequest() with one ```drills block. A model's exercise is often wrong on the first try,
// so nothing it writes is trusted: parseDrills() rejects anything malformed, oversized or that reaches outside
// the program (files, network, other processes), and the view proves each drill with your JDK the first time
// you use it (its own answer must pass its check; an empty answer must not) before any grade is recorded.
import { riskyApis, codeOnly } from './run-safety.js';

export const DRILLS_LANG = 'drills';
const START = '=== DRILL';
const MAX_FIELD = 4000;
const MAX_PER_REPLY = 12;
const SCOPES = ['stmt', 'method', 'type'];

const hash = (s) => {
  let x = 5381;
  for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0;
  return x.toString(36);
};

/** Text looks like a reply to drillRequest() (a ```drills block, or the format without its language tag). */
export const looksLikeDrills = (text) => String(text ?? '').trimStart().startsWith(START);

/**
 * What to ask Claude for.
 * about: { weak: [drill titles], errors: [compiler messages], topic: string, fromChat: boolean }
 * avoid: titles you already have (so it does not repeat them).
 */
export function drillRequest({ count = 5, weak = [], errors = [], topic = '', fromChat = false, avoid = [] } = {}) {
  const focus = [
    fromChat ? 'Base them on the Java, design or Spring ideas we covered in THIS conversation: the constructs I would have to type in an interview.' : '',
    topic ? `Topic: ${topic}.` : '',
    weak.length ? `I keep missing these, so practise the same constructs in NEW situations (different names, types and data): ${weak.join('; ')}.` : '',
    errors.length ? `Compiler/runtime errors I hit repeatedly: ${errors.map((e) => `"${e}"`).join('; ')}. Include drills that make me write the correct form.` : '',
    !fromChat && !topic && !weak.length && !errors.length ? 'Cover Java syntax an interviewer expects typed without help: collections, comparators and lambdas, strings, classes/interfaces/enums/records, and common LLD patterns.' : '',
  ].filter(Boolean);
  const lines = [
    `Write ${count} short Java syntax drills for me. I will type each answer from memory and a program will compile and run it, so the format below must be followed exactly.`,
    ...focus,
    '',
    'Rules for every drill:',
    '- One idiom per drill; the answer is 1 to 15 lines. Java 17. These are imported for me: java.util.*, java.util.function.*, java.util.stream.*, java.util.concurrent.* (and .atomic, .locks), java.time.*.',
    '- scope is one of: stmt (I type statements that run inside main), method (I type one static method), type (I type whole classes / interfaces / enums / records).',
    '- "ask" must name every variable, method and type that your check uses, with exact names and types.',
    '- "check" is Java statements that run after my code. Use only check(boolean condition, String messageWhenFalse). It must fail for a wrong or empty answer and pass for your answer. Deterministic: no input, no files, no network, no sleeping, no random values.',
    '- "given" (optional): statements that run before my code. "types" (optional): helper classes that already exist.',
    avoid.length ? `- Do not repeat these: ${avoid.slice(0, 40).join('; ')}.` : null,
    '',
    `Reply with ONE code block tagged \`${DRILLS_LANG}\` and nothing else, in exactly this layout:`,
    '',
    `\`\`\`${DRILLS_LANG}`,
    START,
    'title: Sum an int array with a stream',
    'scope: stmt',
    'ask: Compute `int total`, the sum of `int[] a`, using a stream.',
    '--- given',
    'int[] a = {4, 5, 6};',
    '--- check',
    'check(total == 15, "total should be 15 but was " + total);',
    '--- answer',
    'int total = Arrays.stream(a).sum();',
    START,
    'title: …',
    '```',
  ];
  return lines.filter((l) => l !== null).join('\n');
}

const SECTION = /^---\s*(given|types|check|answer)\s*$/i;

/**
 * Parse a reply. → { drills: [drill], rejected: [{ title, why }] }
 * A drill: { id, deck: 'mine', kind: 'code', title, ask, scope, pre, support, post, answer, must: [], concepts: [], verified: false, addedAt }
 */
export function parseDrills(text, now = Date.now()) {
  const drills = [];
  const rejected = [];
  const blocks = String(text ?? '').replace(/\r\n?/g, '\n').split(new RegExp(`^${START}[ \\t]*$`, 'm')).slice(1);
  for (const block of blocks.slice(0, MAX_PER_REPLY)) {
    const head = {};
    const body = { given: [], types: [], check: [], answer: [] };
    let section = null;
    let last = null;
    for (const line of block.split('\n')) {
      const m = line.match(SECTION);
      if (m) section = m[1].toLowerCase();
      else if (section) body[section].push(line);
      else {
        const kv = line.match(/^(title|scope|ask)\s*:\s*(.*)$/i);
        if (kv) head[(last = kv[1].toLowerCase())] = kv[2].trim();
        else if (last === 'ask' && line.trim()) head.ask += ` ${line.trim()}`; // a question wrapped onto a second line
      }
    }
    const tidy = (lines) => lines.join('\n').replace(/^\n+|\s+$/g, '');
    const d = { title: (head.title ?? '').slice(0, 90), ask: head.ask ?? '', scope: (head.scope ?? '').toLowerCase(), pre: tidy(body.given), support: tidy(body.types), post: tidy(body.check), answer: tidy(body.answer) };
    const title = d.title || '(untitled)';
    const why = vet(d);
    if (why) rejected.push({ title, why });
    else if (drills.some((x) => x.answer === d.answer && x.post === d.post)) rejected.push({ title, why: 'the same drill twice' });
    else drills.push({ id: `c-${hash(`${d.scope}\n${d.pre}\n${d.post}\n${d.answer}`)}`, deck: 'mine', kind: 'code', ...d, must: [], concepts: [], verified: false, addedAt: now + drills.length });
  }
  if (blocks.length > MAX_PER_REPLY) rejected.push({ title: `${blocks.length - MAX_PER_REPLY} more`, why: `only the first ${MAX_PER_REPLY} drills of a reply are read` });
  return { drills, rejected };
}

/** Why a parsed drill cannot be used (null when it can). Also used on drills restored from a backup. */
export function vet(d) {
  if (!d.title) return 'no title';
  if (!d.ask) return 'no question';
  if (!SCOPES.includes(d.scope)) return `scope must be stmt, method or type (was "${d.scope || 'missing'}")`;
  if (!d.answer) return 'no answer';
  if (!/\bcheck\s*\(/.test(d.post)) return 'no check(...) to prove an answer';
  if (d.scope !== 'stmt' && d.pre) return '"given" statements only work with scope stmt';
  if ([d.ask, d.pre, d.support, d.post, d.answer].some((x) => x.length > MAX_FIELD)) return 'too long';
  const all = `${d.pre}\n${d.support}\n${d.post}\n${d.answer}`;
  const risks = riskyApis(all);
  if (risks.length) return `it would ${risks.join(', ')} on your computer`;
  // Comments and strings do not run (an LLD drill may well have a `File` entity or say "Runtime" in a message).
  if (/\bSystem\.(?:exit|in\b|getenv|getProperty|setProperty|setOut|setErr|setIn|console)|\bThread\.sleep\b|\bScanner\b|\bRuntime\b[\s\S]*\.(?:halt|exit|addShutdownHook|load\w*)\s*\(|\bClassLoader\b|\bjava\.(?:io|nio)\b|\bnew\s+File\s*\(|\bFiles\.|\bFile(?:Reader|InputStream)\b|\bPaths?\.(?:of|get)\b|\bShutdownHook\b/.test(codeOnly(all))) return 'it reads files, input or system settings, or changes how the check runs';
  return null;
}

/** Add parsed drills to the stored data: → { data, added, known } (drills you already have are left as they are). */
export function addDrills(data, drills, max) {
  const custom = { ...(data.custom ?? {}) };
  let added = 0;
  let known = 0;
  for (const d of drills) {
    if (custom[d.id]) known += 1;
    else if (Object.keys(custom).length < max) (custom[d.id] = d), (added += 1);
  }
  return { data: { ...data, custom }, added, known, full: added + known < drills.length };
}

/** Remove a drill that failed its proof, with its schedule. */
export function dropDrill(data, id) {
  const custom = { ...(data.custom ?? {}) };
  const state = { ...data.state };
  delete custom[id];
  delete state[id];
  return { ...data, custom, state };
}

export const markVerified = (data, id) => (data.custom?.[id] ? { ...data, custom: { ...data.custom, [id]: { ...data.custom[id], verified: true } } } : data);

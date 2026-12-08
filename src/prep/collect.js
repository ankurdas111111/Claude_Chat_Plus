// Build one runnable project from every Java class written in the chat (yours or Claude's).
// Pure (test/unit/collect.test.mjs).
//
// - Each top-level type goes to its own file (Floor.java, ParkingLot.java…), with the block's package and
//   imports, so a block holding interface + classes + Main becomes clean separate files.
// - The latest version of a type wins; identical versions are not duplicated. A version newer than the one
//   last taken from the chat replaces the file even if you edited it (Claude is usually answering your
//   edit with a fix); your version comes back in `backups` and the caller keeps it under References.
//   Your edits stand while the chat has nothing newer.
// - One home per type: a type that has its own file is removed from any other file that also declares it
//   (a starter Main.java holding every class), which javac would reject as a duplicate class.
// - applySnapshot (⇣ Collect: Claude's complete code) also retires files the complete code no longer uses.

const TYPE_START = /^(?:[ \t]*@\w+(?:\([^)]*\))?\s*)*[ \t]*((?:(?:public|protected|private|abstract|final|sealed|non-sealed|static|strictfp)\s+)*)(class|interface|enum|record|@interface)\s+([A-Za-z_$][\w$]*)/gm;
const IMPORT = /^[ \t]*import\s+(?:static\s+)?[\w.*]+\s*;[ \t]*$/gm;
const PACKAGE = /^[ \t]*package\s+([\w.]+)\s*;/m;

/** Blank out comments and string/char literals (same length) so braces inside them don't count. */
function mask(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') (out += ' '), (i += 1);
    } else if (c === '/' && n === '*') {
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) (out += src[i] === '\n' ? '\n' : ' '), (i += 1);
      out += '  ';
      i += 2;
    } else if (c === '"' && src.startsWith('"""', i)) {
      const end = src.indexOf('"""', i + 3);
      const stop = end === -1 ? src.length : end + 3;
      for (; i < stop; i += 1) out += src[i] === '\n' ? '\n' : ' ';
    } else if (c === '"' || c === "'") {
      out += ' ';
      i += 1;
      while (i < src.length && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\') (out += ' '), (i += 1);
        out += ' ';
        i += 1;
      }
      out += ' ';
      i += 1;
    } else (out += c), (i += 1);
  }
  return out;
}

/**
 * Top-level types of one code block: [{ name, kind, main, source }] where source is a complete file
 * (package + the block's imports + the type). Modifiers are kept as written: a non-public type compiles fine
 * in a file named after it, so nothing needs rewriting.
 * Returns [] for snippets without type declarations.
 */
export function splitTypes(code) {
  const text = code.replace(/\r\n?/g, '\n');
  const masked = mask(text);
  const pkg = text.match(PACKAGE)?.[0]?.trim() ?? '';
  const imports = [...new Set([...text.matchAll(IMPORT)].map((m) => m[0].trim()))];
  const types = [];
  let depth = 0;
  let pos = 0;
  TYPE_START.lastIndex = 0;
  for (let m; (m = TYPE_START.exec(masked)); ) {
    for (; pos < m.index; pos += 1) depth += masked[pos] === '{' ? 1 : masked[pos] === '}' ? -1 : 0;
    if (depth !== 0) continue; // nested type
    // Find the type's closing brace.
    const i = masked.indexOf('{', m.index);
    if (i === -1) continue;
    let d = 0;
    let end = -1;
    for (let j = i; j < masked.length; j += 1) {
      if (masked[j] === '{') d += 1;
      else if (masked[j] === '}') {
        d -= 1;
        if (d === 0) {
          end = j + 1;
          break;
        }
      }
    }
    if (end === -1) continue; // incomplete block (Claude cut off): skip rather than break the build
    // Include annotations / javadoc directly above the declaration.
    let start = m.index;
    const before = text.slice(0, start);
    const doc = before.match(/(\/\*\*[\s\S]*?\*\/\s*)$/);
    if (doc) start -= doc[1].length;
    const body = text.slice(start, end);
    const name = m[3];
    const usedImports = imports; // keep all: unused imports are harmless, missing ones are not
    const source = [pkg || null, pkg ? '' : null, ...usedImports, usedImports.length ? '' : null, body.trim(), ''].filter((x) => x !== null).join('\n');
    types.push({ name, kind: m[2], main: /\bstatic\s+(?:public\s+)?void\s+main\s*\(|\bpublic\s+static\s+void\s+main\s*\(/.test(mask(body)), source, start, end });
    pos = end;
    depth = 0;
    TYPE_START.lastIndex = end;
  }
  return types;
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();

/** Types of a block that may hold several files marked `// File: Name.java`: split on the markers first,
 *  so each file keeps exactly its own imports. */
export function typesInBlock(text) {
  const marks = [...text.matchAll(/^[ \t]*(?:\/\/|\/\*+|#)\s*(?:file(?:name)?\s*[:=-]?\s*)?[A-Za-z_$][\w$]*\.java\s*(?:\*+\/)?\s*$/gim)];
  if (marks.length < 2) return splitTypes(text);
  return marks.flatMap((m, i) => splitTypes(text.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : text.length)));
}

/** A code block that may hold Java: labelled java, or not labelled at all. */
const javaBlock = (b) => !b.language || /^java$/i.test(b.language);

/** File name -> latest source across Java blocks (oldest first); `skipped` = Java blocks with no types;
 *  `hasMain` = some latest type has a main method. */
function latestTypes(blocks) {
  const latest = new Map();
  const mains = new Set();
  let skipped = 0;
  for (const b of blocks) {
    if (!javaBlock(b)) continue;
    const types = typesInBlock(b.text);
    if (!types.length) skipped += 1;
    for (const t of types) {
      latest.set(`${t.name}.java`, t.source);
      t.main ? mains.add(t.name) : mains.delete(t.name);
    }
  }
  return { latest, skipped, hasMain: mains.size > 0 };
}

const isJava = (f) => f.name.endsWith('.java');

/**
 * Remove each type that has its own file (Floor.java) from every other file that also declares it.
 * Returns { files, trimmed: [{ name, removed: [type], dropped? }], backups: [{ name, content }] };
 * a file left without any type is dropped (it is in backups).
 */
export function dedupeTypes(files) {
  const homes = new Set(files.filter(isJava).map((f) => f.name.slice(0, -5)));
  const out = [];
  const trimmed = [];
  const backups = [];
  for (const f of files) {
    const text = isJava(f) ? f.content.replace(/\r\n?/g, '\n') : '';
    const types = isJava(f) ? splitTypes(text) : [];
    const extra = types.filter((t) => t.name !== f.name.slice(0, -5) && homes.has(t.name));
    if (!extra.length) {
      out.push(f);
      continue;
    }
    backups.push({ name: f.name, content: f.content });
    const removed = extra.map((t) => t.name);
    if (extra.length === types.length) {
      trimmed.push({ name: f.name, removed, dropped: true });
      continue;
    }
    let content = text;
    for (const t of [...extra].sort((a, b) => b.start - a.start)) content = content.slice(0, t.start) + content.slice(t.end);
    out.push({ ...f, content: `${content.replace(/\n{3,}/g, '\n\n').trim()}\n` });
    trimmed.push({ name: f.name, removed });
  }
  return { files: out, trimmed, backups };
}

/**
 * Merge chat blocks (oldest first) into the project.
 *  blocks: [{ text, language }]
 *  files:  current project files [{ name, content }]
 *  synced: { [fileName]: content last taken from the chat }   (to tell your edits from ours)
 *  starters: { [fileName]: original starter content }  (an untouched starter may be replaced)
 * Returns { files, synced, added: [], updated: [], backups: [{ name, content }], trimmed, skipped }
 */
export function mergeFromChat(blocks, files, synced = {}, starters = {}) {
  const { latest, skipped } = latestTypes(blocks);
  const out = files.map((f) => ({ ...f }));
  const nextSynced = { ...synced };
  const added = [];
  const updated = [];
  const backups = [];
  for (const [name, chat] of latest) {
    const cur = out.find((f) => f.name === name);
    if (!cur) {
      out.push({ name, content: chat });
      nextSynced[name] = chat;
      added.push(name);
      continue;
    }
    if (norm(cur.content) === norm(chat)) {
      nextSynced[name] = chat;
      continue;
    }
    const last = synced[name];
    if (last != null && norm(last) === norm(chat)) continue; // chat unchanged since we took it; your edits stand
    // Newer than anything taken from the chat before: it wins. Keep your edited version if there is one.
    const base = last ?? starters[name];
    if (base == null || norm(cur.content) !== norm(base)) backups.push({ name, content: cur.content });
    cur.content = chat;
    nextSynced[name] = chat;
    updated.push(name);
  }
  const d = dedupeTypes(out);
  for (const t of d.trimmed) if (t.dropped) delete nextSynced[t.name];
  return { files: d.files, synced: nextSynced, added, updated, backups: [...backups, ...d.backups], trimmed: d.trimmed, skipped };
}

import { assessmentRequest } from './concepts.js';

// How each ⇣ Collect request starts. The old wording stays recognised so earlier Collect turns stay hidden.
const ASK_CURRENT = 'Give me the complete, up-to-date code for the exercise we are working on now';
const ASK_ALL = 'Give me the complete, up-to-date code for every exercise in this conversation so far';
const ASK_OLD = 'Give me the complete, up-to-date code for everything we have built so far';
export const isSnapshotRequest = (text) => [ASK_CURRENT, ASK_ALL, ASK_OLD].some((p) => String(text ?? '').trim().startsWith(p));

const OWN_MAX = 12000; // characters of your own code sent along; the rest is named only

/**
 * What ⇣ Collect asks Claude for, plus a rating of your Java-for-LLD topics for the Java tab.
 *  scope 'current': the class or design the chat is building now, all of it so far, named on an `// Exercise:`
 *    line. Not tied to the workspace's title: that is the first starter's lesson and goes stale as the chat moves on.
 *  scope 'all': every exercise, each under a `// Exercise:` line, so each is stored and run on its own.
 *  own: [{ name, content }] files you wrote or changed that Claude has not seen, so it can fit them in.
 */
export function snapshotPrompt({ scope = 'current', own = [] } = {}) {
  const head = scope === 'all'
    ? [
        `${ASK_ALL}, each exercise kept separate so each compiles and runs on its own:`,
        '- start every code block with two comment lines: `// Exercise: <short name>` and `// File: Name.java`, using the same short name for every file of one exercise',
        '- each exercise complete, with its own `Main` class whose main method runs that exercise; never share a class between exercises (repeat it in each one that needs it)',
        '- the exercises in the order we did them',
      ]
    : [
        `${ASK_CURRENT}, merged with my latest answers and your corrections, so it compiles and runs as one Java project:`,
        '- "now" means the latest class or design we have been building together (not a small example from a side question): give all of it as it stands, with everything we built for it so far, every step and not only the latest change',
        '- start the first code block with the line `// Exercise: <short name of this exercise>`',
        '- every class, interface, enum and record it needs to compile and run, including the ones I wrote and any it uses from earlier in this conversation; leave out classes of other exercises that it does not use',
        '- one code block per file, each starting with a comment line `// File: Name.java`',
        '- a `Main` class whose main method runs it and shows what it does so far',
      ];
  const lines = [
    ...head,
    '- every class, interface, enum and record in full, with its imports: no "...", no omitted methods',
    '- if a part is still my unfinished task, include my latest attempt (or a stub that compiles) marked `// TODO`',
    '- write the files here in the chat as code blocks, not in an artifact or a downloadable file',
    'No explanations, only the files.',
  ];
  if (own.length) {
    let room = OWN_MAX;
    const shown = [];
    const named = [];
    for (const f of own) {
      const block = `${f.name}:\n\`\`\`java\n${String(f.content).replace(/\s+$/, '')}\n\`\`\``;
      if (block.length <= room) (shown.push(block), (room -= block.length));
      else named.push(f.name);
    }
    lines.push(
      '',
      `Classes I wrote or changed in my workspace${scope === 'all' ? ' for the exercise we are working on now' : ''} that you have not seen. Use them where the exercise needs them and keep my code as written unless it does not compile:`,
      ...shown,
      ...(named.length ? [`Also in my workspace (not shown, too long): ${named.join(', ')}`] : []),
    );
  }
  return [...lines, '', assessmentRequest()].join('\n');
}

/** The default request (kept for callers and tests that need a fixed text). */
export const SNAPSHOT_PROMPT = snapshotPrompt();

const EXERCISE_LINE = /^[ \t]*(?:\/\/|\/\*+)[ \t]*Exercise[ \t]*[:\-–][ \t]*(.+?)[ \t]*(?:\*+\/)?[ \t]*$/gim;
const key = (s) => norm(s).toLowerCase();

/**
 * Split Claude's all-exercises reply by its `// Exercise: name` lines into [{ title, blocks }] in reply order.
 * Text before any such line continues the previous exercise; one block may hold several exercises.
 * Returns [] when no line names an exercise (the caller then treats the reply as the current exercise).
 */
export function groupByExercise(blocks) {
  const groups = [];
  let cur = null;
  const at = (title) => groups.find((g) => key(g.title) === key(title)) ?? (groups.push({ title, blocks: [] }), groups[groups.length - 1]);
  for (const b of blocks) {
    if (!javaBlock(b)) continue;
    const marks = [...b.text.matchAll(EXERCISE_LINE)];
    const cuts = [{ index: 0, end: 0, group: cur }, ...marks.map((m) => ({ index: m.index, end: m.index + m[0].length, group: at(m[1]) }))];
    cuts.forEach((c, i) => {
      const text = b.text.slice(c.end, i + 1 < cuts.length ? cuts[i + 1].index : b.text.length);
      if (c.group && text.trim()) c.group.blocks.push({ ...b, text });
    });
    cur = cuts[cuts.length - 1].group;
  }
  return groups.filter((g) => g.blocks.length);
}

// "Exercise 2: Parking lot" and "Parking lot" name the same exercise.
const bare = (s) => key(s).replace(/^(?:lesson|exercise|task)\s*\d*\s*[:\-–.]\s*/, '');

/** 100 = same title, 10 = (loose) one title inside the other, 0 = different or missing. */
function titleScore(x, y, loose) {
  const a = bare(x);
  const b = bare(y);
  return a && b ? (a === b ? 100 : loose && (a.includes(b) || b.includes(a)) ? 10 : 0) : 0;
}

/** Types the project's Java files declare (a starter Main.java may hold several classes); Main is in every
 *  exercise, so it is left out. */
function declared(files) {
  const names = new Set();
  for (const f of files) if (isJava(f)) for (const n of [f.name.slice(0, -5), ...splitTypes(f.content ?? '').map((t) => t.name)]) names.add(n);
  names.delete('Main');
  return names;
}

/** How many of the open types the blocks also declare. */
function sharedTypes(blocks, open) {
  return [...latestTypes(blocks).latest.keys()].filter((n) => open.has(n.slice(0, -5))).length;
}

/** How well an exercise of an all-exercises reply matches a project { title, files } (0 = not at all):
 *  its title, plus the classes both declare. */
function exerciseScore(group, { title = '', files = [] }, loose) {
  return titleScore(group.title, title, loose) + 5 * sharedTypes(group.blocks, declared(files));
}

/** The name on the first `// Exercise:` line of the Java blocks, or ''. */
export function exerciseTitle(blocks) {
  for (const b of blocks) {
    const m = javaBlock(b) && [...b.text.matchAll(EXERCISE_LINE)][0];
    if (m) return m[1].trim();
  }
  return '';
}

/**
 * Where Claude's reply to "this exercise" goes. `here` = into the open exercise: same title, or it still holds
 * more than half of the open exercise's classes (the same exercise grown), or the open one has no classes of its
 * own yet, or Claude gave no name to go by. Otherwise the chat has moved on to another exercise: the open one is
 * left as it is and the reply is saved and opened as its own exercise.
 * Returns { title, here }.
 */
export function placeCurrent(blocks, { title: open = '', files = [] } = {}) {
  const title = exerciseTitle(blocks);
  const mine = declared(files);
  const here = !title || !mine.size || titleScore(title, open, true) > 0 || 2 * sharedTypes(blocks, mine) > mine.size;
  return { title, here };
}

/**
 * Which group of an all-exercises reply is the exercise open in the workspace (on a tie the newer one), or -1
 * when none matches: the open exercise is then left as it is rather than given another exercise's code.
 */
export function pickExercise(groups, project = {}) {
  return bestMatch(groups, (g) => exerciseScore(g, project, true), true);
}

/** The saved exercise [{ title, files }] an exercise of the reply updates: same title or shared files only
 *  ("Cache" never merges into "LRU Cache"). -1 = save it as a new exercise. */
export function matchSaved(group, saved) {
  return bestMatch(saved, (p) => exerciseScore(group, p, false), false);
}

/** Index of the highest score above 0, or -1; a tie goes to the later item when `laterWins`. */
function bestMatch(list, score, laterWins) {
  let best = -1;
  let top = 0;
  list.forEach((x, i) => {
    const s = score(x);
    if (s > top || (laterWins && s > 0 && s === top)) (top = s), (best = i);
  });
  return best;
}

/**
 * Apply Claude's full-code reply: every type in it replaces the file of the same name (or is added).
 * When the reply is a complete program (it has a main), a Java file it does not mention is kept only when the
 * program uses one of its types, directly or through another kept file, or it is a …Test class that tests the
 * program. Any other file is retired: left in, an old class would still be compiled and could break the build.
 * Returns { files, added, replaced, unchanged, kept, retired: [{ name, content }], trimmed, backups, total }.
 */
export function applySnapshot(blocks, files) {
  const { latest, hasMain } = latestTypes(blocks);
  const out = files.map((f) => ({ ...f }));
  const added = [];
  const replaced = [];
  const unchanged = [];
  for (const [name, source] of latest) {
    const cur = out.find((f) => f.name === name);
    if (!cur) {
      out.push({ name, content: source });
      added.push(name);
    } else if (norm(cur.content) === norm(source)) unchanged.push(name);
    else {
      cur.content = source;
      replaced.push(name);
    }
  }
  let used = mask([...latest.values()].join('\n'));
  const mentions = (text, n) => new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(text);
  const programTypes = [...latest.keys()].map((n) => n.slice(0, -5));
  const rest = out
    .filter((x) => isJava(x) && !latest.has(x.name))
    .map((f) => {
      const names = splitTypes(f.content).map((t) => t.name);
      const masked = mask(f.content);
      // A test of the program's own types stays with it.
      return { f, names, masked, test: names.some((n) => /Tests?$/.test(n)) && programTypes.some((n) => mentions(masked, n)) };
    });
  const keep = new Set();
  // Grow the kept set until nothing new is used: a helper used only by another kept helper stays too.
  for (let grew = hasMain; grew; ) {
    grew = false;
    for (const r of rest) {
      if (keep.has(r)) continue;
      if (r.test || r.names.some((n) => mentions(used, n))) (keep.add(r), (used += `\n${r.masked}`), (grew = true));
    }
  }
  const retire = (r) => hasMain && !keep.has(r);
  const retired = rest.filter(retire).map((r) => r.f);
  const kept = rest.filter((r) => !retire(r)).map((r) => r.f.name);
  const d = dedupeTypes(out.filter((f) => !retired.includes(f)));
  return { files: d.files, added, replaced, unchanged, kept, retired, trimmed: d.trimmed, backups: d.backups, total: latest.size };
}

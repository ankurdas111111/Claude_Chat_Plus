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

/** File name -> latest source across Java blocks (oldest first); `skipped` = Java blocks with no types;
 *  `hasMain` = some latest type has a main method. */
function latestTypes(blocks) {
  const latest = new Map();
  const mains = new Set();
  let skipped = 0;
  for (const b of blocks) {
    if (b.language && !/^java$/i.test(b.language)) continue;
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

/** What ⇣ Collect asks Claude for: every file, complete, so the workspace can replace its copies,
 *  plus a rating of your Java-for-LLD topics for the Java tab. */
export const SNAPSHOT_PROMPT = [
  'Give me the complete, up-to-date code for everything we have built so far in this conversation, merged with my latest answers and your corrections, so it compiles and runs as one Java project:',
  '- one code block per file, each starting with a comment line `// File: Name.java`',
  '- every class, interface, enum and record in full, with its imports: no "...", no omitted methods',
  '- a `Main` class whose main method runs the current flow',
  '- if a part is still my unfinished task, include my latest attempt (or a stub that compiles) marked `// TODO`',
  '- write the files here in the chat as code blocks, not in an artifact or a downloadable file',
  'No explanations, only the files.',
  '',
  assessmentRequest(),
].join('\n');

/**
 * Apply Claude's full-code reply: every type in it replaces the file of the same name (or is added).
 * When the reply is a complete program (it has a main), a Java file it does not mention and whose types
 * it never uses is retired: left in, an old class would still be compiled and could break the build.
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
  const used = mask([...latest.values()].join('\n'));
  const usedType = (n) => new RegExp(`\\b${n.replace(/\$/g, '\\$')}\\b`).test(used);
  const retired = [];
  const kept = [];
  for (const f of out.filter((x) => isJava(x) && !latest.has(x.name))) {
    const names = splitTypes(f.content).map((t) => t.name);
    if (hasMain && !names.some(usedType)) retired.push(f);
    else kept.push(f.name);
  }
  const d = dedupeTypes(out.filter((f) => !retired.includes(f)));
  return { files: d.files, added, replaced, unchanged, kept, retired, trimmed: d.trimmed, backups: d.backups, total: latest.size };
}

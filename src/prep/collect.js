// Build one runnable project from every Java class written in the chat (yours or Claude's).
// Pure (test/unit/collect.test.mjs).
//
// - Each top-level type goes to its own file (Floor.java, ParkingLot.java…), with the block's package and
//   imports, so a block holding interface + classes + Main becomes clean separate files.
// - The latest version of a type wins; identical versions are not duplicated.
// - mergeFromChat (background scraping, off by default) never overwrites files you edited: a newer chat
//   version is reported as a conflict. applySnapshot (⇣ Collect: Claude's full-code reply) does replace
//   them; the caller keeps your previous version as a read-only reference.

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
    let i = masked.indexOf('{', m.index);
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
    types.push({ name, kind: m[2], main: /\bstatic\s+(?:public\s+)?void\s+main\s*\(|\bpublic\s+static\s+void\s+main\s*\(/.test(mask(body)), source });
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

/** File name -> latest source across Java blocks (oldest first); `skipped` = Java blocks with no types. */
function latestTypes(blocks) {
  const latest = new Map();
  let skipped = 0;
  for (const b of blocks) {
    if (b.language && !/^java$/i.test(b.language)) continue;
    const types = typesInBlock(b.text);
    if (!types.length) skipped += 1;
    for (const t of types) latest.set(`${t.name}.java`, t.source);
  }
  return { latest, skipped };
}

/**
 * Merge chat blocks (oldest first) into the project.
 *  blocks: [{ text, language }]
 *  files:  current project files [{ name, content }]
 *  synced: { [fileName]: content last taken from the chat }   (to tell your edits from ours)
 *  starters: { [fileName]: original starter content }  (an untouched starter may be replaced)
 * Returns { files, synced, added: [], updated: [], conflicts: [{ name, chat }], skipped }
 */
export function mergeFromChat(blocks, files, synced = {}, starters = {}) {
  const { latest, skipped } = latestTypes(blocks);
  const out = files.map((f) => ({ ...f }));
  const nextSynced = { ...synced };
  const added = [];
  const updated = [];
  const conflicts = [];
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
    const base = last ?? starters[name];
    const youEdited = base == null || norm(cur.content) !== norm(base);
    if (youEdited) {
      conflicts.push({ name, chat });
      continue;
    }
    cur.content = chat;
    nextSynced[name] = chat;
    updated.push(name);
  }
  return { files: out, synced: nextSynced, added, updated, conflicts, skipped };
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
  'No explanations, only the files.',
  '',
  assessmentRequest(),
].join('\n');

/**
 * Apply Claude's full-code reply: every type in it replaces the file of the same name (or is added).
 * Files the reply does not mention are kept. Returns { files, added, replaced, unchanged, kept }.
 */
export function applySnapshot(blocks, files) {
  const { latest } = latestTypes(blocks);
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
  const kept = out.filter((f) => !latest.has(f.name) && f.name.endsWith('.java')).map((f) => f.name);
  return { files: out, added, replaced, unchanged, kept, total: latest.size };
}

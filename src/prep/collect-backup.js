// Keep the user's own unsent code safe when ⇣ Collect replaces files. Pure (test/unit/collect-backup.test.mjs).
//
// - planBackups: a file is worth a backup before it is replaced only when the user changed it since the last
//   Collect (its content differs from what was synced) or it was never synced. Claude's own previous output
//   is not backed up: it is still in the chat.
// - addReference: put a copy under References as `X (before Collect).java`; when that name exists with other
//   content, a numbered sibling `X (before Collect 2).java`, `… 3`. At most MAX_SIBLINGS per file and
//   reason (the oldest is dropped); an identical copy is never added twice.

export const MAX_SIBLINGS = 3;

const lines = (s) => String(s ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();
export const sameContent = (a, b) => lines(a) === lines(b);

/**
 * Files about to be replaced that hold something Claude did not write.
 *   files:    current project files [{ name, content }]
 *   synced:   { [name]: content last taken from Claude }
 *   incoming: names (or { name }) of the files the incoming code replaces
 * Returns [{ name, content }].
 */
export function planBackups({ files = [], synced = {}, incoming = [] } = {}) {
  const names = new Set(incoming.map((x) => (typeof x === 'string' ? x : x?.name)));
  const out = [];
  for (const f of files) {
    if (!names.has(f.name)) continue;
    const last = synced?.[f.name];
    if (last != null && sameContent(last, f.content)) continue;
    out.push({ name: f.name, content: f.content });
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stem = (name) => name.replace(/\.java$/, '');

/** Existing sibling references of one file and reason, in sequence order: [{ name, n }]. */
function siblings(existingNames, base, reason) {
  const re = new RegExp(`^${esc(stem(base))} \\(${esc(reason)}(?: (\\d+))?\\)\\.java$`);
  return existingNames
    .map((name) => {
      const m = re.exec(name);
      return m ? { name, n: m[1] ? Number(m[1]) : 1 } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.n - b.n);
}

/** Name for the next backup of `base` (`X` or `X.java`): `X (reason).java`, then `X (reason 2).java`, … */
export function nextReferenceName(existingNames, base, reason) {
  const sib = siblings(existingNames, base, reason);
  const n = sib.length ? sib[sib.length - 1].n + 1 : 1;
  return `${stem(base)} (${n === 1 ? reason : `${reason} ${n}`}).java`;
}

/**
 * Add `content` of file `name` to the references (not mutated). Returns
 * { references, kept: name of the new reference | null, dropped: [names] }; kept is null when an existing
 * reference of that file and reason already holds identical content.
 */
export function addReference(references, name, reason, content) {
  const refs = Array.isArray(references) ? references : [];
  const names = refs.map((r) => r.name);
  const sib = siblings(names, name, reason);
  if (sib.some((s) => sameContent(refs.find((r) => r.name === s.name)?.content, content))) return { references: refs, kept: null, dropped: [] };
  const kept = nextReferenceName(names, name, reason);
  const all = [...sib.map((s) => s.name), kept];
  const dropped = all.slice(0, Math.max(0, all.length - MAX_SIBLINGS));
  const next = [...refs.filter((r) => !dropped.includes(r.name)), { name: kept, content, kind: 'reference' }];
  return { references: next, kept, dropped };
}

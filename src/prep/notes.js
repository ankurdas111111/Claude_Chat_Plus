// Notes model: pure helpers for the Notes tab (src/tools/notes-view.js draws and stores). test/unit/notes.test.mjs.
//
// Storage (chrome.storage.local):
//   ccpNotes            the index: { [id]: { id, chatKey, title, images: [imgId], createdAt, updatedAt } } (no text)
//   ccpNote:<id>        one note's text: { md, updatedAt }
//   ccpNoteImg:<imgId>  one data-URL string per pasted image
// An autosave writes the index plus the one note being edited, never every note's text.
import { imageIds } from './note-format.js';

export const NOTES_KEY = 'ccpNotes';
export const NOTE_BODY_PREFIX = 'ccpNote:';
export const NOTE_IMG_PREFIX = 'ccpNoteImg:';
export const SAVE_DELAY = 600;
const MAX_TITLE = 200;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const noteImgKey = (id) => `${NOTE_IMG_PREFIX}${id}`;
/** A storage key that holds one note image. */
export const isNoteImgKey = (key) => typeof key === 'string' && key.startsWith(NOTE_IMG_PREFIX) && ID_RE.test(key.slice(NOTE_IMG_PREFIX.length));
export const noteBodyKey = (id) => `${NOTE_BODY_PREFIX}${id}`;
/** A storage key that holds one note's text. */
export const isNoteBodyKey = (key) => typeof key === 'string' && key.startsWith(NOTE_BODY_PREFIX) && ID_RE.test(key.slice(NOTE_BODY_PREFIX.length));
/** A stored note text: { md: string, updatedAt?: number }. */
export const isNoteBody = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && typeof v.md === 'string';
/** A stored image value: a png/jpeg data URL. */
export const isImageDataUrl = (v) => typeof v === 'string' && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v.length > 200 ? v.slice(0, 200) : v);

/** A new id: prefix + time + random (`n` for notes, `i` for images). */
export function newNoteId(prefix = 'n', now = Date.now(), rnd = Math.random) {
  return `${prefix}${now.toString(36)}${rnd().toString(36).slice(2, 7)}`;
}

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** @typedef {{ id: string, chatKey: string, title: string, md: string, images: string[], createdAt: number, updatedAt: number }} Note */

/** @returns {Note | null} */
function normalizeNote(raw, id) {
  if (!isObj(raw) || !ID_RE.test(id)) return null;
  const updatedAt = num(raw.updatedAt) || num(raw.createdAt);
  return {
    id,
    chatKey: typeof raw.chatKey === 'string' ? raw.chatKey : '',
    title: typeof raw.title === 'string' ? raw.title.slice(0, MAX_TITLE) : '',
    md: typeof raw.md === 'string' ? raw.md : '',
    images: Array.isArray(raw.images) ? [...new Set(raw.images.filter((x) => typeof x === 'string' && ID_RE.test(x)))] : [],
    createdAt: num(raw.createdAt) || updatedAt,
    updatedAt,
  };
}

/** Whatever is stored -> { [id]: Note }; damaged entries are dropped. @returns {Record<string, Note>} */
export function normalizeNotes(raw) {
  /** @type {Record<string, Note>} */
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, v] of Object.entries(raw)) {
    const n = normalizeNote(v, id);
    if (n) out[id] = n;
  }
  return out;
}

/** @returns {Note} */
export function newNote({ chatKey = '', title = '', md = '', now = Date.now(), id = newNoteId('n', now) } = {}) {
  return { id, chatKey, title: title.slice(0, MAX_TITLE), md, images: [], createdAt: now, updatedAt: now };
}

/** What the list and file names call a note. @param {Pick<Note, 'title' | 'md'>} n */
export function displayTitle(n) {
  const t = n.title.trim();
  if (t) return t;
  const first = n.md.split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim()).find(Boolean);
  return first ? first.slice(0, 60) : 'Untitled note';
}

/** "12 Dec 2026" (local time). */
export function formatNoteDate(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "14:05" (local time). */
export function formatNoteTime(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Most recently edited first. @param {Record<string, Note>} notes */
export const sortNotes = (notes) => Object.values(notes).sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));

/** Oldest first: a learning notebook reads in the order it was written. @param {Record<string, Note> | Note[]} notes */
export const exportOrder = (notes) => (Array.isArray(notes) ? notes : Object.values(notes)).slice().sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));

/**
 * The picker's list: newest first; `chatKey` limits it to one chat, `query` matches title and text.
 * @param {Record<string, Note>} notes
 * @param {{ chatKey?: string, query?: string }} [f]
 */
export function listNotes(notes, { chatKey = '', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return sortNotes(notes).filter((n) => (!chatKey || n.chatKey === chatKey) && (!q || displayTitle(n).toLowerCase().includes(q) || n.md.toLowerCase().includes(q)));
}

/** The note a chat opens on: the one edited last. */
export const noteForChat = (notes, chatKey) => (chatKey ? sortNotes(notes).find((n) => n.chatKey === chatKey) ?? null : null);

export const imageCount = (n) => imageIds(n.md).length;

/** Words and reading time of a note's Markdown, without its picture references and "adding image" stand-ins. */
export function noteStats(md) {
  const text = String(md ?? '').replace(/!\[[^\]\n]*\]\(ccp-img:[A-Za-z0-9_-]{1,64}\)/g, ' ').replace(/⟦Adding image \d+…⟧/g, ' ');
  let words = 0;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) if (part.isWordLike) words += 1;
  } else words = text.match(/\S+/g)?.length ?? 0;
  return { words, minutes: words ? Math.max(1, Math.round(words / 200)) : 0 };
}

/** '412 words · 2 min read' ('' for an empty note). */
export function statsLabel({ words, minutes }) {
  return words ? `${words.toLocaleString('en')} word${words === 1 ? '' : 's'} · ${minutes} min read` : '';
}

/** Of `ids`, the images no other note's text uses (safe to delete with `exceptId`'s note). @param {Record<string, Note>} notes */
export function unusedImages(notes, ids, exceptId) {
  const used = new Set(Object.values(notes).filter((n) => n.id !== exceptId).flatMap((n) => imageIds(n.md)));
  return ids.filter((id) => !used.has(id));
}

/**
 * Backup / multi-tab merge: per id the newest updatedAt wins (the incoming side on a tie).
 * @param {unknown} current @param {unknown} incoming
 */
export function mergeNotes(current, incoming) {
  const out = normalizeNotes(current);
  for (const [id, n] of Object.entries(normalizeNotes(incoming))) if (!out[id] || n.updatedAt >= out[id].updatedAt) out[id] = n;
  return out;
}

/** The stored index: every note without its text. @param {Record<string, Note>} notes */
export function notesIndex(notes) {
  const out = {};
  for (const [id, n] of Object.entries(notes)) {
    const { md: _md, ...meta } = n;
    out[id] = meta;
  }
  return out;
}

/**
 * Index + texts -> { [id]: Note }. `bodies` is what storage returned for the ccpNote:<id> keys; a note whose text
 * is missing keeps any text the index itself holds (an index written before the split), else ''.
 * @returns {Record<string, Note>}
 */
export function joinNotes(index, bodies = {}) {
  const out = normalizeNotes(index);
  for (const [id, n] of Object.entries(out)) {
    const b = bodies?.[noteBodyKey(id)];
    if (isNoteBody(b)) n.md = b.md;
  }
  return out;
}

/** The storage keys that hold the texts of the notes in `index`. */
export const bodyKeys = (index) => Object.keys(normalizeNotes(index)).map(noteBodyKey);

/** What one save writes: the index (with `note` in it) and that note's text. @param {Record<string, Note>} notes @param {Note} note */
export function noteWrite(notes, note) {
  return { [NOTES_KEY]: notesIndex({ ...notes, [note.id]: note }), [noteBodyKey(note.id)]: { md: note.md, updatedAt: note.updatedAt } };
}

/** Backup merge of one note's text: the newer updatedAt wins (the incoming side on a tie). */
export function mergeNoteBody(current, incoming) {
  if (!isNoteBody(current)) return incoming;
  if (!isNoteBody(incoming)) return current;
  return num(incoming.updatedAt) >= num(current.updatedAt) ? incoming : current;
}

/**
 * Another tab changed the stored copy of the note being edited. What to do with it:
 *   none: nothing newer (our own write echoing back) | reload: adopt it, nobody is typing |
 *   banner: offer "Load latest" and keep what is being typed | keep: it was deleted elsewhere, our copy stays.
 * @param {{ cur: Note | null, savedAt: number, remote: Note | undefined, dirty: boolean, editing: boolean }} s
 */
export function externalChange({ cur, savedAt, remote, dirty, editing }) {
  if (!cur) return 'none';
  if (!remote) return 'keep';
  if (remote.updatedAt <= savedAt) return 'none';
  return dirty || editing ? 'banner' : 'reload';
}

/**
 * Autosave: `change(v)` waits `delay` ms of quiet then writes; `flush()` writes now (blur, tab hidden, page hide).
 * Writes never overlap and the newest value is always the last one written. A failed write keeps the value:
 * status "failed" until `retry()` (or the next change) writes it. `write(v)` resolves true when stored.
 * @template T
 * @param {{ write: (v: T) => Promise<boolean>, onStatus?: (s: 'saving' | 'saved' | 'failed') => void, delay?: number,
 *   setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (t: any) => void }} o
 */
export function createSaver({ write, onStatus = () => {}, delay = SAVE_DELAY, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) }) {
  /** @type {T | undefined} */
  let value;
  let pending = false;
  let timer = null;
  /** @type {Promise<boolean> | null} */
  let running = null;
  let active = false; // a drain is between its first check and its last (cleared in the same tick it finishes)
  async function drain() {
    active = true;
    try {
      while (pending) {
        const v = /** @type {T} */ (value);
        pending = false;
        let ok = false;
        try {
          ok = await write(v);
        } catch {
          ok = false;
        }
        if (!ok) {
          pending = true; // keep it: Retry (or the next change) writes it again
          onStatus('failed');
          return false;
        }
        if (!pending) onStatus('saved');
      }
      return true;
    } finally {
      active = false;
    }
  }
  const flush = () => {
    clearTimer(timer);
    timer = null;
    if (!active) running = drain();
    return /** @type {Promise<boolean>} */ (running);
  };
  return {
    /** @param {T} v */
    change(v) {
      value = v;
      pending = true;
      onStatus('saving');
      clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        flush();
      }, delay);
    },
    flush,
    retry: flush,
    /** Drop the unwritten value (the learner chose to discard it after a failed save). */
    discard() {
      clearTimer(timer);
      timer = null;
      pending = false;
    },
    /** Something typed that is not stored yet. */
    isPending: () => pending || active,
  };
}

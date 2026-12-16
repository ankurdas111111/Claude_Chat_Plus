// Notes tab: one Markdown note per topic (usually per chat), pasted text and screenshots, autosave, .docx export.
// The model is in src/prep/notes.js, the parser in src/prep/note-format.js, the writer in src/prep/docx.js.
// The view is a long-lived controller: unsaved text lives here, so redrawing the tab never loses it.
import { h, store, extensionAlive } from './dom.js';
import { conversationKey } from './route.js';
import { conversationTitle, download } from './page.js';
import { safeFileName } from './markdown.js';
import { parseMarkdown, imageIds, imageToken } from '../prep/note-format.js';
import { buildDocx, decodeDataUrl, DOCX_MIME } from '../prep/docx.js';
import {
  NOTES_KEY, noteImgKey, noteBodyKey, isNoteBodyKey, joinNotes, bodyKeys, notesIndex, noteWrite, newNote, newNoteId,
  listNotes, sortNotes, noteForChat, displayTitle, formatNoteDate, formatNoteTime, imageCount, externalChange,
  createSaver, unusedImages, noteStats, statsLabel,
} from '../prep/notes.js';
import { shrinkImage } from './image-shrink.js';
import { htmlToMarkdown, clipboardImages, isBlockText, spaced } from './paste.js';

const MARK = /⟦Adding image \d+…⟧/g; // the stand-in for a picture still being processed
const PLACEHOLDER = 'Paste text or a screenshot. It saves as you go.';

// ---------- storage ----------

/** Every note with its text: the index, then the texts it lists. Throws when storage cannot be read. */
async function loadNotes() {
  const index = await store.read(NOTES_KEY, {});
  const keys = bodyKeys(index);
  return joinNotes(index, keys.length ? await chrome.storage.local.get(keys) : {});
}

/** Several keys in one write (one onChanged event). False when it could not be stored. */
async function setMany(values) {
  try {
    await chrome.storage.local.set(values);
    return true;
  } catch {
    return false;
  }
}

// ---------- .docx export (also used by the Export tab) ----------

/** Stored images for these ids: { [id]: data URL }. Throws when storage cannot be read. */
async function readImages(ids) {
  if (!ids.length) return {};
  const got = await chrome.storage.local.get(ids.map(noteImgKey));
  return Object.fromEntries(ids.filter((id) => got[noteImgKey(id)]).map((id) => [id, got[noteImgKey(id)]]));
}

/** @param {import('../prep/notes.js').Note[]} notes */
export async function notesDocx(notes, { titlePage = true } = {}) {
  const images = await readImages([...new Set(notes.flatMap((n) => imageIds(n.md)))]);
  return buildDocx({ title: 'Learning notes', notes, images, titlePage });
}

/** The Export tab's "All notes .docx". @param {(text: string, tone?: string) => void} toast @param {() => Promise<unknown>} [beforeRead] */
export async function downloadAllNotes(toast, beforeRead) {
  try {
    await beforeRead?.();
    const notes = Object.values(await loadNotes());
    if (!notes.length) return toast('No notes yet. Write one in the Notes tab first.', 'warn');
    download('learning-notes.docx', await notesDocx(notes), DOCX_MIME);
    toast('Downloading all notes.');
  } catch (e) {
    toast(`Could not make the .docx: ${e?.message ?? e}`, 'error');
  }
}

// ---------- Read view ----------

/** Runs -> DOM nodes (text only: nothing from a note is ever parsed as HTML). */
function inlineNodes(runs, image) {
  return runs.map((r) => {
    if ('img' in r) return image(r.img, r.alt);
    let node = r.code ? h('code', {}, r.text) : r.text;
    if (r.i) node = h('em', {}, node);
    if (r.b) node = h('strong', {}, node);
    return r.href && /^(https?:|mailto:)/.test(r.href) ? h('a', { href: r.href, target: '_blank', rel: 'noopener noreferrer' }, node) : node;
  });
}

function listNode(items, image) {
  const out = h('div', { class: 'n-lists' });
  const lists = [];
  let lastLi = null;
  for (const it of items) {
    const d = Math.min(it.depth, lists.length); // at most one level deeper than the item before
    lists.length = Math.min(lists.length, d + 1);
    const tag = it.ordered ? 'ol' : 'ul';
    if (!lists[d] || lists[d].tagName.toLowerCase() !== tag) {
      const l = h(tag, it.ordered && it.num > 1 ? { start: it.num } : {});
      (d === 0 || !lastLi ? out : lastLi).append(l);
      lists[d] = l;
    }
    lastLi = h('li', {}, inlineNodes(it.runs, image));
    lists[d].append(lastLi);
  }
  return out;
}

/** Blocks from parseMarkdown -> DOM. @param {import('../prep/note-format.js').Block[]} blocks */
export function blocksNode(blocks, image) {
  const root = h('div', { class: 'n-md' });
  for (const b of blocks) {
    if (b.type === 'heading') root.append(h(b.level === 1 ? 'h3' : b.level === 2 ? 'h4' : 'h5', {}, inlineNodes(b.runs, image)));
    else if (b.type === 'para') root.append(h('p', {}, inlineNodes(b.runs, image)));
    else if (b.type === 'list') root.append(listNode(b.items, image));
    else if (b.type === 'code') root.append(h('pre', { class: 'code' }, h('code', {}, b.text)));
    else if (b.type === 'quote') root.append(h('blockquote', {}, blocksNode(b.blocks, image)));
    else if (b.type === 'hr') root.append(h('hr'));
    else if (b.type === 'table')
      root.append(
        h(
          'div',
          { class: 'pl-tablewrap' },
          h(
            'table',
            { class: 'pl-table' },
            h('thead', {}, h('tr', {}, b.header.map((c, i) => h('th', { style: `text-align:${b.align[i] ?? 'left'}` }, inlineNodes(c, image))))),
            h('tbody', {}, b.rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { style: `text-align:${b.align[i] ?? 'left'}` }, inlineNodes(c, image)))))),
          ),
        ),
      );
  }
  return root;
}

// ---------- the controller ----------

export class NotesView {
  /** @param {{ toast: (text: string, tone?: string, float?: boolean, action?: { label: string, run: () => void } | null) => void }} api */
  constructor(api) {
    this.api = api;
    /** @type {Record<string, import('../prep/notes.js').Note>} */
    this.notes = {};
    /** @type {import('../prep/notes.js').Note | null} the note being edited (a working copy) */
    this.cur = null;
    this.curKey = ''; // the chat it was opened for
    this.stored = false; // false: a draft, nothing written yet (a note is created on first input)
    this.pinned = false; // chosen from the picker: stay on it when the chat changes
    this.savedAt = 0; // updatedAt of this tab's last write of `cur`
    this.rev = 0;
    this.dirty = false;
    this.mode = 'write';
    this.pick = { open: false, scope: 'chat', query: '' };
    this.state = 'idle'; // idle | saving | saved | failed
    this.savedTime = 0;
    this.banner = false;
    this.busy = '';
    this.confirm = false;
    this.imgMsg = '';
    this.marks = 0;
    /** @type {Map<string, string>} image id -> object URL */
    this.urls = new Map();
    /** @type {WeakMap<Element, () => void>} */
    this.loaders = new WeakMap();
    /** @type {{ strip: IntersectionObserver | null, read: IntersectionObserver | null }} */
    this.ios = { strip: null, read: null };
    this.root = h('div', { class: 'view notes', onKeydown: (e) => this.onKey(e) });
    this.saver = createSaver({ write: (note) => this.persist(note), onStatus: (s) => this.setState(s) });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.saver.flush());
    window.addEventListener('pagehide', () => this.saver.flush());
  }

  /** Called when the tab opens: load, pick the note, draw. Returns the element to show. */
  async render() {
    const all = await loadNotes();
    this.notes = all;
    const key = conversationKey(location.pathname) ?? '';
    const stale = this.cur && !this.pinned && !this.dirty && this.curKey !== key;
    if (!this.cur || stale) await this.open(this.choose(key), key, false);
    else if (this.stored && !this.dirty && all[this.cur.id] && all[this.cur.id].updatedAt > this.cur.updatedAt) this.adopt(all[this.cur.id], false);
    this.paint();
    return this.root;
  }

  choose(key) {
    const found = noteForChat(this.notes, key) ?? (key ? null : sortNotes(this.notes)[0]);
    return found ? { note: { ...found }, stored: true } : { note: newNote({ chatKey: key, title: key ? conversationTitle() : 'General notes' }), stored: false };
  }

  /** Switch to another note. False (and nothing changed) when the current one could not be saved first. */
  async open(choice, key, pinned) {
    if (!(await this.leave())) return false;
    this.cur = choice.note;
    this.stored = choice.stored;
    this.savedAt = choice.stored ? choice.note.updatedAt : 0;
    this.curKey = key;
    this.pinned = pinned;
    this.dirty = false;
    this.banner = false;
    this.confirm = false;
    this.imgMsg = '';
    this.state = 'idle';
    this.savedTime = 0;
    return true;
  }

  /** Before moving to another note: write what is pending, drop pictures no text uses, free the object URLs. */
  async leave() {
    if (!this.cur) return true;
    if (!(await this.saver.flush())) return false; // never leave text behind that is not stored
    const note = this.cur;
    if (this.stored && note.images.length) {
      const used = new Set(imageIds(note.md));
      const orphans = unusedImages(this.notes, note.images.filter((id) => !used.has(id)), note.id);
      if (orphans.length && extensionAlive()) {
        try {
          await chrome.storage.local.remove(orphans.map(noteImgKey));
          const all = await loadNotes();
          if (all[note.id]) {
            all[note.id].images = all[note.id].images.filter((id) => !orphans.includes(id));
            if (await store.set(NOTES_KEY, notesIndex(all))) this.notes = all;
          }
        } catch {
          /* leftover pictures only cost space */
        }
      }
    }
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
    return true;
  }

  // ----- saving -----

  snapshot() {
    const md = this.cur.md.replace(MARK, '');
    return { ...this.cur, md, images: [...new Set([...this.cur.images, ...imageIds(md)])] };
  }

  touch(patch) {
    if (!this.cur) return;
    if (!this.stored && !this.dirty) patch = { ...patch, createdAt: Date.now() }; // created on first input, not on visit
    this.cur = { ...this.cur, ...patch };
    this.rev += 1;
    this.dirty = true;
    this.saver.change(this.snapshot());
    clearTimeout(this.statsTimer);
    this.statsTimer = setTimeout(() => this.paintStats(), 250);
  }

  /** '412 words · 2 min read' beside the save chip (Markdown text only, pictures not counted). */
  paintStats() {
    if (!this.statsEl || !this.cur) return;
    const label = statsLabel(noteStats(this.cur.md));
    this.statsEl.textContent = label;
    this.statsEl.hidden = !label;
  }

  /** Write one note: its text and the small index (other notes' texts are not rewritten). */
  async persist(note) {
    if (!extensionAlive()) return false;
    const rev = this.rev;
    try {
      // The index is the copy kept fresh by onChanged: no read first, so a write started by pagehide is issued before the page goes.
      const saved = { ...note, updatedAt: Math.max(Date.now(), this.savedAt + 1) };
      const all = { ...this.notes, [saved.id]: saved };
      // Set before the write: onChanged can report it before the write's promise settles (our own echo).
      const before = this.savedAt;
      this.savedAt = saved.updatedAt;
      if (!(await setMany(noteWrite(this.notes, saved)))) {
        this.savedAt = before;
        return false;
      }
      this.notes = all;
      this.stored = true;
      this.paintPickBtn();
      if (this.cur?.id === saved.id) {
        this.cur = { ...this.cur, updatedAt: saved.updatedAt };
        if (this.rev === rev) this.dirty = false;
      }
      return true;
    } catch {
      return false;
    }
  }

  setState(s) {
    this.state = s;
    if (s === 'saved') this.savedTime = Date.now();
    this.paintStatus();
  }

  flush() {
    return this.saver.flush();
  }

  /** The way out of a failed save: drop the unsaved edits (back to the stored copy) so another note can open. Undo puts them back. */
  discard() {
    const lost = this.cur;
    this.saver.discard();
    const kept = this.stored ? this.notes[lost.id] : null;
    const back = kept ? { ...kept } : newNote({ chatKey: this.curKey, title: lost.title });
    this.cur = back;
    this.dirty = false;
    this.state = 'idle';
    this.paint();
    this.api.toast('Unsaved changes discarded.', 'warn', false, {
      label: 'Undo',
      run: () => {
        if (this.cur?.id !== back.id) return; // another note is open now
        this.touch({ title: lost.title, md: lost.md });
        this.paint();
      },
    });
  }

  /** chrome.storage.onChanged (called by the tools panel). Returns true when the view must be redrawn. */
  onStorage(changes) {
    const texts = Object.keys(changes).filter(isNoteBodyKey);
    if (!changes[NOTES_KEY] && !texts.length) return false;
    const known = Object.fromEntries(Object.values(this.notes).map((n) => [noteBodyKey(n.id), { md: n.md }]));
    for (const k of texts) known[k] = changes[k].newValue;
    this.notes = joinNotes(changes[NOTES_KEY] ? (changes[NOTES_KEY].newValue ?? {}) : notesIndex(this.notes), known);
    this.paintPickBtn();
    if (this.pick.open && this.listEl) this.paintList();
    if (!this.cur || !this.stored) return false;
    const editing = !!(this.ta?.matches(':focus') || this.titleEl?.matches(':focus'));
    const verdict = externalChange({ cur: this.cur, savedAt: this.savedAt, remote: this.notes[this.cur.id], dirty: this.dirty, editing });
    if (verdict === 'banner') {
      this.banner = true;
      this.paintBanner();
    }
    if (verdict === 'reload') {
      this.adopt(this.notes[this.cur.id], false);
      return true;
    }
    return false;
  }

  adopt(note, paint = true) {
    this.cur = { ...note };
    this.savedAt = note.updatedAt;
    this.dirty = false;
    this.banner = false;
    if (paint) this.paint();
  }

  onKey(e) {
    if (e.key !== 'Escape') return;
    // Escape closes the open picker or delete question first; the panel closes on the next one.
    if (this.confirm) this.setConfirm(false);
    else if (this.pick.open) this.setPicker(false, true);
    else return;
    e.stopPropagation();
    e.preventDefault();
  }

  // ----- drawing -----

  paint() {
    this.resetIo('strip');
    this.resetIo('read');
    const n = this.cur;
    this.titleEl = h('input', {
      class: 'n-title', type: 'text', 'aria-label': 'Note title', placeholder: 'Title', maxlength: 200, value: n.title,
      onInput: () => this.touch({ title: this.titleEl.value }),
      onBlur: () => this.saver.flush(),
    });
    this.statusEl = h('span', { class: 'status n-status', role: 'status' });
    this.statsEl = h('span', { class: 'n-stats' }); // not a live region: counts are not announced while typing
    this.retryBtn = h('button', { type: 'button', class: 'btn small', onClick: () => this.saver.retry() }, 'Retry');
    this.failEl = h('div', { class: 'bar n-fail', hidden: true }, h('span', { class: 'err', role: 'alert' }), this.retryBtn, h('button', { type: 'button', class: 'btn small ghost', onClick: () => navigator.clipboard?.writeText(this.ta.value).then(() => this.api.toast('Note text copied.'), () => {}) }, 'Copy text'), h('button', { type: 'button', class: 'btn small ghost', onClick: () => this.discard() }, 'Discard changes'));
    this.bannerEl = h('div', { class: 'bar n-banner', hidden: true }, h('span', {}, 'Changed in another tab.'), h('button', { type: 'button', class: 'btn small', onClick: () => this.adopt(this.notes[this.cur.id] ?? this.cur) }, 'Load latest'), h('button', { type: 'button', class: 'btn small ghost', onClick: () => this.keepMine() }, 'Keep mine'));
    this.pickBtn = h('button', { type: 'button', class: 'btn small', 'aria-expanded': 'false', 'aria-controls': 'ccp-note-picker', onClick: () => this.setPicker(!this.pick.open, true) });
    this.writeBtn = h('button', { type: 'button', class: 'btn small', onClick: () => this.setMode('write') }, 'Write');
    this.readBtn = h('button', { type: 'button', class: 'btn small', onClick: () => this.setMode('read') }, 'Read');
    this.pickerEl = h('div', { class: 'n-picker', id: 'ccp-note-picker', hidden: true });
    this.ta = h('textarea', {
      class: 'field n-ta', 'aria-label': 'Note text', placeholder: PLACEHOLDER, spellcheck: 'true', value: n.md,
      onInput: () => {
        if (this.imgMsg) this.setMsg('');
        this.touch({ md: this.ta.value });
        this.paintStrip();
      },
      onBlur: () => this.saver.flush(),
      onPaste: (e) => this.onPaste(e),
    });
    this.readEl = h('div', { class: 'scroll n-read', hidden: true, tabindex: '0', role: 'region', 'aria-label': 'Note, formatted' });
    this.stripEl = h('div', { class: 'n-strip' });
    this.msgEl = h('span', { class: 'err', role: 'alert' });
    this.msgRow = h('div', { class: 'bar n-fail', hidden: true }, this.msgEl, h('button', { type: 'button', class: 'btn small ghost', onClick: () => this.setMsg('') }, 'Dismiss'));
    this.footEl = h('div', { class: 'bar n-foot' });
    this.root.replaceChildren(
      h('div', { class: 'bar n-head' }, this.titleEl, this.statsEl, this.statusEl),
      this.failEl,
      this.msgRow,
      this.bannerEl,
      h('div', { class: 'bar' }, this.pickBtn, h('button', { type: 'button', class: 'btn small', onClick: () => this.newDraft() }, 'New note'), h('span', { class: 'spacer' }), h('div', { class: 'n-modes', role: 'group', 'aria-label': 'Note view' }, this.writeBtn, this.readBtn)),
      this.pickerEl,
      this.ta,
      this.readEl,
      this.stripEl,
      this.footEl,
    );
    this.paintStatus();
    this.paintStats();
    this.paintBanner();
    this.paintMode();
    this.paintStrip(true);
    this.paintFoot();
    this.paintPick();
    this.setMsg(this.imgMsg);
  }

  /** Show or clear the image message (a dismissible row under the title). */
  setMsg(text) {
    this.imgMsg = text;
    if (!this.msgEl) return;
    this.msgEl.textContent = text;
    this.msgRow.hidden = !text;
  }

  paintStatus() {
    if (!this.statusEl) return;
    const dead = !extensionAlive();
    const stamp = this.savedTime || (this.stored ? this.cur.updatedAt : 0);
    const failed = this.state === 'failed' || (dead && this.dirty);
    const kind = failed ? 'bad' : this.state === 'saving' ? 'run' : stamp ? 'ok' : '';
    this.statusEl.textContent = failed ? 'Failed' : this.state === 'saving' ? 'Saving' : stamp ? 'Saved on this device' : '';
    this.statusEl.className = `status n-status${kind ? ` ${kind}` : ''}`;
    this.statusEl.title = !failed && stamp && this.state !== 'saving' ? `Saved ${formatNoteTime(stamp)}` : '';
    this.statusEl.hidden = !kind;
    this.failEl.hidden = !(this.state === 'failed' || (dead && this.dirty));
    this.failEl.firstChild.textContent = dead ? 'Not saved. Reload the page to keep saving; your text is still here.' : 'Not saved: storage is full or unavailable.';
    this.retryBtn.hidden = dead; // a dead extension cannot save: Copy text and Discard stay
  }

  paintBanner() {
    if (this.bannerEl) this.bannerEl.hidden = !this.banner;
  }

  keepMine() {
    this.savedAt = this.notes[this.cur.id]?.updatedAt ?? this.savedAt;
    this.banner = false;
    this.paintBanner();
    this.touch({}); // write ours over theirs
  }

  setMode(mode) {
    this.mode = mode;
    this.paintMode();
    (mode === 'read' ? this.readEl : this.ta).focus({ preventScroll: true });
  }

  paintMode() {
    const read = this.mode === 'read';
    this.ta.hidden = read;
    this.readEl.hidden = !read;
    this.writeBtn.setAttribute('aria-pressed', String(!read));
    this.readBtn.setAttribute('aria-pressed', String(read));
    if (read) {
      // The formatted view is built only when asked for, from the same parser the .docx uses.
      this.resetIo('read');
      const md = this.cur.md.replace(MARK, '');
      this.readEl.replaceChildren(md.trim() ? blocksNode(parseMarkdown(md), (id, alt) => this.imageNode(id, alt, 'n-img', 'read')) : h('p', { class: 'empty' }, 'Nothing written yet. Switch to Write, then paste text or a screenshot.'));
    } else this.readEl.replaceChildren();
  }

  // ----- pictures -----

  /** An <img> that loads from storage only when it scrolls into view (a note can hold dozens). */
  imageNode(id, alt, cls, group) {
    const img = h('img', { class: cls, alt, decoding: 'async' });
    const load = async () => {
      const url = await this.urlFor(id);
      if (url) img.src = url;
      else img.replaceWith(h('span', { class: 'meta' }, `[image not found: ${alt}]`));
    };
    if (typeof IntersectionObserver === 'undefined') load();
    else {
      const io = (this.ios[group] ??= new IntersectionObserver(
        (entries) =>
          entries.forEach((en) => {
            if (!en.isIntersecting) return;
            io.unobserve(en.target);
            this.loaders.get(en.target)?.();
          }),
        { rootMargin: '200px' },
      ));
      this.loaders.set(img, load);
      io.observe(img);
    }
    return img;
  }

  resetIo(group) {
    this.ios[group]?.disconnect();
    this.ios[group] = null;
  }

  async urlFor(id) {
    if (this.urls.has(id)) return this.urls.get(id);
    const img = decodeDataUrl(await store.get(noteImgKey(id), null));
    if (!img) return null;
    const url = URL.createObjectURL(new Blob([img.bytes], { type: img.mime }));
    this.urls.set(id, url);
    return url;
  }

  /** The thumbnails of the pictures the text uses (redrawn only when that list changes). */
  paintStrip(force = false) {
    if (!this.stripEl) return;
    const ids = imageIds(this.ta.value);
    const sig = ids.join(',');
    if (!force && sig === this.stripSig) return;
    this.stripSig = sig;
    this.resetIo('strip');
    this.stripEl.hidden = !ids.length;
    this.stripEl.replaceChildren(
      ...ids.map((id, i) =>
        h('figure', { class: 'n-thumb' }, this.imageNode(id, `Image ${i + 1}`, 'n-thumb-img', 'strip'), h('button', { type: 'button', class: 'btn small ghost', 'aria-label': `Remove image ${i + 1} from the note`, onClick: () => this.removeImage(id) }, 'Remove')),
      ),
    );
  }

  removeImage(id) {
    const md = this.ta.value.replace(new RegExp(`!\\[[^\\]\\n]*\\]\\(ccp-img:${id}\\)\\n?`, 'g'), '');
    this.ta.value = md;
    this.touch({ md });
    this.paintStrip();
    if (this.mode === 'read') this.paintMode();
  }

  onPaste(e) {
    const dt = e.clipboardData;
    if (!dt) return;
    e.stopPropagation(); // claude.ai's own paste handlers are not for this box
    const text = dt.getData('text/plain');
    const files = clipboardImages(dt);
    if (files.length && !text.trim()) {
      e.preventDefault();
      this.addImages(files);
      return;
    }
    const md = htmlToMarkdown(dt.getData('text/html'));
    if (!md) return; // plain text: the browser pastes it as it is, and the input event saves it
    e.preventDefault();
    this.insert(md);
  }

  /** Put `text` at the caret; a block (or a picture) gets blank lines around it and the caret lands after it. */
  insert(text, block = isBlockText(text)) {
    const ta = this.ta;
    const [from, to] = [ta.selectionStart ?? ta.value.length, ta.selectionEnd ?? ta.value.length];
    ta.setRangeText(block ? spaced(text, ta.value.slice(0, from), ta.value.slice(to)) : text, from, to, 'end');
    this.touch({ md: ta.value });
    this.paintStrip();
  }

  async addImages(files) {
    this.setMsg('');
    const noteId = this.cur.id;
    for (const file of files) {
      const mark = `⟦Adding image ${(this.marks += 1)}…⟧`;
      this.insert(mark, true);
      try {
        const { dataUrl } = await shrinkImage(file);
        const id = newNoteId('i');
        if (!(await store.set(noteImgKey(id), dataUrl))) throw new Error('Could not store the image: browser storage is full or unavailable.');
        this.swap(noteId, mark, imageToken(id, file.name && file.name !== 'image.png' ? file.name.replace(/\.[^.]+$/, '') : 'Pasted image'));
      } catch (err) {
        this.swap(noteId, mark, '');
        this.setMsg(err?.message ?? 'Could not add the image.');
      }
    }
  }

  /** Replace the stand-in with `text` where it now is (the caret keeps its place). */
  swap(noteId, mark, text) {
    if (this.cur?.id !== noteId || !this.ta?.isConnected) return;
    const ta = this.ta;
    const i = ta.value.indexOf(mark);
    if (i < 0) return;
    const [s, e] = [ta.selectionStart, ta.selectionEnd];
    const shift = (p) => (p >= i + mark.length ? p + text.length - mark.length : p > i ? i + text.length : p);
    ta.value = ta.value.slice(0, i) + text + ta.value.slice(i + mark.length);
    ta.setSelectionRange(shift(s), shift(e));
    this.touch({ md: ta.value });
    this.paintStrip();
  }

  // ----- picker -----

  setPicker(open, focusToggle = false) {
    this.pick.open = open;
    this.paintPick();
    if (open) this.pickerEl.querySelector('input')?.focus();
    else if (focusToggle) this.pickBtn.focus();
  }

  /** The picker button: how many notes there are (a draft not yet written is not counted). */
  paintPickBtn() {
    if (!this.pickBtn) return;
    const open = this.pick.open;
    this.pickBtn.textContent = `Notes (${Object.keys(this.notes).length}) ${open ? '▴' : '▾'}`;
    this.pickBtn.setAttribute('aria-expanded', String(open));
  }

  paintPick() {
    const open = this.pick.open;
    this.paintPickBtn();
    this.pickerEl.hidden = !open;
    if (!open) return this.pickerEl.replaceChildren();
    const chip = (scope, label) => h('button', { type: 'button', class: `chip${this.pick.scope === scope ? ' on' : ''}`, 'aria-pressed': String(this.pick.scope === scope), onClick: () => ((this.pick.scope = scope), this.paintPick()) }, label);
    const search = h('input', { type: 'search', class: 'search grow', 'aria-label': 'Search notes', placeholder: 'Search notes', value: this.pick.query, onInput: () => ((this.pick.query = search.value), this.paintList()) });
    this.listEl = h('ul', { class: 'scroll n-list' });
    this.pickerEl.replaceChildren(h('div', { class: 'bar chips' }, chip('chat', 'This chat'), chip('all', 'All notes'), search), this.listEl);
    this.paintList();
  }

  paintList() {
    const key = conversationKey(location.pathname) ?? '';
    const merged = { ...this.notes, ...(this.stored && this.cur ? { [this.cur.id]: this.cur } : {}) };
    const rows = listNotes(merged, { chatKey: this.pick.scope === 'chat' ? key : '', query: this.pick.query });
    this.listEl.replaceChildren(
      ...(rows.length
        ? rows.map((n) => {
            const imgs = imageCount(n);
            return h(
              'li',
              {},
              h('button', { type: 'button', class: 'jump n-item', 'aria-current': n.id === this.cur?.id ? 'true' : null, onClick: () => this.choosePicked(n.id) }, h('span', { class: 'n-item-title' }, displayTitle(n)), h('span', { class: 'meta' }, `${formatNoteDate(n.updatedAt)}${imgs ? ` · ${imgs} image${imgs === 1 ? '' : 's'}` : ''}`)),
            );
          })
        : [h('li', { class: 'empty' }, this.pick.query ? 'No notes match this search. Try All notes.' : this.pick.scope === 'chat' ? 'No note for this chat yet. Press New note to start one.' : 'No notes yet. Press New note to start one.')]),
    );
  }

  async choosePicked(id) {
    const note = this.notes[id];
    if (!note) return;
    if (!(await this.open({ note: { ...note }, stored: true }, conversationKey(location.pathname) ?? '', true))) return this.api.toast('Not saved yet, so this note stays open. Press Retry, or Discard changes.', 'warn');
    this.pick.open = false;
    this.mode = 'write';
    this.paint();
    this.ta.focus({ preventScroll: true });
  }

  async newDraft() {
    const key = conversationKey(location.pathname) ?? '';
    if (!(await this.open({ note: newNote({ chatKey: key, title: '' }), stored: false }, key, true))) return this.api.toast('Not saved yet, so this note stays open. Press Retry, or Discard changes.', 'warn');
    this.pick.open = false;
    this.mode = 'write';
    this.paint();
    this.titleEl.focus({ preventScroll: true });
  }

  // ----- footer: export and delete -----

  paintFoot() {
    if (!this.footEl) return;
    if (this.confirm) {
      this.footEl.replaceChildren(
        h('span', { role: 'alert' }, 'Delete this note and its pictures?'),
        h('button', { type: 'button', class: 'btn small danger', onClick: () => this.remove() }, 'Delete'),
        h('button', { type: 'button', class: 'btn small', onClick: () => this.setConfirm(false) }, 'Cancel'),
      );
      this.footEl.querySelector('button.btn.small:last-child')?.focus();
      return;
    }
    const has = this.stored || this.cur.md.trim() || this.cur.title.trim();
    const dl = (scope, label) => h('button', { type: 'button', class: `btn small ${scope === 'all' ? 'primary' : 'ghost'}`, disabled: !!this.busy || (scope === 'one' && !has), onClick: () => this.exportDocx(scope === 'all') }, this.busy === scope ? 'Preparing…' : label);
    this.footEl.replaceChildren(dl('all', 'Download all notes .docx'), dl('one', 'Download this note .docx'), h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'btn small ghost danger', disabled: !this.stored, onClick: () => this.setConfirm(true) }, 'Delete'));
  }

  setConfirm(on) {
    this.confirm = on;
    this.paintFoot();
    if (!on) this.footEl.querySelector('button.danger')?.focus();
  }

  async exportDocx(all) {
    this.busy = all ? 'all' : 'one';
    this.paintFoot();
    try {
      await this.saver.flush();
      const stored = await loadNotes();
      // What is on screen wins over the stored copy (a draft with text is included too).
      if (this.cur && (this.stored || this.cur.md.trim() || this.cur.title.trim())) stored[this.cur.id] = this.snapshot();
      const notes = all ? Object.values(stored) : [stored[this.cur.id]];
      if (!notes.length || !notes[0]) throw new Error('there is nothing to export yet.');
      download(all ? 'learning-notes.docx' : safeFileName(displayTitle(notes[0]), 'docx'), await notesDocx(notes, { titlePage: all }), DOCX_MIME);
      this.api.toast(all ? 'Downloading all notes.' : 'Downloading this note.');
    } catch (e) {
      this.api.toast(`Could not make the .docx: ${e?.message ?? e}`, 'error');
    } finally {
      this.busy = '';
      this.paintFoot();
    }
  }

  async remove() {
    const note = this.snapshot();
    try {
      await this.saver.flush();
      const all = await loadNotes();
      const ids = unusedImages(all, note.images, note.id);
      const keep = await chrome.storage.local.get(ids.map(noteImgKey)); // for Undo
      delete all[note.id];
      if (!(await store.set(NOTES_KEY, notesIndex(all)))) throw new Error('browser storage is unavailable.');
      await chrome.storage.local.remove([noteBodyKey(note.id), ...ids.map(noteImgKey)]).catch(() => {});
      this.stored = false;
      this.dirty = false;
      this.cur = null;
      this.confirm = false;
      const key = conversationKey(location.pathname) ?? '';
      this.notes = all;
      await this.open(this.choose(key), key, false);
      this.paint();
      this.api.toast('Note deleted.', 'ok', false, { label: 'Undo', run: () => this.undelete(note, keep) });
    } catch (e) {
      this.confirm = false;
      this.paintFoot();
      this.api.toast(`Could not delete the note: ${e?.message ?? e}`, 'error');
    }
  }

  async undelete(note, keep) {
    try {
      await chrome.storage.local.set(keep);
      const all = await loadNotes();
      all[note.id] = note;
      if (!(await setMany(noteWrite(all, note)))) throw new Error('browser storage is unavailable.');
      this.notes = all;
      await this.open({ note: { ...note }, stored: true }, conversationKey(location.pathname) ?? '', true);
      this.paint();
      this.api.toast('Note restored.');
    } catch (e) {
      this.api.toast(`Could not restore the note: ${e?.message ?? e}`, 'error');
    }
  }
}

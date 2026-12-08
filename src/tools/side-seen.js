// Page side of "never typed twice": a side chat (code helper, doubts) claims a question's id before typing it.
// A handover the browser retried after a lost reply, even into a reloaded page, then finds the id taken.
import { claimId } from '../prep/side-transport.js';
import { store } from './dom.js';

const KEY = 'ccpSideSeen';
const mine = new Set(); // this page's claims, checked first (no storage round trip between two quick repeats)

/** True when this page may type question `id` (first time seen); false for a repeat. No id: always true. @param {string | undefined} id */
export async function claimQuestion(id) {
  if (!id) return true;
  if (mine.has(id)) return false;
  mine.add(id);
  try {
    const next = claimId(await store.read(KEY, {}), id);
    if (!next) return false;
    await chrome.storage.local.set({ [KEY]: next });
  } catch {}
  return true;
}

const inflight = new Map(); // id -> the first handover's result, while it is handled and a minute after a success

/**
 * A repeat of a handover this page is still handling (or just handled successfully) gets the first one's result.
 * A failure is forgotten at once: the background's retry after reloading the page must run again, not get the
 * old "no message box" back (claimQuestion still stops a second typing).
 * @template T @param {string | undefined} id @param {() => Promise<T>} run @returns {Promise<T>}
 */
export function onceFor(id, run) {
  if (!id) return run();
  if (!inflight.has(id)) {
    const p = run();
    inflight.set(id, p);
    const drop = () => inflight.get(id) === p && inflight.delete(id);
    p.then((r) => (/** @type {any} */ (r)?.ok === false ? drop() : setTimeout(drop, 60000)), drop);
  }
  return inflight.get(id);
}

const SENT = 'ccpSideSent';

/** The question with this id reached Send in this side chat (so a repeat may say "done" rather than "check the box"). */
export async function markSent(id) {
  if (!id) return;
  try {
    const now = Date.now();
    /** @type {Record<string, number>} */
    const sent = await store.read(SENT, {});
    for (const [k, at] of Object.entries(sent)) if (now - at > 3600000) delete sent[k];
    sent[id] = now;
    await chrome.storage.local.set({ [SENT]: sent });
  } catch {}
}

/**
 * The answer to a repeat of a question this side chat already claimed: done when it was sent; otherwise the
 * page stopped between typing and Send (a reload or crash), so the learner is told to check the box rather
 * than being told it went through. The question is never typed a second time.
 * @param {string | undefined} id @param {string} where "helper chat" | "doubts chat"
 */
export async function repeatResult(id, where) {
  try {
    if ((await store.read(SENT, {}))[/** @type {string} */ (id)]) return { ok: true, duplicate: true };
  } catch {
    return { ok: true, duplicate: true };
  }
  return { ok: false, duplicate: true, error: `The question may be in the ${where}'s message box but was not sent. Check that box and press Send there.` };
}

/** Typing failed before anything reached the box: the question may be handed over again. @param {string | undefined} id */
export async function releaseQuestion(id) {
  if (!id) return;
  mine.delete(id);
  try {
    /** @type {Record<string, number>} */
    const seen = await store.read(KEY, {});
    if (seen[id] == null) return;
    delete seen[id];
    await chrome.storage.local.set({ [KEY]: seen });
  } catch {}
}

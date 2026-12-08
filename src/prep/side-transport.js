// How a question reaches a side chat (code helper, doubts) across browser hiccups: a page still loading or
// reloading, a background script Firefox put to sleep mid-ask. Pure (test/unit/side-transport.test.mjs).

const text = (e) => String(e?.message ?? e ?? '');

/** Nobody was listening (page script not loaded yet, page reloading, background asleep): nothing was delivered. */
export const isUnreachable = (e) => /Receiving end does not exist|Could not establish connection/i.test(text(e));

/** The connection broke after the message went out: it may or may not have been acted on. */
export const isInterrupted = (e) => /message (port|channel) closed|Message manager disconnected|went out of scope|disconnected port/i.test(text(e));

/** A browser error in plain words, for the card or toast; any other message is returned as it is. */
export function plainError(e, chat = 'helper chat') {
  const m = text(e);
  if (/Extension context invalidated/i.test(m)) return 'Claude Chat Plus was updated. Refresh this tab, then ask again.';
  if (isUnreachable(m)) return `Could not reach your ${chat}: its page was still loading. Ask again (it is never sent twice).`;
  if (isInterrupted(m)) return `The connection to your ${chat} broke while asking. Ask again (it is never sent twice).`;
  return m || `Could not reach your ${chat}.`;
}

/**
 * Run `call` while `ping` fires every `everyMs`. Firefox stops a background script that has received no message for
 * 30 seconds, even while it still owes a reply; each ping counts as one.
 * @template T @param {() => Promise<T>} call @param {() => unknown} ping
 */
export async function withKeepalive(call, ping, everyMs = 5000, timers = globalThis) {
  const id = timers.setInterval(() => {
    try {
      Promise.resolve(ping()).catch(() => {});
    } catch {}
  }, everyMs);
  try {
    return await call();
  } finally {
    timers.clearInterval(id);
  }
}

/**
 * Send, and send again when the other side could not be reached, after `ready(attempt)` says it is back (false
 * stops early). `idempotent`: the receiver ignores a repeat (questions carry an id), so a connection that broke
 * mid-way is retried too. At most `tries` sends; the last error is thrown.
 * @template T @param {() => Promise<T>} send
 * @param {{ ready?: (attempt: number) => Promise<boolean> | boolean, tries?: number, idempotent?: boolean }} [opts]
 */
export async function sendWithRetry(send, { ready = () => true, tries = 3, idempotent = false } = {}) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      return await send();
    } catch (e) {
      last = e;
      if (!(isUnreachable(e) || (idempotent && isInterrupted(e)))) throw e;
      if (i === tries - 1 || !(await ready(i))) break;
    }
  }
  throw last;
}

/**
 * Ids a side chat has already typed, oldest dropped after `keepMs`: `seen` is the stored map { id: time }.
 * Returns the map to store, or null when `id` is already in it (a repeat of a delivered question).
 * @param {Record<string, number>} seen @param {string} id
 */
export function claimId(seen, id, now = Date.now(), keepMs = 60 * 60 * 1000) {
  if (seen[id] != null) return null;
  const next = Object.fromEntries(Object.entries(seen).filter(([, t]) => now - t < keepMs));
  next[id] = now;
  return next;
}

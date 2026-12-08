// Page side of the code-helper chat (see src/background/helper.js): in the helper tab, put the question in
// Claude's box, press Send, then stream Claude's reply into chrome.storage (replyKey(id)) for the
// workspace that asked. Driven by DOM mutations, not polling timers: the helper window is minimised, and
// Chrome throttles timers in hidden pages to as little as once a minute.
import { assistantTurns as assistants, composerBox, isStreaming, conversationId } from './page.js';
import { toMarkdown } from './markdown.js';
import { replyKey } from '../prep/helper-message.js';
import { routeOf } from './route.js';
import { claimQuestion, releaseQuestion, onceFor, markSent, repeatResult } from './side-seen.js';

const MAX_MS = 5 * 60 * 1000;
const BUSY_MS = 3 * 60 * 1000; // longest wait for the previous answer before a new question is typed
const WRITE_EVERY_MS = 300; // streaming updates to the workspace, at most ~3 a second
const COMPOSER_MS = 30000;

// The answer is kept per chat address: if this window is moved to another chat (the lesson, say), that
// chat is asked about afresh instead of inheriting "helper". A page with no address yet (/new) is always
// asked; every answer is dropped when the helper links change.
const helperByConv = new Map(); // conv -> Promise<boolean>
chrome.storage.onChanged.addListener((c, area) => area === 'local' && c.ccpHelperLinks && helperByConv.clear());
const markHelper = (conv) => conv != null && helperByConv.set(conv, Promise.resolve(true));

/** Is this tab a code-helper chat? Asked once per chat address. */
export function isHelperTab() {
  pendingFirst?.();
  const conv = conversationId();
  const known = conv != null && helperByConv.get(conv);
  if (known) return known;
  const p = chrome.runtime.sendMessage({ type: 'helper:whoami', conv }).then((r) => !!r?.helper, () => false);
  if (conv != null) helperByConv.set(conv, p);
  return p;
}

const put = (id, value) => chrome.storage.local.set({ [replyKey(id)]: { ...value, at: Date.now() } }).catch(() => {});

/**
 * Resolve with test()'s value once it is truthy (or null after `ms`), re-checked on DOM mutations of
 * document.body, not by polling. test(records) gets the mutation records (none on the first check).
 */
function whenTrue(test, ms, observeOptions) {
  const now = test();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const obs = new MutationObserver((records) => {
      const v = test(records);
      if (v) done(v);
    });
    const timer = setTimeout(() => done(null), ms);
    const done = (v) => {
      obs.disconnect();
      clearTimeout(timer);
      resolve(v);
    };
    obs.observe(document.body, observeOptions);
  });
}

/**
 * Resolve true once Claude is not writing an answer (or false after `ms`). Streaming ends when the flag flips
 * or its element goes away, so only attribute changes and removals are re-checked (not every added node).
 */
const whenIdle = (ms) =>
  whenTrue((records) => (!records || records.some((r) => r.type === 'attributes' || r.removedNodes.length)) && !isStreaming(), ms, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-is-streaming'],
  }).then(Boolean);

/**
 * A first question was sent from /new: report the chat's address once claude.ai gives it one, so later
 * questions reopen this chat. Only the first address seen after Send counts; the background also checks it.
 */
let pendingFirst = null; // runs the check now (isHelperTab may ask before the observer has fired)
let createdConv = null; // the chat this page created for a first question (helper:created)
function reportNewChat(lesson, convAtSend) {
  let reported = null;
  const report = (conv) => chrome.runtime.sendMessage({ type: 'helper:conv', lesson, conv }).catch(() => {});
  const stop = () => {
    obs.disconnect();
    clearTimeout(timer);
    if (pendingFirst === check) pendingFirst = null;
  };
  let lastPath = null; // the address only changes with the path: skip the lookup while it stays put
  const check = () => {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    const conv = conversationId();
    if (!conv || conv === convAtSend) return;
    stop();
    reported = conv;
    createdConv = conv;
    markHelper(conv);
    report(conv);
  };
  const obs = new MutationObserver(check);
  const timer = setTimeout(stop, MAX_MS);
  obs.observe(document.body, { childList: true, subtree: true });
  pendingFirst = check;
  // Called when the answer is done: send the same address again in case the first report was lost.
  return () => reported && report(reported);
}

/** Wait for Claude's next reply after `before` assistant messages; report it as it streams. */
function streamReply(id, before, onDone) {
  let replied = false;
  let last = '';
  let lastWrite = 0;
  let quiet = null;
  const started = Date.now();
  // The whole body: a first question moves /new to /chat/<id>, and claude.ai can swap <main> on the way,
  // which left an observer on the old <main> waiting for an answer that never came.
  const root = document.body;
  const finish = (value) => {
    obs.disconnect();
    clearTimeout(quiet);
    put(id, value);
    onDone?.();
  };
  const final = () => {
    if (isStreaming()) return;
    const el = assistants().pop()?.el; // gone if the page navigated meanwhile: report what was read
    finish({ done: true, markdown: el ? toMarkdown(el) : last });
  };
  let reply = null; // the answer's element, found once (not re-found on every streamed character)
  const check = (records = []) => {
    if (Date.now() - started > MAX_MS) return finish({ done: true, markdown: last, error: last ? null : 'Claude did not answer in 5 minutes.' });
    // Until the reply exists only added nodes or the streaming flag can matter; text edits cannot.
    if (!replied && records.length && !records.some((r) => r.type === 'attributes' || r.addedNodes?.length)) return;
    if (!reply?.isConnected) {
      const list = assistants();
      if (list.length <= before) return;
      reply = list[list.length - 1].el;
    }
    replied = true;
    clearTimeout(quiet);
    // Finished = not streaming and no change for a moment (claude.ai flips the flag before the last paint).
    if (!isStreaming()) quiet = setTimeout(final, 700);
    if (Date.now() - lastWrite < WRITE_EVERY_MS) return; // final() re-reads the whole answer, so nothing is lost
    const md = toMarkdown(reply);
    if (md === last) return;
    last = md;
    lastWrite = Date.now();
    put(id, { done: false, markdown: md });
  };
  const obs = new MutationObserver(check);
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-is-streaming'] });
  check();
}

/** Registered before anything in the page is awaited (src/tools/index.js), so side:ready means this can answer. */
export function startHelperTab(api) {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'helper:created') {
      pendingFirst?.();
      reply({ conv: createdConv });
      return false;
    }
    if (msg?.type !== 'helper:deliver') return false;
    // A repeat while the first handover is still being handled here waits for, and shares, its result.
    onceFor(msg.id, async () => {
      markHelper(conversationId());
      // A background page loads slowly (throttled): wait for the same box insert() will type into.
      const box = await whenTrue(() => composerBox(api), COMPOSER_MS, { childList: true, subtree: true });
      if (/^\/login/.test(location.pathname)) return { ok: false, error: 'The helper chat is asking you to sign in to claude.ai. Sign in there (Show helper chat), then ask again.' };
      if (!box) return { ok: false, noComposer: true, error: 'The helper chat\'s message box did not appear. Show helper chat, check it has loaded, then ask again.' };
      // Typing while Claude still answers the previous question leaves the text stuck in the box (Send is
      // off), and the next question would be sent glued to it: wait for the answer to finish first.
      if (!(await whenIdle(BUSY_MS))) return { ok: false, error: 'Claude is still answering the previous question in the helper chat. Ask again when it finishes.' };
      // Known helper chat: only that address. No address yet: only a fresh /new page, never an existing chat.
      const moved = msg.expectConv ? conversationId() !== msg.expectConv : routeOf(location.pathname).kind !== 'new';
      if (moved) return { ok: false, error: 'The code-helper tab is showing a different chat now, so nothing was sent. Ask again to reopen the helper chat.' };
      // A handover sent again (its reply was lost on the way back) is answered, never typed a second time.
      if (!(await claimQuestion(msg.id))) return repeatResult(msg.id, 'helper chat');
      const before = assistants().length;
      const conv = conversationId(); // before Send: a new chat gets its address when Send is pressed
      try {
        await api.insert(msg.text);
      } catch (e) {
        await releaseQuestion(msg.id);
        return { ok: false, noComposer: true, error: e?.message ?? String(e) };
      }
      if (!(await api.send())) return { ok: false, error: 'The question is in the helper chat\'s message box, but Send was not available (Claude may still be answering an earlier question).' };
      await markSent(msg.id);
      // Only a first question (sent from /new, no known address) reports the chat it created.
      const onDone = msg.expectConv || conv ? null : reportNewChat(msg.lesson, conv);
      streamReply(msg.id, before, onDone);
      return { ok: true };
    }).then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
}

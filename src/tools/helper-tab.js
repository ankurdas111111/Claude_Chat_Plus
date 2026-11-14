// Page side of the code-helper chat (see src/background/helper.js): in the helper tab, put the question in
// Claude's box, press Send, then stream Claude's reply into chrome.storage (replyKey(id)) for the
// workspace that asked. Driven by DOM mutations, not polling timers: the helper window is minimised, and
// Chrome throttles timers in hidden pages to as little as once a minute.
import { listTurns, isStreaming, conversationId } from './page.js';
import { toMarkdown } from './markdown.js';
import { replyKey } from '../prep/helper-message.js';

const MAX_MS = 5 * 60 * 1000;
const WRITE_EVERY_MS = 300; // streaming updates to the workspace, at most ~3 a second
const COMPOSER = 'div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"]';

let helperP = null;

/** Is this tab a code-helper chat? Asked once per page. */
export function isHelperTab() {
  helperP ??= chrome.runtime
    .sendMessage({ type: 'helper:whoami', conv: conversationId() })
    .then((r) => !!r?.helper, () => false);
  return helperP;
}

const assistants = () => listTurns().filter((t) => t.role === 'assistant');
const put = (id, value) => chrome.storage.local.set({ [replyKey(id)]: { ...value, at: Date.now() } }).catch(() => {});

/** Resolve with the element once `selector` matches (or null after `ms`), without polling. */
function whenPresent(selector, ms) {
  const found = document.querySelector(selector);
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    const obs = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) done(el);
    });
    const timer = setTimeout(() => done(null), ms);
    const done = (el) => {
      obs.disconnect();
      clearTimeout(timer);
      resolve(el);
    };
    obs.observe(document.body, { childList: true, subtree: true });
  });
}

/** Wait for Claude's next reply after `before` assistant messages; report it as it streams. */
function streamReply(id, before, convAtSend) {
  let replied = false;
  let last = '';
  let lastWrite = 0;
  let quiet = null;
  const started = Date.now();
  const root = document.querySelector('main') ?? document.body;
  const finish = (value) => {
    obs.disconnect();
    clearTimeout(quiet);
    put(id, value);
    // A brand-new chat has its address now: remember it so later questions reopen the same chat.
    if (conversationId() !== convAtSend) chrome.runtime.sendMessage({ type: 'helper:whoami', conv: conversationId() }).catch(() => {});
  };
  const final = () => {
    if (isStreaming()) return;
    const el = assistants().pop()?.el; // gone if the page navigated meanwhile: report what was read
    finish({ done: true, markdown: el ? toMarkdown(el) : last });
  };
  const check = (records = []) => {
    if (Date.now() - started > MAX_MS) return finish({ done: true, markdown: last, error: last ? null : 'Claude did not answer in 5 minutes.' });
    // Until the reply exists only added nodes or the streaming flag can matter; text edits cannot.
    if (!replied && records.length && !records.some((r) => r.type === 'attributes' || r.addedNodes?.length)) return;
    const list = assistants();
    if (list.length <= before) return;
    replied = true;
    clearTimeout(quiet);
    // Finished = not streaming and no change for a moment (claude.ai flips the flag before the last paint).
    if (!isStreaming()) quiet = setTimeout(final, 700);
    if (Date.now() - lastWrite < WRITE_EVERY_MS) return; // final() re-reads the whole answer, so nothing is lost
    const md = toMarkdown(list[list.length - 1].el);
    if (md === last) return;
    last = md;
    lastWrite = Date.now();
    put(id, { done: false, markdown: md });
  };
  const obs = new MutationObserver(check);
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-is-streaming'] });
  check();
}

export function startHelperTab(api) {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'helper:deliver') return false;
    (async () => {
      helperP = Promise.resolve(true);
      await whenPresent(COMPOSER, 10000);
      if (/^\/login/.test(location.pathname)) return { ok: false, error: 'The helper chat is asking you to sign in to claude.ai. Sign in there (Show helper chat), then ask again.' };
      if (msg.expectConv && conversationId() !== msg.expectConv) return { ok: false, error: 'The helper window is showing a different chat now, so nothing was sent. Ask again to reopen the helper chat.' };
      const before = assistants().length;
      const conv = conversationId(); // before Send: a new chat gets its address when Send is pressed
      await api.insert(msg.text);
      if (!(await api.send())) return { ok: false, error: 'The question is in the helper chat\'s message box, but Send was not available (Claude may still be answering an earlier question).' };
      streamReply(msg.id, before, conv);
      return { ok: true };
    })().then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
}

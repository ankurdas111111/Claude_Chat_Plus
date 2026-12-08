import test from 'node:test';
import assert from 'node:assert/strict';
import { isUnreachable, isInterrupted, plainError, withKeepalive, sendWithRetry, claimId } from '../../src/prep/side-transport.js';

const UNREACHABLE = new Error('Could not establish connection. Receiving end does not exist.');
const CLOSED = new Error('The message port closed before a response was received.');

test('browser errors are told apart: never delivered vs broken mid-way vs anything else', () => {
  assert.ok(isUnreachable(UNREACHABLE) && !isInterrupted(UNREACHABLE));
  assert.ok(isInterrupted(CLOSED) && !isUnreachable(CLOSED));
  assert.ok(isInterrupted('Message manager disconnected'));
  // Chrome, when the background stops while it still owes the reply (seen in the e2e run).
  assert.ok(isInterrupted('A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received'));
  assert.ok(isInterrupted('Promised response from onMessage listener went out of scope'));
  assert.ok(!isUnreachable('The doubt is in the message box, but Send was not available.'));
});

test('plainError: the raw browser text never reaches the card', () => {
  assert.doesNotMatch(plainError(UNREACHABLE, 'code-helper chat'), /Receiving end/);
  assert.match(plainError(UNREACHABLE, 'code-helper chat'), /code-helper chat.*never sent twice/);
  assert.match(plainError(CLOSED, 'doubts chat'), /doubts chat/);
  assert.match(plainError(new Error('Extension context invalidated.')), /Refresh this tab/);
  assert.equal(plainError('Claude is still answering.'), 'Claude is still answering.');
  assert.match(plainError(''), /Could not reach/);
});

test('sendWithRetry: a page that was not listening yet gets the message once it is ready', async () => {
  let calls = 0;
  const waits = [];
  const res = await sendWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw UNREACHABLE;
      return { ok: true };
    },
    { ready: (i) => (waits.push(i), true) },
  );
  assert.deepEqual(res, { ok: true });
  assert.equal(calls, 3);
  assert.deepEqual(waits, [0, 1]);
});

test('sendWithRetry: a lost reply is retried only when the receiver ignores repeats', async () => {
  let calls = 0;
  const send = async () => {
    calls += 1;
    if (calls === 1) throw CLOSED;
    return 'second';
  };
  await assert.rejects(sendWithRetry(send), /message port closed/);
  assert.equal(calls, 1);
  calls = 0;
  assert.equal(await sendWithRetry(send, { idempotent: true }), 'second');
});

test('sendWithRetry: stops at the try limit, when the page never comes back, and on ordinary errors', async () => {
  let calls = 0;
  const always = async () => {
    calls += 1;
    throw UNREACHABLE;
  };
  await assert.rejects(sendWithRetry(always, { tries: 3 }), /Receiving end/);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(sendWithRetry(always, { ready: () => false }), /Receiving end/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(
    sendWithRetry(async () => {
      calls += 1;
      throw new Error('Invalid tab ID: 7');
    }),
    /Invalid tab/,
  );
  assert.equal(calls, 1);
});

test('withKeepalive: pings while the call runs, stops after, and a failing ping is ignored', async () => {
  const timers = { fns: new Map(), next: 1, setInterval(fn) { const id = this.next++; this.fns.set(id, fn); return id; }, clearInterval(id) { this.fns.delete(id); } };
  let pings = 0;
  let finish;
  const run = withKeepalive(
    () =>
      new Promise((r) => {
        finish = r;
      }),
    () => {
      pings += 1;
      if (pings === 2) throw new Error('background asleep');
      return Promise.reject(new Error('no reply'));
    },
    5000,
    timers,
  );
  for (const fn of timers.fns.values()) fn(), fn(), fn();
  assert.equal(pings, 3);
  finish('answer');
  assert.equal(await run, 'answer');
  assert.equal(timers.fns.size, 0);
});

test('claimId: a question id is taken once; old ids are dropped', () => {
  const t0 = 1_000_000;
  const first = claimId({}, 'q1', t0);
  assert.deepEqual(first, { q1: t0 });
  assert.equal(claimId(first, 'q1', t0 + 5), null);
  const later = claimId({ ...first, old: t0 - 2 * 60 * 60 * 1000 }, 'q2', t0 + 10);
  assert.deepEqual(Object.keys(later).sort(), ['q1', 'q2']);
});

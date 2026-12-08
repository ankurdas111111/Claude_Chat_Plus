// A page asking the background to hand a question to a side chat (code helper, doubts). The handover can take
// a minute (a chat page to open and load): the page keeps Firefox's background awake meanwhile, and asks again if
// the background was asleep or restarted on the way. Questions carry an id, so asking again never types twice.
import { sendWithRetry, withKeepalive } from '../prep/side-transport.js';

export const pause = (ms) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });

/** @param {{ type: string, id: string } & Record<string, unknown>} msg */
export function askBackground(msg) {
  return withKeepalive(
    () => sendWithRetry(() => chrome.runtime.sendMessage(msg), { ready: () => pause(700).then(() => true), idempotent: true }),
    () => chrome.runtime.sendMessage({ type: 'side:keepalive' }),
  );
}

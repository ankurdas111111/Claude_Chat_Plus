// Minimal raw CDP client for the user's own Chrome (Playwright's connectOverCDP hangs attaching to every
// target of a large real profile). Attaches only to the tab it is asked about.
//   node dev/rawcdp.mjs <script.mjs> [arg]   script exports default async (cdp, arg) => result
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [port, wsPath] = fs.readFileSync(path.join(os.homedir(), 'Library/Application Support/Google/Chrome/DevToolsActivePort'), 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
let id = 0;
const pending = new Map();
const listeners = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(`${msg.error.message} ${msg.error.data ?? ''}`)) : resolve(msg.result);
  } else listeners.forEach((f) => f(msg));
};
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = () => rej(new Error('websocket error'));
  setTimeout(() => rej(new Error('no connection in 300 s (approve the prompt in Chrome)')), 300000);
});

const cdp = {
  send(method, params = {}, sessionId) {
    const n = ++id;
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => {
      pending.set(n, { resolve, reject });
      setTimeout(() => pending.has(n) && (pending.delete(n), reject(new Error(`${method} timed out`))), 60000);
    });
  },
  on(fn) {
    listeners.push(fn);
  },
  async targets() {
    return (await this.send('Target.getTargets')).targetInfos;
  },
  async attach(targetId) {
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    await this.send('Runtime.enable', {}, sessionId);
    return sessionId;
  },
  /** Evaluate an expression (or a function source + args) in the page's main world. */
  async eval(sessionId, fn, ...args) {
    const expression = typeof fn === 'function' ? `(${fn})(...${JSON.stringify(args)})` : fn;
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  },
  sleep: (ms) => new Promise((r) => {
      setTimeout(r, ms);
    }),
};

const mod = await import(pathToFileURL(path.resolve(process.argv[2])).href + `?t=${Date.now()}`);
try {
  const out = await mod.default(cdp, process.argv[3]);
  if (out !== undefined) console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  ws.close();
}

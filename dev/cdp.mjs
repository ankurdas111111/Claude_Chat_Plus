// Run a snippet against the dev browser: node dev/cdp.mjs <file.js>  (file exports default async (page, ctx) => result)
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
import fs from 'node:fs';
import os from 'node:os';
// Default: the user's own Chrome (chrome://inspect/#remote-debugging -> DevToolsActivePort).
// CCP_CDP=http://localhost:9333 targets the Playwright dev browser instead (dev/launch.mjs).
function endpoint() {
  if (process.env.CCP_CDP) return process.env.CCP_CDP;
  const f = path.join(os.homedir(), 'Library/Application Support/Google/Chrome/DevToolsActivePort');
  const [port, wsPath] = fs.readFileSync(f, 'utf8').trim().split('\n');
  return `ws://127.0.0.1:${port}${wsPath}`;
}
const browser = await chromium.connectOverCDP(endpoint(), { timeout: 180000 });
const ctx = browser.contexts()[0];
const pages = browser.contexts().flatMap((c) => c.pages());
const page = pages.find((p) => /^https:\/\/claude\.ai\/(new|chat\/)/.test(p.url())) ?? pages.find((p) => p.url().startsWith('https://claude.ai')) ?? null;
const mod = await import(pathToFileURL(path.resolve(process.argv[2])).href);
try {
  const out = await mod.default(page, ctx, browser);
  if (out !== undefined) console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
} finally {
  await browser.close().catch(() => {}); // disconnect only
}

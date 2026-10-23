// Run a snippet against the dev browser: node dev/cdp.mjs <file.js>  (file exports default async (page, ctx) => result)
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://localhost:9333');
const ctx = browser.contexts()[0];
const page = ctx.pages().find((p) => p.url().startsWith('https://claude.ai')) ?? ctx.pages()[0];
const mod = await import(pathToFileURL(path.resolve(process.argv[2])).href);
try {
  const out = await mod.default(page, ctx, browser);
  if (out !== undefined) console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
} finally {
  await browser.close().catch(() => {}); // disconnect only
}

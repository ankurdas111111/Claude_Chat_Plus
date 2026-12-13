// claude.ai's own saved copy of the open chat (same site, your signed-in session): every message exactly as Claude
// wrote it, so ⇣ Collect does not depend on how the page happens to draw code. Read-only; nothing leaves the page.
import { routeOf } from './route.js';

const ID = /^[\w-]{1,80}$/;
let orgId = null; // the organization that answered last time

/** Firefox content scripts fetch as the extension unless they use content.fetch (then as the page itself). */
function pageFetch(url) {
  const c = /** @type {any} */ (globalThis).content;
  return typeof c?.fetch === 'function' ? c.fetch(url) : fetch(url, { credentials: 'include' });
}

async function getJson(path, ms = 15000) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('claude.ai did not answer')), ms);
  });
  try {
    const res = await Promise.race([pageFetch(`${location.origin}${path}`), late]);
    if (!res.ok) throw new Error(`claude.ai answered ${res.status}`);
    const text = await res.text();
    const date = Date.parse(res.headers.get('date') ?? '');
    return { data: JSON.parse(text), skew: Number.isFinite(date) ? date - Date.now() : 0 };
  } finally {
    clearTimeout(timer);
  }
}

const cookieOrg = () => /(?:^|;\s*)lastActiveOrg=([\w-]+)/.exec(document.cookie)?.[1] ?? null;

/**
 * The open chat as claude.ai saved it: { conv, skew } (skew = claude.ai's clock minus this one, in ms), or null on a
 * page that is not a plain chat (Cowork, Claude Code). Throws when claude.ai cannot be read.
 */
export async function savedConversation() {
  const { kind, id } = routeOf(location.pathname);
  if (kind !== 'chat' || !ID.test(id ?? '')) return null;
  const query = `/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`;
  const tried = new Set();
  let last = null;
  const attempt = async (org) => {
    if (!org || tried.has(org) || !ID.test(org)) return null;
    tried.add(org);
    try {
      const r = await getJson(`/api/organizations/${org}${query}`);
      if (!Array.isArray(r.data?.chat_messages)) throw new Error('claude.ai sent something unexpected');
      orgId = org;
      return { conv: r.data, skew: r.skew };
    } catch (err) {
      last = err;
      return null;
    }
  };
  for (const org of [orgId, cookieOrg()]) {
    const r = await attempt(org);
    if (r) return r;
  }
  const { data } = await getJson('/api/organizations');
  for (const org of (Array.isArray(data) ? data : []).map((o) => o?.uuid).slice(0, 5)) {
    const r = await attempt(org);
    if (r) return r;
  }
  throw last ?? new Error('this chat was not found');
}

// Which claude.ai pages are conversations, and how each one is keyed in storage. The only place that
// knows claude.ai's URL shapes: plain chats (/chat/<uuid>), Cowork sessions (/cowork/<id>), Claude Code
// on the web (/code/<id>), projects and /new. Pure (takes a pathname), so it is unit-tested.

const AGENT = ['cowork', 'code'];
const KEYED = ['chat', ...AGENT];
const KINDS = [...KEYED, 'project'];
const ROUTE = new RegExp(`^/(${KINDS.join('|')})/([^/?#]+)|^/(new)(?:[/?#]|$)`);
const PREFIXED = new RegExp(`^(${AGENT.join('|')})-(.+)$`);
const ID_SEGMENT = new RegExp(`^(/(?:${KINDS.join('|')})/)[^/?#]+`);

/** { kind: 'chat'|'cowork'|'code'|'project'|'new'|null, id } */
export function routeOf(pathname) {
  const m = ROUTE.exec(pathname ?? '');
  if (!m) return { kind: null, id: null };
  if (m[3]) return { kind: 'new', id: null };
  let id = m[2];
  try {
    id = decodeURIComponent(id);
  } catch {} // a malformed %-escape: keep the raw segment rather than throw in every caller
  return { kind: m[1], id };
}

/** A page with a transcript and a message box: where the workspace and chat tools belong. */
export function isConversationPath(pathname) {
  return routeOf(pathname).kind !== null;
}

/** Cowork / Claude Code: Claude writes several messages in a row (tool steps), so order checks differ. */
export function isAgentPath(pathname) {
  return isAgentKind(routeOf(pathname).kind);
}

export const isAgentKind = (kind) => AGENT.includes(kind);

/** Storage key of a route from routeOf(): plain chats keep the bare id so data saved by 1.1 still matches. */
/** @param {{ kind?: string, id?: string }} [route] */
export function routeKey({ kind, id } = {}) {
  if (!KEYED.includes(kind) || !id) return null;
  return kind === 'chat' ? id : `${kind}-${id}`;
}

/** Storage key for the conversation at `pathname` (null for pages that are not one). */
export function conversationKey(pathname) {
  return routeKey(routeOf(pathname));
}

/** Inverse of conversationKey: the path to open a saved conversation (bookmarks, doubts links). */
export function conversationPath(key) {
  const m = PREFIXED.exec(key ?? '');
  return m ? `/${m[1]}/${encodeURIComponent(m[2])}` : `/chat/${encodeURIComponent(key)}`;
}

/** The pathname with every id replaced by <id>, for reports the user may share. */
export function redactPath(pathname) {
  // Any other long id (a share link, an artifact) is hidden too.
  return String(pathname ?? '').replace(ID_SEGMENT, '$1<id>').replace(/[0-9a-f-]{20,}/gi, '<id>');
}

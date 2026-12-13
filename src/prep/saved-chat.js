// A claude.ai conversation as claude.ai saved it (src/tools/conversation-api.js reads it): the messages of the
// branch on screen, what a person sent, and Claude's answer to a given message. Pure (test/unit/saved-chat.test.mjs).

/** The text a person sent: the message and any pasted-text attachment (claude.ai turns a long paste into one). */
export function sentText(m) {
  const text = Array.isArray(m?.content) && m.content.length ? m.content.filter((p) => p?.type === 'text').map((p) => String(p.text ?? '')).join('\n') : String(m?.text ?? '');
  const pasted = (Array.isArray(m?.attachments) ? m.attachments : []).map((a) => String(a?.extracted_content ?? ''));
  return [text, ...pasted];
}

/** Messages of the conversation's current branch, oldest first (claude.ai keeps edited / retried branches too). */
export function conversationBranch(conv) {
  const msgs = (Array.isArray(conv?.chat_messages) ? conv.chat_messages : []).filter((m) => m && typeof m === 'object');
  const byId = new Map(msgs.map((m) => [m.uuid, m]));
  const leaf = byId.get(conv?.current_leaf_message_uuid);
  if (!leaf || !msgs.some((m) => m.parent_message_uuid)) return [...msgs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const path = [];
  const seen = new Set();
  for (let m = leaf; m && !seen.has(m.uuid); m = byId.get(m.parent_message_uuid)) (seen.add(m.uuid), path.push(m));
  return path.reverse();
}

/** Claude's answer as Markdown: its text parts (thinking and tool steps left out). */
export const answerMarkdown = (m) => sentText(m)[0].trim();

// Letters and digits only: the saved text can differ from what was typed in spacing and Markdown escapes.
const alnum = (s) => String(s ?? '').replace(/[^A-Za-z0-9]+/g, '').toLowerCase();

/**
 * Claude's answer to the newest message sent at or after `after` (ms, claude.ai's clock) that starts like `text`
 * (any message when text is ''): { markdown, finished } — markdown '' while the answer is not saved yet — or null
 * when that message is not saved yet. finished: claude.ai recorded why the answer stopped.
 */
export function savedReply(conv, { text = '', after = 0 } = {}) {
  const branch = conversationBranch(conv);
  const want = alnum(text).slice(0, 80);
  for (let i = branch.length - 1; i >= 0; i -= 1) {
    const m = branch[i];
    if (m.sender !== 'human') continue;
    const at = Date.parse(m.created_at ?? '') || 0;
    if (at && at < after) return null;
    if (want && !sentText(m).some((t) => alnum(t).startsWith(want))) continue;
    const reply = [];
    for (let j = i + 1; j < branch.length && branch[j].sender !== 'human'; j += 1) reply.push(branch[j]);
    return {
      markdown: reply.map(answerMarkdown).filter(Boolean).join('\n\n'),
      finished: reply.length > 0 && reply.every((r) => typeof r.stop_reason === 'string' && r.stop_reason !== ''),
    };
  }
  return null;
}

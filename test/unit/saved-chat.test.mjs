import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedReply, conversationBranch, sentText } from '../../src/prep/saved-chat.js';

const ROOT = '00000000-0000-4000-8000-000000000000';
const chat = (msgs, leaf) => ({ current_leaf_message_uuid: leaf, chat_messages: msgs });

test('savedReply: the answer to the question asked, from the branch on screen, thinking and tools left out', () => {
  const conv = chat(
    [
      { uuid: 'h1', parent_message_uuid: ROOT, sender: 'human', content: [{ type: 'text', text: 'Old question' }], created_at: '2026-12-13T09:00:00Z' },
      { uuid: 'a1', parent_message_uuid: 'h1', sender: 'assistant', content: [{ type: 'text', text: 'Old answer' }], stop_reason: 'end_turn' },
      // saved with Markdown escapes and other line breaks than were typed
      { uuid: 'h2', parent_message_uuid: 'a1', sender: 'human', content: [{ type: 'text', text: 'Why does `sum`\n\nstay 0?\\_x' }], created_at: '2026-12-13T10:00:00Z' },
      { uuid: 'a2', parent_message_uuid: 'h2', sender: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'tool_use', name: 'web_search', input: { query: 'java' } }, { type: 'text', text: 'Because **sum** is reset.' }], stop_reason: 'end_turn' },
    ],
    'a2',
  );
  const at = Date.parse('2026-12-13T09:59:00Z');
  assert.deepEqual(savedReply(conv, { text: 'Why does `sum` stay 0? _x', after: at }), { markdown: 'Because **sum** is reset.', finished: true });
  assert.deepEqual(savedReply(conv, { after: at }), { markdown: 'Because **sum** is reset.', finished: true });
  // the question is saved, the answer not yet
  conv.current_leaf_message_uuid = 'h2';
  assert.deepEqual(savedReply(conv, { text: 'Why does sum stay 0', after: at }), { markdown: '', finished: false });
  // asked after everything saved so far: nothing yet
  assert.equal(savedReply(conv, { after: Date.parse('2026-12-13T11:00:00Z') }), null);
  // an answer without a stop reason is not known to be finished
  const open = chat([{ uuid: 'h', sender: 'human', text: 'Q', index: 0 }, { uuid: 'a', sender: 'assistant', text: 'Part', index: 1 }]);
  assert.deepEqual(savedReply(open, { text: 'Q' }), { markdown: 'Part', finished: false });
});

test('conversationBranch + sentText: retried branches are skipped; a pasted-text attachment counts as sent text', () => {
  const conv = chat(
    [
      { uuid: 'h', parent_message_uuid: ROOT, sender: 'human', content: [{ type: 'text', text: '' }], attachments: [{ extracted_content: 'Long paste' }] },
      { uuid: 'x', parent_message_uuid: 'h', sender: 'assistant', text: 'retried away' },
      { uuid: 'y', parent_message_uuid: 'h', sender: 'assistant', text: 'kept' },
    ],
    'y',
  );
  assert.deepEqual(conversationBranch(conv).map((m) => m.uuid), ['h', 'y']);
  assert.deepEqual(sentText(conv.chat_messages[0]), ['', 'Long paste']);
  assert.deepEqual(conversationBranch({}), []);
});

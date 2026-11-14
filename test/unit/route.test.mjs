import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeOf, isConversationPath, isAgentPath, conversationKey, conversationPath, redactPath } from '../../src/tools/route.js';

const UUID = '0f3c2b8a-1d4e-4b7a-9a51-6c2d8e9f0a12';

test('routeOf: every claude.ai conversation surface', () => {
  assert.deepEqual(routeOf(`/chat/${UUID}`), { kind: 'chat', id: UUID });
  assert.deepEqual(routeOf('/cowork/cse_01Sb6wGcA4pT8nXNVukV4nAF'), { kind: 'cowork', id: 'cse_01Sb6wGcA4pT8nXNVukV4nAF' });
  assert.deepEqual(routeOf('/code/session_01ABC'), { kind: 'code', id: 'session_01ABC' });
  assert.deepEqual(routeOf('/project/p1'), { kind: 'project', id: 'p1' });
  assert.deepEqual(routeOf('/new'), { kind: 'new', id: null });
  assert.equal(routeOf('/settings/profile').kind, null);
  assert.equal(routeOf('/recents').kind, null);
});

test('isConversationPath: Cowork and Claude Code pages count, settings do not', () => {
  for (const p of [`/chat/${UUID}`, '/cowork/cse_1', '/code/s1', '/new', '/project/p1']) assert.ok(isConversationPath(p), p);
  for (const p of ['/settings', '/recents', '/login', '/', '/newsletter']) assert.ok(!isConversationPath(p), p);
});

test('isAgentPath: only Cowork and Claude Code, where Claude writes several turns in a row', () => {
  assert.ok(isAgentPath('/cowork/cse_1'));
  assert.ok(isAgentPath('/code/s1'));
  assert.ok(!isAgentPath(`/chat/${UUID}`));
});

test('conversationKey: plain chats keep their bare id (existing saved data), others are prefixed', () => {
  assert.equal(conversationKey(`/chat/${UUID}`), UUID);
  assert.equal(conversationKey('/cowork/cse_1'), 'cowork-cse_1');
  assert.equal(conversationKey('/code/s1'), 'code-s1');
  assert.equal(conversationKey('/new'), null);
  assert.equal(conversationKey('/project/p1'), null);
});

test('conversationPath is the inverse of conversationKey', () => {
  for (const p of [`/chat/${UUID}`, '/cowork/cse_1', '/code/s1']) assert.equal(conversationPath(conversationKey(p)), p);
});

test('redactPath hides every kind of id (the report is meant to be shared)', () => {
  assert.equal(redactPath(`/chat/${UUID}`), '/chat/<id>');
  assert.equal(redactPath('/cowork/cse_01Sb6wGcA4pT8nXNVukV4nAF'), '/cowork/<id>');
  assert.equal(redactPath('/project/p1/files'), '/project/<id>/files');
  assert.equal(redactPath('/new'), '/new');
});

test('a malformed %-escape does not throw; share links are redacted too', () => {
  assert.deepEqual(routeOf('/chat/%E0'), { kind: 'chat', id: '%E0' });
  assert.equal(redactPath('/share/0f3c2b8a-1d4e-4b7a-9a51-6c2d8e9f0a12'), '/share/<id>');
});

import { routeKey } from '../../src/tools/route.js';
test('routeKey keys a parsed route exactly like conversationKey keys its path', () => {
  for (const p of ['/chat/abc', '/cowork/x1', '/code/y%2F2', '/project/p', '/new', '/recents', '']) assert.equal(routeKey(routeOf(p)), conversationKey(p), p);
  assert.equal(routeKey(), null);
  assert.equal(routeKey({ kind: 'chat', id: null }), null);
});

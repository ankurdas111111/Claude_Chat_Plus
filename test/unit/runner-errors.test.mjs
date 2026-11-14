import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyRunnerError } from '../../src/prep/runner-errors.js';
import { copyFor } from '../../src/prep/browser-copy.js';

test('Chrome native-messaging errors keep their states', () => {
  assert.equal(classifyRunnerError('Specified native messaging host not found.'), 'not-installed');
  assert.equal(classifyRunnerError('Access to the specified native messaging host is forbidden.'), 'forbidden');
  assert.equal(classifyRunnerError('Native host has exited.'), 'crashed');
  assert.equal(classifyRunnerError('Error when communicating with the native messaging host.'), 'crashed');
});

test('Firefox native-messaging errors (MDN troubleshooting) map to the same states', () => {
  assert.equal(classifyRunnerError('No such native application com.claudechatplus.javarunner'), 'not-installed');
  assert.equal(classifyRunnerError('File at path "/Users/me/claude-chat-plus/native-host/run.sh" does not exist, or is not executable'), 'not-installed');
  assert.equal(classifyRunnerError('Invalid application com.claudechatplus.javarunner'), 'not-installed');
  assert.equal(
    classifyRunnerError('This extension does not have permission to use native application com.claudechatplus.javarunner (or the application is not installed)'),
    'forbidden',
  );
});

test('anything else is a plain error, and bad input does not throw', () => {
  assert.equal(classifyRunnerError('An unexpected error occurred'), 'error');
  assert.equal(classifyRunnerError(''), 'error');
  assert.equal(classifyRunnerError(undefined), 'error');
  assert.equal(classifyRunnerError(null), 'error');
});

test('setup copy: Chrome wording unchanged, Firefox wording names Firefox and the repo', () => {
  const COPY = { chrome: copyFor(false), firefox: copyFor(true) };
  assert.equal(copyFor(false), copyFor(false), 'one table per browser');
  assert.notEqual(COPY.chrome, COPY.firefox);
  assert.equal(COPY.chrome.siteBlocked, 'Chrome is blocking this extension on claude.ai (site access is off or "on click").');
  assert.equal(COPY.chrome.runnerRestart, 'Enabled. Restart Chrome to finish.');
  assert.equal(COPY.chrome.restartNeeded, 'Restart Chrome to finish enabling the local Java runner.');
  assert.equal(COPY.chrome.runSetup, 'Set it up from the extension popup: Enable local Java runner, run native-host/install.sh, restart Chrome.');
  assert.equal(COPY.chrome.installStep.map(([t]) => t).join(''), 'Run native-host/install-windows.bat (Windows) or native-host/install.sh (macOS/Linux) from the extension folder you loaded.');
  assert.equal(COPY.firefox.siteBlocked, 'Firefox has not allowed this add-on on claude.ai. Press Allow, or open the Extensions menu → Claude Chat Plus → Always allow on claude.ai.');
  assert.equal(COPY.firefox.installStep.map(([t]) => t).join(''), 'In a terminal, from your claude-chat-plus repo: bash native-host/install.sh');
  assert.equal(COPY.firefox.restartStep, 'Restart Firefox.');
  assert.equal(COPY.chrome.restartStep, 'Restart Chrome.');
  assert.equal(COPY.chrome.runnerNotInstalled, 'Enabled, but the runner is not installed yet (or Chrome needs a restart).');
  assert.equal(COPY.chrome.runnerEnabled, 'Enabled. Now run the installer (see below) and restart Chrome.');
  assert.equal(COPY.chrome.siteError('boom'), 'Could not change site access: boom. Right-click the extension icon → "This can read and change site data" → "On claude.ai".');
  assert.equal(COPY.firefox.siteError('boom'), 'Could not change site access: boom. Open the Extensions menu → Claude Chat Plus → Always allow on claude.ai.');
  assert.equal(COPY.firefox.restartNeeded, 'Restart Firefox to finish enabling the local Java runner.');
  assert.deepEqual(Object.keys(COPY.firefox).sort(), Object.keys(COPY.chrome).sort());
  for (const [key, value] of Object.entries(COPY.firefox)) {
    const text = typeof value === 'function' ? value('x') : Array.isArray(value) ? value.map(([t]) => t).join('') : value;
    assert.ok(!/Chrome|extension folder you loaded|Right-click/.test(text), key);
  }
});

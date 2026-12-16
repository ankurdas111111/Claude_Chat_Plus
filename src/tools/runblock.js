// "▶ Run" on Java code blocks in the chat: compile and run with the local JDK, result under the block.
import { planRun, fileNameFor, mapDiagnostics } from './snippet.js';
import { recordRunResult } from './learn.js';
import { copyFor } from '../prep/browser-copy.js';
import { riskyApis } from '../prep/run-safety.js';
import { keyText, trackElapsed, secondsText, pushHistory } from './ux.js';

const TAG = 'cx-run';
const CSS = `
:host { --ok: #1e7a3c; --err: #b42318; --focus: #c96442; --pri: #9f4a2a; display: block; margin: 6px 0 14px; font: 12.5px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: inherit; }
.box { border: 1px solid rgba(127,127,127,.45); border-radius: 10px; overflow: hidden; background: rgba(127,127,127,.05); }
.bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 10px; border-bottom: 1px solid rgba(127,127,127,.25); }
.status { font-weight: 600; font-family: ui-monospace, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; padding: 1px 10px; border-radius: 999px; border: 1px solid currentColor; }
.status.ok { color: var(--ok); } .status.err { color: var(--err); } .status.busy { opacity: .75; }
.spacer { flex: 1; }
button { font: inherit; font-size: 12px; color: inherit; background: transparent; border: 1px solid rgba(127,127,127,.5); border-radius: 6px; padding: 3px 9px; cursor: pointer; }
button:hover { border-color: rgba(127,127,127,1); }
button:focus-visible, textarea:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
pre { margin: 0; padding: 8px 10px; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 320px; overflow: auto; font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace; }
pre.err { color: var(--err); }
.label { padding: 6px 10px 0; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; opacity: .7; }
.diag { padding: 6px 10px; border-top: 1px solid rgba(127,127,127,.2); }
.diag code { font: 12px ui-monospace, Menlo, Consolas, monospace; }
.diag .where { font-weight: 600; margin-right: 6px; }
.note { padding: 8px 10px; opacity: .85; }
textarea { display: block; box-sizing: border-box; width: calc(100% - 20px); margin: 8px 10px; min-height: 3em; resize: vertical; padding: 6px 8px; border-radius: 6px; border: 1px solid rgba(127,127,127,.45); background: transparent; color: inherit; font: 12.5px ui-monospace, Menlo, Consolas, monospace; }
.risk { padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
.risk p { margin: 0; }
.risk .row { display: flex; gap: 6px; flex-wrap: wrap; }
.risk strong { color: #8a3b0f; }
:host([data-dark]) .risk strong { color: #f0b48a; }
.sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
[hidden] { display: none !important; }
.keycap { margin-left: 6px; padding: 0 5px; border: 1px solid currentColor; border-radius: 4px; font: 11px/1.5 ui-monospace, Menlo, Consolas, monospace; opacity: .7; white-space: nowrap; }
.history { border-top: 1px solid rgba(127,127,127,.2); padding: 6px 10px; }
.history summary, .prev summary { cursor: pointer; font-size: 12px; opacity: .85; }
.prev { margin: 4px 0 0 10px; }
.prev pre { max-height: 140px; padding: 4px 0 4px 10px; }
@media (max-width: 520px) { .keycap { display: none; } }
button.primary { background: var(--pri); border-color: var(--pri); color: #fff; font-weight: 600; }
button.primary:hover { filter: brightness(.92); }
:host([data-dark]) { --ok: #7fcf8d; --err: #f19a9a; --pri: #e39a7d; }
:host([data-dark]) button.primary { color: #1d1d1f; }
`;

let sheet = null;
// Earlier results of each block's card, for this chat only: kept in memory, never saved, gone on a chat switch.
const histories = new WeakMap();
const historyFor = (pre) => {
  let st = histories.get(pre);
  if (!st || st.conv !== location.pathname) histories.set(pre, (st = { conv: location.pathname, prev: [], last: null }));
  return st;
};
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/**
 * pre: the <pre> in the chat. deps: { runner(request) -> response, ask(text), timeoutSec, explainState(state) -> text, dark }
 */
export async function runCodeBlock(pre, code, deps) {
  let host = pre.nextElementSibling?.tagName?.toLowerCase() === TAG ? pre.nextElementSibling : null;
  if (!host) {
    host = document.createElement(TAG);
    const root = host.attachShadow({ mode: 'open' });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    for (const t of ['keydown', 'keypress', 'keyup']) host.addEventListener(t, (e) => e.stopPropagation());
    pre.after(host);
  }
  host.toggleAttribute('data-dark', !!deps.dark);
  const root = host.shadowRoot;
  const stdin = root.querySelector('textarea')?.value ?? '';
  const plan = planRun(code);
  const blockLines = code.split('\n').length;
  const busyText = plan.kind === 'classes' ? 'Compiling…' : 'Running…';
  const status = el('span', 'status busy', busyText);
  // Its own status region (kept across runs so changes are announced); the chip text is mirrored into it.
  const live = root.querySelector('.live') ?? el('div', 'live sr');
  live.setAttribute('role', 'status');
  const show = (text, cls = '') => {
    status.className = `status${cls ? ` ${cls}` : ''}`;
    status.textContent = text;
    live.textContent = text;
  };
  const bar = el('div', 'bar');
  const body = el('div');
  const close = el('button', '', '✕');
  close.title = 'Close';
  close.setAttribute('aria-label', 'Close the run result');
  close.onclick = () => host.remove();
  bar.append(status, el('span', 'spacer'), close);
  root.replaceChildren(Object.assign(el('div', 'box'), { role: 'region', ariaLabel: 'Run result' }), live);
  root.firstChild.append(bar, body);

  // Code from the chat runs with your permissions: when it reaches outside its own process, ask first.
  const risks = plan.kind === 'classes' || deps.confirmed ? [] : riskyApis(plan.source);
  if (risks.length) {
    show('Not run yet');
    const go = el('button', 'primary', 'Run it anyway');
    go.onclick = () => runCodeBlock(pre, code, { ...deps, confirmed: true });
    const cancel = el('button', '', 'Cancel');
    cancel.onclick = () => host.remove();
    const what = el('strong', '', risks.join(', '));
    const line = el('p', '', 'This code can ');
    line.append(what, ' on your computer, with your permissions. Read it before running it.');
    const row = el('div', 'row');
    row.append(go, cancel);
    const box = el('div', 'risk');
    box.setAttribute('role', 'alert');
    box.append(line, row);
    body.append(box);
    go.focus();
    return;
  }

  // A run under ~400 ms never shows "Running…"; a longer one counts its seconds (the count is visual only).
  status.hidden = true;
  const reveal = setTimeout(() => ((status.hidden = false), (live.textContent = busyText)), 400);
  const stop = trackElapsed((s) => (status.textContent = `${busyText} ${secondsText(s)}`));
  let res;
  try {
    res = await deps.runner({
      action: plan.kind === 'classes' ? 'compile' : 'run',
      files: [{ name: fileNameFor(plan.source), content: plan.source }],
      stdin,
      timeoutMs: (deps.timeoutSec ?? 10) * 1000,
    });
  } finally {
    clearTimeout(reveal);
    stop();
    status.hidden = false;
  }

  const again = el('button', 'primary', '↻ Run again');
  const runKeys = keyText('Mod', 'Enter');
  again.title = `Run this code again (${runKeys})`;
  again.setAttribute('aria-keyshortcuts', runKeys.replace('⌘', 'Meta').replace('Ctrl', 'Control'));
  again.append(el('kbd', 'keycap', runKeys));
  again.onclick = () => runCodeBlock(pre, code, deps);
  // Ctrl/Cmd+Enter anywhere in the card (the input box, a button) runs it again.
  root.firstChild.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) (e.preventDefault(), again.click());
  });
  const st = historyFor(pre);
  // Ghost "Copy output": what the run printed, plus its errors.
  const addOutput = (text) => {
    const copy = el('button', '', 'Copy output');
    copy.onclick = async () => {
      let msg = 'Copied';
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        msg = 'Copy blocked';
      }
      copy.textContent = msg;
      live.textContent = msg;
      setTimeout(() => (copy.textContent = 'Copy output'), 1500);
    };
    bar.insertBefore(copy, inputBtn);
    return copy;
  };
  // The result now shown becomes "previous" when the next one arrives (newest first, at most 5).
  const record = (label, out) => {
    if (st.last) st.prev = pushHistory(st.prev, st.last);
    st.last = { label, out, at: Date.now() };
    if (st.prev.length) {
      const list = el('details', 'history');
      list.append(el('summary', '', `Previous runs (${st.prev.length})`));
      for (const p of st.prev) {
        const item = el('details', 'prev');
        item.append(el('summary', '', `${p.label} · ${new Date(p.at).toLocaleTimeString()}`), el('pre', '', p.out || '(no output)'));
        list.append(item);
      }
      body.append(list);
    }
  };
  const inputBtn = el('button', '', 'Input…');
  inputBtn.title = 'Text your program reads from System.in';
  const input = el('textarea');
  input.placeholder = 'Input for System.in (one value per line), then Run again';
  input.value = stdin;
  input.hidden = !stdin;
  inputBtn.onclick = () => {
    input.hidden = !input.hidden;
    if (!input.hidden) input.focus();
  };
  bar.insertBefore(again, close);
  bar.insertBefore(inputBtn, again);
  body.append(input);

  if (res?.state === 'needs-gesture') {
    show('Not run');
    body.append(el('div', 'note', res.error ?? 'Running code needs your own click or key press. Press Run again.'));
    return;
  }
  if (!res?.ok && res?.state && res.state !== 'available') {
    show('Java runner not available', 'err');
    body.append(el('div', 'note', deps.explainState?.(res.state) ?? res.error ?? ''), el('div', 'note', copyFor().runSetup));
    return;
  }
  recordRunResult(res);
  const diags = mapDiagnostics(res.compile?.diagnostics, plan.lineOffset, blockLines).filter((d) => d.kind === 'error' || d.kind === 'warning');
  const errors = diags.filter((d) => d.kind === 'error');
  const askBtn = (label, text) => {
    const b = el('button', '', label);
    b.onclick = () => deps.ask(text);
    return b;
  };

  if (res.compile && !res.compile.success) {
    show(`✗ ${errors.length} compile error${errors.length === 1 ? '' : 's'}`, 'err');
    for (const d of diags.slice(0, 8)) {
      const row = el('div', 'diag');
      row.append(el('span', 'where', d.line ? `line ${d.line}` : d.kind), el('code', '', d.message.split('\n')[0]));
      body.append(row);
    }
    const errText = diags.slice(0, 8).map((d) => `${d.line ? `line ${d.line}: ` : ''}${d.message.split('\n')[0]}`).join('\n');
    if (errText) addOutput(errText);
    record(`✗ ${errors.length} compile error${errors.length === 1 ? '' : 's'}`, errText);
    bar.insertBefore(askBtn('Ask Claude why', `This Java code from your answer does not compile for me (JDK ${res.javaVersion ?? ''}):\n\n${diags.slice(0, 8).map((d) => `- ${d.line ? `line ${d.line}: ` : ''}${d.message.split('\n')[0]}`).join('\n')}\n\nExplain what is wrong and show the smallest fix.\n\n\`\`\`java\n${code}\n\`\`\``), again);
    return;
  }
  if (plan.kind === 'classes') {
    show('✓ Compiles', 'ok');
    record('✓ Compiles', '');
    body.append(el('div', 'note', 'No main method, so there is nothing to run. Add one, or open it in the workspace to write a test.'));
    return;
  }
  if (!res.ok) {
    show('✗ Could not run', 'err');
    body.append(el('div', 'note', res.error ?? 'Unknown error'));
    return;
  }
  const run = res.run;
  const okRun = run.exitCode === 0 && !run.timedOut;
  const label = `${okRun ? '✓' : '✗'} ${run.timedOut ? `stopped after ${deps.timeoutSec ?? 10} s` : `exit ${run.exitCode}`} · ${run.durationMs} ms`;
  show(label, okRun ? 'ok' : 'err');
  body.append(el('div', 'label', 'Output'), el('pre', '', run.stdout || '(no output)'));
  if (run.stderr) body.append(el('div', 'label', 'Errors'), el('pre', 'err', run.stderr));
  const outText = [run.stdout, run.stderr].filter(Boolean).join('\n');
  if (outText) addOutput(outText);
  record(label, outText);
  if (!okRun) bar.insertBefore(askBtn('Ask Claude why', `I ran this Java code from your answer and it ${run.timedOut ? 'did not finish (timed out)' : `failed with exit code ${run.exitCode}`}:\n\n\`\`\`\n${(run.stderr || '').slice(0, 2000)}\n\`\`\`\n\nWhat is happening, and what is the smallest fix?\n\n\`\`\`java\n${code}\n\`\`\``), again);
}

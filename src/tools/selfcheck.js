// "Check this page" (popup button): tests every claude.ai selector and parser the extension relies on,
// against the live page, and saves a JSON report. When claude.ai changes its page, this shows what broke.
import { toMarkdown } from './markdown.js';
import { listTurns, isStreaming, streamingSignals, headings, download } from './page.js';
import { routeOf, isAgentKind, redactPath } from './route.js';
import { PALETTES, rgbCss } from './look.js';
import { lastWidthState, measureNow, widthRow } from './width.js';
import { inPalette } from './surface.js';
import { neededFamilies } from '../prep/font-files.js';

const visible = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};

/** Structural path of an element (tags + classes, no text), for diagnosing layout changes. */
function chain(el, depth = 5) {
  const out = [];
  for (let e = el, i = 0; e && i < depth; e = e.parentElement, i++) {
    const tid = e.getAttribute('data-testid');
    out.push(`${e.tagName.toLowerCase()}${tid ? `[data-testid=${tid}]` : ''}${e.className && typeof e.className === 'string' ? `.${e.className.trim().split(/\s+/).slice(0, 4).join('.')}` : ''}`);
  }
  return out;
}

/** What the Markdown export made of an answer, without its words: how many of each kind of block. */
function markdownShape(md) {
  const text = String(md ?? '');
  const lines = text.split('\n');
  const count = (re) => lines.filter((l) => re.test(l)).length;
  return {
    characters: text.length,
    headings: count(/^#{1,6} /),
    codeBlocks: Math.floor(count(/^```/) / 2),
    listItems: count(/^\s*(?:[-*+]|\d+\.) /),
    tableRows: count(/^\|.*\|\s*$/),
    quotes: count(/^> /),
  };
}

function outline(root, max = 60) {
  const out = [];
  const walk = (el, depth) => {
    for (const c of el.children) {
      if (out.length >= max) return;
      const attrs = ['data-testid', 'role', 'aria-expanded', 'aria-label'].map((a) => (c.hasAttribute(a) ? `[${a}=${(c.getAttribute(a) || '').slice(0, 30)}]` : '')).join('');
      const own = [...c.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      out.push(`${'  '.repeat(depth)}${c.tagName.toLowerCase()}${attrs}${c.className && typeof c.className === 'string' ? `.${c.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}${own ? ' #text' : ''} (${(c.textContent ?? '').length} chars)`);
      if (depth < 6) walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return out;
}

/** Background colour of the nearest ancestor that paints one. */
function opaqueBackground(el) {
  for (let e = el; e; e = e.parentElement) {
    const bg = getComputedStyle(e).backgroundColor;
    if (bg && !/rgba\(.*,\s*0\)$|transparent/.test(bg)) return bg;
  }
  return '';
}

export async function selfCheck(api, { save = true } = {}) {
  const checks = [];
  const add = (name, ok, detail = '') => checks.push({ name, ok: ok === null ? null : !!ok, detail: String(detail) });
  const { kind, id } = routeOf(location.pathname);
  // An open conversation (not /new or a project page) of any kind: chat, Cowork, Claude Code.
  const onChat = !!id && kind !== 'project';
  const agent = isAgentKind(kind);

  const composer = api.findComposer?.();
  add('Message box found', composer && visible(composer), composer ? `${composer.tagName.toLowerCase()}.${String(composer.className).split(/\s+/).slice(0, 3).join('.')}` : 'not found: sending to Claude will fail');
  const send = api.findSend?.();
  const sendInDom = !!document.querySelector('button[aria-label*="Send" i]');
  add('Send button found', !!send || sendInDom, send ? `aria-label="${send.getAttribute('aria-label')}"${send.disabled ? ' (disabled while the box is empty)' : ''}` : sendInDom ? 'present, hidden while the message box is empty (normal)' : onChat ? 'not found: auto-send falls back to "press Send yourself"' : 'appears once you type');

  const turns = listTurns();
  const roles = turns.map((t) => (t.role === 'user' ? 'U' : 'C')).join('');
  const users = turns.filter((t) => t.role === 'user').length;
  add('Messages detected', onChat ? users > 0 && turns.length > users : null, onChat ? `${users} yours, ${turns.length - users} Claude's (order ${roles || '-'})` : 'open a conversation to test');
  // Cowork / Claude Code: Claude posts several messages per request (tool steps), so only You/You is odd there.
  add('Order alternates You/Claude', onChat ? !(agent ? /UU/ : /UU|CC/).test(roles) : null, `${roles.length > 40 ? `${roles.slice(0, 40)}…` : roles}${agent ? ` (${kind}: several Claude messages in a row are normal)` : ''}`);

  const blocks = api.codeBlocks?.() ?? [];
  add('Code blocks read', onChat ? blocks.length > 0 || null : null, blocks.length ? `${blocks.length} (${[...new Set(blocks.map((b) => b.language || 'plain'))].join(', ')})` : 'no code blocks in this chat');
  const exercise = api.detectExercise?.();
  add('Exercise detected', exercise ? true : null, exercise ? `starter: ${exercise.text.split('\n').find((l) => l.trim())?.slice(0, 60)}` : 'no exercise in the last messages (fine if this chat has none)');

  const lastClaude = turns.filter((t) => t.role === 'assistant').pop();
  let md = '';
  if (lastClaude) {
    md = toMarkdown(lastClaude.el);
    // Empty blocks are not exported; a block inside a list is exported indented, after the list marker.
    const preEls = [...lastClaude.el.querySelectorAll('pre')].filter((p) => (p.textContent ?? '').trim());
    const pres = preEls.length;
    const fences = (md.match(/^[ \t>]*(?:(?:[-*]|\d+\.)[ \t]+)?`{3,}/gm) ?? []).length / 2;
    // Which block is missing, by its place in the page (no code text): what wraps it tells why it was skipped.
    const firstLine = (p) => (p.querySelector('code') ?? p).textContent.split('\n').find((l) => l.trim())?.trim() ?? '';
    const lost = fences === pres ? [] : preEls.filter((p) => !md.includes(firstLine(p))).map((p) => chain(p, 6).join(' < '));
    add('Markdown export keeps code blocks', pres ? fences === pres : true, `${pres} code block(s) on the page, ${fences} in the export${lost.length ? `. Not exported: ${lost.slice(0, 2).join(' | ')}` : ''}`);
    const stray = md.match(/^\s*(copy|copied|java|python|javascript|text|plaintext|claude responded:.*)\s*$/gim) ?? [];
    add('No toolbar text leaks into export', stray.length === 0, stray.length ? `stray lines: ${stray.slice(0, 4).join(', ')}` : '');
    add('Headings for the outline', null, `${headings(lastClaude.el).length} in the last answer`);
  }

  // Readability: html[data-cx-on], width containers marked data-cx-col, code blocks marked cx-pre.
  let prefs = {};
  try {
    prefs = (await chrome.storage.local.get('chatPrefs')).chatPrefs ?? {};
  } catch {}
  const html = document.documentElement;
  add('Reading styles on', html.hasAttribute('data-cx-on') || (prefs.enabled === false ? null : false), prefs.enabled === false ? 'turned off in the popup' : `theme ${html.getAttribute('data-cx-theme') || 'Claude\'s own'}`);
  const cols = document.querySelectorAll('[data-cx-col]').length;
  const para = lastClaude?.el.querySelector('p');
  const inCol = !!para?.closest('[data-cx-col]');
  // Width: how wide the column really is, and why when Full width did not take.
  const widthState = prefs.enabled === false || !onChat ? null : (lastWidthState() ?? measureNow({ fullWidth: prefs.fullWidth ?? true, lineWidth: prefs.lineWidth ?? 900 }));
  const wr = widthRow(widthState);
  // The older class-name markers: for information only, the measured row below is what decides.
  add('Column width markers (older method)', null, `${cols} width container(s); last answer ${para ? (inCol ? 'inside' : 'not inside') : 'n/a'}`);
  add('Column width', wr.ok, wr.detail);
  if (para) {
    const cs = getComputedStyle(para);
    const want = Number(prefs.fontSize ?? 17);
    add('Text size and spacing applied', prefs.enabled === false ? null : Math.abs(parseFloat(cs.fontSize) - want) < 0.6, `paragraph ${cs.fontSize} / line-height ${cs.lineHeight} (setting ${want}px); font ${cs.fontFamily.split(',')[0]}`);
  }
  // Page colours: the extension sets claude.ai's colour variables itself, so what counts is the colour
  // actually behind the text: it follows the palette only if claude.ai still reads those variables.
  const pal = html.getAttribute('data-cx-palette');
  if (pal) {
    const c = PALETTES[pal].c;
    const surface = opaqueBackground(para ?? lastClaude?.el ?? document.querySelector('main'));
    const ok = !!surface && inPalette(surface, pal);
    add('Page colours applied', ok, `${pal}: reading area background ${surface || 'none'}${ok ? '' : ` (palette page colour ${rgbCss(c.bg0)}): claude.ai may have renamed its colour variables`}`);
  }
  // Bundled fonts are registered from the content script (src/tools/fonts.js); this shows whether the browser
  // accepted them on this page, which only a real tab can tell (Firefox content scripts differ from Chrome).
  const families = neededFamilies(prefs);
  if (families.length) {
    const missing = families.filter((f) => !document.fonts.check(`16px "${f}"`));
    add('Bundled fonts loaded', !missing.length, missing.length ? `not loaded: ${missing.join(', ')} (the fallback font is shown; see the console warning)` : families.join(', '));
  }
  // The same blocks the enhancer works on: inside a <main>, with some code in them.
  const pagePres = [...document.querySelectorAll(document.querySelector('main') ? 'main pre' : 'pre')].filter((p) => (p.textContent ?? '').trim());
  const pres = pagePres.length;
  const cxPres = pagePres.filter((p) => p.classList.contains('cx-pre')).length;
  add('Code blocks enhanced (line numbers, wrap, toolbar)', pres ? cxPres === pres : null, `${cxPres}/${pres} code blocks, ${document.querySelectorAll('cx-code-toolbar').length} toolbars`);

  // Inline answers: questions Claude asked in the last answer, and the answer cards placed under them.
  if (lastClaude && api.findQuestions) {
    const qs = api.findQuestions(lastClaude.el);
    const withOptions = qs.filter((q) => q.options.length).length;
    add(
      'Questions found in the last answer',
      qs.length ? true : null,
      qs.length ? `${qs.length} (${withOptions} multiple choice): ${qs.slice(0, 3).map((q) => `"${q.text.slice(0, 50)}"${q.options.length ? ` [${q.options.map((o) => o.key).join('')}]` : ''}`).join('; ')}` : 'none (fine if the last answer asks nothing)',
    );
    const cards = api.quizHosts?.() ?? 0;
    add('Answer cards shown', qs.length >= 2 || withOptions ? cards > 0 : null, `${cards} card(s) on the page${prefs.quizzes === false ? ' (turned off in the popup)' : ''}`);
  }
  const sig = streamingSignals();
  const why = `data-is-streaming="true" on ${sig.attr}, Stop button ${sig.stop ? 'shown' : 'not shown'}, last answer ${sig.finished ? 'has' : 'has no'} action bar`;
  add('Claude still writing', isStreaming() ? false : true, isStreaming() ? `wait for the answer to finish, then check again (${why})` : `no (${why})`);

  const wsHost = document.getElementById('claude-java-ide-host');
  const wsRoot = wsHost?.shadowRoot;
  add('Workspace injected', !!wsHost && wsHost.style.display !== 'none', wsRoot?.querySelector('#panel:not([hidden])') ? 'panel open' : 'launcher');
  const tools = document.getElementById('ccp-tools-host');
  const toolsOff = prefs.tools === false || prefs.enabled === false;
  add(
    'Chat tools injected',
    tools ? !tools.hidden || (toolsOff ? null : false) : false,
    !tools?.hidden ? `on (${kind})` : toolsOff ? 'turned off in the popup' : `hidden on this page (${kind ?? 'not a conversation'})`,
  );

  let runner;
  try {
    runner = await chrome.runtime.sendMessage({ type: 'runner', request: { action: 'ping' } });
  } catch (e) {
    runner = { ok: false, error: e.message };
  }
  add(
    'Java runner',
    runner?.ok && runner.javacAvailable,
    runner?.ok ? `Java ${runner.javaVersion}${runner.actions?.includes('cases') ? ', supports test cases' : ', old runner: re-run native-host/install.sh for faster cases'}` : runner?.error ?? 'no answer',
  );

  const firstPre = lastClaude?.el.querySelector('pre');
  const report = {
    extension: chrome.runtime.getManifest().version,
    checkedAt: new Date().toISOString(),
    path: redactPath(location.pathname),
    pageKind: kind,
    userAgent: navigator.userAgent,
    checks,
    structure: {
      selectorCounts: Object.fromEntries(
        ['[data-testid="user-message"]', '[data-testid="assistant-message"]', '.font-claude-response', '.font-claude-message', '[data-is-streaming]', 'pre code', 'div.ProseMirror[contenteditable="true"]', 'button[aria-label="Send message"]', '[data-cx-col]', 'pre.cx-pre', 'cx-code-toolbar', 'cx-quiz', 'main'].map((s) => [s, document.querySelectorAll(s).length]),
      ),
      // Colour variables claude.ai defines (Firefox lists them): shows what a palette has to re-point.
      colourVars: (() => {
        const cs = getComputedStyle(document.body);
        const out = {};
        for (let i = 0; i < cs.length && Object.keys(out).length < 80; i++) {
          const n = cs[i];
          if (n.startsWith('--') && /bg|background|surface|text|border|accent|fill|fg/i.test(n)) out[n] = cs.getPropertyValue(n).trim().slice(0, 60);
        }
        return out;
      })(),
      lastAnswerPath: lastClaude ? chain(lastClaude.el) : null,
      codeBlockPath: firstPre ? chain(firstPre) : null,
      lastParagraphPath: para ? chain(para, 8) : null,
      mainAncestors: (() => {
        const out = [];
        for (let e = document.querySelector('main'), i = 0; e && e !== document.body && i < 8; e = e.parentElement, i++) {
          const cs = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          out.push(`${chain(e, 1)[0]} left=${Math.round(r.left)} w=${Math.round(r.width)} pl=${cs.paddingLeft} ml=${cs.marginLeft} pos=${cs.position} display=${cs.display}${e.hasAttribute('data-cx-offset') ? ' [offset zeroed]' : ''}`);
        }
        return out;
      })(),
      sidebar: (() => {
        const sb = document.querySelector('[data-cx-sidebar]');
        return sb ? `${chain(sb, 1)[0]} display=${getComputedStyle(sb).display}` : 'not marked';
      })(),
      viewportWidth: innerWidth,
      width: widthState ? { ...widthState } : 'not measured',
      widthContainers: [...document.querySelectorAll('[data-cx-col]')].slice(0, 4).map((e) => `${e.getAttribute('data-cx-col')} ${chain(e, 1)[0]} max-width=${getComputedStyle(e).maxWidth}`),
      // The last answer's element tree (tags, test ids, roles; no text), so a new claude.ai layout such as
      // Cowork's tool rows can be told apart from prose without guessing.
      lastAnswerTree: lastClaude ? outline(lastClaude.el) : null,
      codeBlockSiblings: firstPre ? [...(firstPre.parentElement?.parentElement?.children ?? [])].map((c) => `${c.tagName.toLowerCase()} "${c.textContent.trim().slice(0, 30)}"`) : null,
    },
    // The shape of the last answer as the Markdown export reads it, not its words: the report is meant to be
    // shared when something breaks, and conversation text does not belong in it.
    lastAnswerShape: markdownShape(md),
  };
  if (save) download('claude-chat-plus-check.json', JSON.stringify(report, null, 2), 'application/json');
  return report;
}

// DOM -> Markdown for claude.ai messages. Works on any element tree (no globals besides Node types
// read through nodeType numbers, so it also runs against a fake DOM in unit tests).

const TEXT = 3;
const ELEMENT = 1;
const SKIP = /^(BUTTON|SVG|STYLE|SCRIPT|TEMPLATE|NOSCRIPT|CX-[A-Z-]+|CLAUDE-[A-Z-]+)$/;

export function toMarkdown(root) {
  return children(root, { listDepth: 0 }).replace(/\n{3,}/g, '\n\n').trim();
}

function children(node, ctx) {
  let s = '';
  for (const c of node.childNodes ?? []) s += render(c, ctx);
  return s;
}

/** An element around exactly one <pre> whose only other text is a short label ("java", "Copy"). */
function isCodeWrapper(node) {
  const pres = node.querySelectorAll?.('pre') ?? [];
  if (pres.length !== 1 || node.querySelector('p, h1, h2, h3, h4, li, table')) return false;
  const extra = (node.textContent ?? '').length - (pres[0].textContent ?? '').length;
  return extra > 0 && extra <= 24;
}

/**
 * Cowork / Claude Code interleave the answer with tool activity ("Loaded tools, ran a command",
 * "Ran 6 commands, shared files"): clickable rows and collapsible groups, not prose. A clickable or
 * collapsible element is skipped only while it is short and holds no prose or code, so answer content
 * that claude.ai wraps in one (a card, a "show more" block) survives.
 */
function isToolRow(node, tag) {
  if (tag === 'SUMMARY' || tag === 'DETAILS') return true;
  if (/tool/i.test(node.getAttribute?.('data-testid') ?? '')) return true;
  if (node.getAttribute?.('role') !== 'button' && !node.hasAttribute?.('aria-expanded')) return false;
  return (node.textContent ?? '').length < 200 && !node.querySelector?.('p, pre, li, table, h1, h2, h3, h4');
}

/** A <pre> block's language (from its language-* class) and text without trailing newlines. */
function codeBlock(pre) {
  const code = pre.querySelector?.('code') ?? pre;
  const lang = [...(code.classList ?? [])].find((c) => c.startsWith('language-'))?.slice(9) ?? '';
  return { lang, text: code.textContent.replace(/\n+$/, '') };
}

function inlineText(node, ctx) {
  return children(node, ctx).replace(/\s*\n\s*/g, ' ');
}

function render(node, ctx) {
  if (node.nodeType === TEXT) {
    return ctx.pre ? node.textContent : node.textContent.replace(/[ \t\r\n]+/g, ' ');
  }
  if (node.nodeType !== ELEMENT) return '';
  const tag = node.tagName.toUpperCase();
  if (SKIP.test(tag) || node.getAttribute?.('aria-hidden') === 'true' || node.hidden) return '';
  if (node.dataset?.ccpSkip !== undefined) return '';
  // Screen-reader-only text (claude.ai adds a hidden "Claude responded: …" heading).
  if (node.classList?.contains('sr-only')) return '';
  if (isToolRow(node, tag)) return '';
  // claude.ai wraps each code block with its own language label and copy button: keep only the code.
  if (tag !== 'PRE' && isCodeWrapper(node)) return render(node.querySelector('pre'), ctx);
  switch (tag) {
    case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6':
      return `\n\n${'#'.repeat(Number(tag[1]))} ${inlineText(node, ctx).trim()}\n\n`;
    case 'P':
      return `\n\n${children(node, ctx).trim()}\n\n`;
    case 'BR':
      return '  \n';
    case 'HR':
      return '\n\n---\n\n';
    case 'STRONG': case 'B': {
      const t = children(node, ctx);
      return t.trim() ? `**${t.trim()}**` : t;
    }
    case 'EM': case 'I': {
      const t = children(node, ctx);
      return t.trim() ? `*${t.trim()}*` : t;
    }
    case 'DEL': case 'S':
      return `~~${children(node, ctx).trim()}~~`;
    case 'A': {
      const t = inlineText(node, ctx).trim();
      const href = node.getAttribute?.('href') ?? '';
      // Script-carrying URL schemes never become links in an exported file (any case, leading spaces).
      return href && !/^\s*(?:javascript|data|vbscript):/i.test(href) && t ? `[${t}](${href})` : t;
    }
    case 'CODE': {
      if (ctx.pre) return node.textContent;
      const t = node.textContent;
      const fence = t.includes('`') ? '``' : '`';
      return `${fence}${t}${fence}`;
    }
    case 'PRE': {
      const { lang, text } = codeBlock(node);
      const fence = text.includes('```') ? '````' : '```';
      return `\n\n${fence}${lang}\n${text}\n${fence}\n\n`;
    }
    case 'BLOCKQUOTE': {
      const inner = children(node, ctx).trim().split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');
      return `\n\n${inner}\n\n`;
    }
    case 'UL': case 'OL': {
      const ordered = tag === 'OL';
      let i = Number(node.getAttribute?.('start') ?? 1) || 1;
      const indent = '   '.repeat(ctx.listDepth);
      let s = '';
      for (const li of node.childNodes ?? []) {
        if (li.nodeType !== ELEMENT || li.tagName.toUpperCase() !== 'LI') continue;
        const marker = ordered ? `${i++}.` : '-';
        const body = children(li, { ...ctx, listDepth: ctx.listDepth + 1 }).trim().split('\n');
        // Blank lines between an item's blocks are dropped; a code block inside the item keeps all its lines
        // and their own indentation, every line moved in by the same amount (a nested list's block already is).
        let first = true;
        let fence = null;
        for (const line of body) {
          const f = /^(\s*)(`{3,}|~{3,})/.exec(line);
          if (fence) {
            s += `${fence.keep || !line ? line : `${indent}   ${line}`}\n`;
            if (f && line.trim() === fence.mark) fence = null;
            continue;
          }
          if (!line.trim()) continue;
          if (f) fence = { mark: f[2], keep: f[1].length > 0 };
          if (first) s += `${indent}${marker} ${line}\n`;
          else if (f) s += `${fence.keep ? line : `${indent}   ${line}`}\n`;
          else s += line.startsWith(' ') || /^\s*([-*]|\d+\.)\s/.test(line) ? `${line}\n` : `${indent}   ${line}\n`;
          first = false;
        }
        if (first) s += `${indent}${marker} \n`;
      }
      return ctx.listDepth ? `\n${s}` : `\n\n${s}\n`;
    }
    case 'TABLE':
      return table(node, ctx);
    case 'IMG': {
      const alt = node.getAttribute?.('alt') ?? '';
      return alt ? `[image: ${alt}]` : '';
    }
    default:
      return children(node, ctx);
  }
}

function table(node, ctx) {
  const rows = [...(node.querySelectorAll?.('tr') ?? [])].map((tr) =>
    [...tr.childNodes]
      .filter((c) => c.nodeType === ELEMENT && /^(TD|TH)$/i.test(c.tagName))
      .map((c) => inlineText(c, ctx).trim().replace(/\|/g, '\\|')),
  );
  if (!rows.length) return '';
  const w = Math.max(...rows.map((r) => r.length));
  const line = (r) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return `\n\n${[line(rows[0]), `| ${Array(w).fill('---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n')}\n\n`;
}

/** Whole conversation -> Markdown document. turns: [{ role: 'user'|'assistant', el }] */
export function conversationMarkdown({ title, url, turns, at = new Date() }) {
  const parts = [`# ${title || 'Claude conversation'}`, '', `_Exported ${at.toISOString().slice(0, 16).replace('T', ' ')} from ${url}_`];
  for (const t of turns) {
    parts.push('', t.role === 'user' ? '## You' : '## Claude', '', toMarkdown(t.el));
  }
  return `${parts.join('\n').trim()}\n`;
}

/** Every fenced code block in the conversation, labelled by turn. */
export function allCode(turns) {
  const blocks = [];
  turns.forEach((t, i) => {
    for (const pre of t.el.querySelectorAll?.('pre') ?? []) {
      const { lang, text } = codeBlock(pre);
      if (text.trim()) blocks.push({ turn: i + 1, role: t.role, lang, text });
    }
  });
  return blocks;
}

export function safeFileName(s, ext) {
  // eslint-disable-next-line no-control-regex -- control characters are not allowed in file names
  const base = String(s || 'claude-chat').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'claude-chat';
  return `${base}.${ext}`;
}

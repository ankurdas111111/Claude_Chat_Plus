// What a paste into a note becomes. The clipboard's HTML is parsed inertly (DOMParser, never inserted into the
// page) and turned into Markdown with the same converter the chat export uses.
import { toMarkdown } from './markdown.js';

/** Tags that carry structure: only HTML with one of these is worth converting; plain styled spans are not. */
const STRUCTURE = /<(h[1-6]|ul|ol|li|pre|table|blockquote|strong|b|em|i|code|a|img)[\s>]/i;

/** Clipboard HTML -> Markdown ('' when the HTML has no structure or yields nothing). @param {string} html @param {(html: string) => ParentNode} [parse] */
export function htmlToMarkdown(html, parse = (s) => new DOMParser().parseFromString(s, 'text/html').body) {
  if (!html || !STRUCTURE.test(html)) return '';
  try {
    return toMarkdown(parse(html)).trim();
  } catch {
    return '';
  }
}

/**
 * Text to insert for a paste: converted HTML when it has structure, else the plain text as it is.
 * @param {{ html?: string, text?: string }} clip
 * @param {(html: string) => ParentNode} [parse]
 */
export function pasteToMarkdown({ html = '', text = '' }, parse) {
  return htmlToMarkdown(html, parse) || text;
}

/** Image files on the clipboard (screenshots, copied pictures). @param {DataTransfer | null} dt */
export function clipboardImages(dt) {
  return [...(dt?.items ?? [])].filter((i) => i.kind === 'file' && /^image\//.test(i.type)).map((i) => i.getAsFile()).filter((f) => !!f);
}

/** Markdown that starts a block (heading, list, fence, quote, table, picture) or spans lines: it gets its own paragraph. */
export const isBlockText = (s) => /\n/.test(s) || /^(#{1,6} |[-*+] |\d+[.)] |> |\||```|!\[)/.test(s);

/** `text` with blank lines around it so it never fuses with the text before or after the caret. */
export function spaced(text, before, after) {
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const tail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  return `${lead}${text}${tail}`;
}

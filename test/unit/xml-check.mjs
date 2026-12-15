// Test helper: a strict-enough XML well-formedness check (no dependency): balanced tags, quoted attributes,
// valid entities, no characters XML 1.0 forbids.
import assert from 'node:assert/strict';

export function assertWellFormed(xml, name = 'xml') {
  // eslint-disable-next-line no-control-regex
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/.test(xml), `${name}: forbidden character`);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(xml), `${name}: lone surrogate`);
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
  const stack = [];
  let roots = 0;
  for (const part of body.split(/(<[^>]*>)/)) {
    if (!part) continue;
    if (!part.startsWith('<')) {
      assert.ok(!/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(part), `${name}: bad entity in text near "${part.slice(0, 40)}"`);
      assert.ok(stack.length || !part.trim(), `${name}: text outside the root`);
      continue;
    }
    const close = /^<\/([^\s>]+)\s*>$/.exec(part);
    if (close) {
      assert.equal(stack.pop(), close[1], `${name}: mismatched </${close[1]}>`);
      continue;
    }
    const open = /^<([^\s/>]+)((?:\s+[^\s=]+="[^"<]*")*)\s*(\/?)>$/.exec(part);
    assert.ok(open, `${name}: malformed tag ${part.slice(0, 80)}`);
    assert.ok(!/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(open[2]), `${name}: bad entity in attribute`);
    if (!stack.length) roots += 1;
    if (!open[3]) stack.push(open[1]);
  }
  assert.equal(stack.length, 0, `${name}: unclosed ${stack.join(',')}`);
  assert.equal(roots, 1, `${name}: one root element`);
}

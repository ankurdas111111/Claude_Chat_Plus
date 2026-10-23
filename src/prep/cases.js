// Test cases for DSA-style exercises: stdin -> expected stdout.
// Pure functions only (unit-tested in test/unit/cases.test.mjs).

export const COMPARE_MODES = [
  ['trim', 'Ignore trailing spaces', 'Each line compared after removing trailing spaces; blank lines at the end ignored'],
  ['tokens', 'Ignore all whitespace', 'Compares the sequence of words/numbers; line breaks and spacing do not matter'],
  ['unordered', 'Any line order', 'Same lines in any order (for "print all pairs" style problems)'],
  ['float', 'Numbers ±1e-6', 'Like "ignore all whitespace", but numbers may differ by 1e-6 (absolute or relative)'],
  ['exact', 'Exact', 'Byte-for-byte, except Windows line endings'],
];

export const MAX_CASES = 50;

const normalizeNewlines = (s) => String(s ?? '').replace(/\r\n?/g, '\n');

function trimLines(s) {
  const lines = normalizeNewlines(s).split('\n').map((l) => l.replace(/[ \t]+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

const sortedLines = (s) => trimLines(s).map((l) => l.trim()).filter(Boolean).sort();

const tokens = (s) => normalizeNewlines(s).split(/\s+/).filter(Boolean);

function numbersClose(a, b, eps = 1e-6) {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return a === b;
  return Math.abs(x - y) <= eps || Math.abs(x - y) <= eps * Math.max(Math.abs(x), Math.abs(y));
}

/** @returns {{ pass: boolean, line?: number, got?: string, want?: string, note?: string }} */
export function compareOutput(actual, expected, mode = 'trim') {
  if (mode === 'exact') {
    const a = normalizeNewlines(actual);
    const e = normalizeNewlines(expected);
    if (a === e) return { pass: true };
    return firstLineDiff(a.split('\n'), e.split('\n'));
  }
  if (mode === 'tokens' || mode === 'float') {
    const a = tokens(actual);
    const e = tokens(expected);
    const same = mode === 'float' ? (x, y) => x === y || numbersClose(x, y) : (x, y) => x === y;
    const n = Math.max(a.length, e.length);
    for (let i = 0; i < n; i += 1) {
      if (i >= a.length || i >= e.length || !same(a[i], e[i])) {
        return {
          pass: false,
          got: a[i] ?? '(nothing)',
          want: e[i] ?? '(nothing more)',
          note: `token ${i + 1}`,
        };
      }
    }
    return { pass: true };
  }
  if (mode === 'unordered') {
    const a = sortedLines(actual);
    const e = sortedLines(expected);
    if (a.length === e.length && a.every((l, i) => l === e[i])) return { pass: true };
    const missing = multisetMinus(e, a);
    const extra = multisetMinus(a, e);
    return {
      pass: false,
      got: extra[0] ?? '(nothing extra)',
      want: missing[0] ?? '(nothing missing)',
      note: `${missing.length} missing, ${extra.length} unexpected line${extra.length === 1 ? '' : 's'}`,
    };
  }
  return firstLineDiff(trimLines(actual), trimLines(expected));
}

/** Items of `from` left over after removing one occurrence per item of `take` (duplicates counted). */
function multisetMinus(from, take) {
  const left = new Map();
  for (const x of take) left.set(x, (left.get(x) ?? 0) + 1);
  return from.filter((x) => {
    const n = left.get(x) ?? 0;
    if (n) left.set(x, n - 1);
    return !n;
  });
}

function firstLineDiff(a, e) {
  const n = Math.max(a.length, e.length);
  for (let i = 0; i < n; i += 1) {
    if (a[i] !== e[i]) {
      return {
        pass: false,
        line: i + 1,
        got: a[i] ?? '(no more output)',
        want: e[i] ?? '(output should have ended)',
      };
    }
  }
  return { pass: true };
}

/** Status of one case result from the runner + comparison. */
export function judgeCase(result, expected, mode) {
  if (!result || result.skipped) return { verdict: 'skipped', label: 'Not run' };
  if (result.timedOut) return { verdict: 'tle', label: 'Time limit exceeded' };
  if (result.exitCode !== 0) {
    const first = String(result.stderr ?? '').split('\n').find((l) => l.trim()) ?? `exit code ${result.exitCode}`;
    return { verdict: 're', label: 'Runtime error', detail: first.trim() };
  }
  if (expected == null || String(expected).trim() === '') {
    return { verdict: 'ran', label: 'Ran (no expected output)' };
  }
  const cmp = compareOutput(result.stdout, expected, mode);
  return cmp.pass ? { verdict: 'pass', label: 'Passed' } : { verdict: 'wa', label: 'Wrong answer', diff: cmp };
}

export function summarize(judged) {
  const total = judged.length;
  const passed = judged.filter((j) => j.verdict === 'pass').length;
  const checked = judged.filter((j) => j.verdict !== 'ran' && j.verdict !== 'skipped').length;
  return { total, passed, checked, allPassed: checked > 0 && passed === checked && checked === total };
}

// ---------- reading cases out of text ----------

const HEADING =
  /^\s*(?:#{1,4}\s*)?(?:\*\*)?\s*(?:sample\s+|example\s+)?(input|output|expected(?:\s+output)?)(?:\s*#?\d+)?\s*(?:\*\*)?\s*([:：])?\s*(?:\*\*)?\s*(.*)$/i;

/**
 * Reads input/output pairs from free text such as a problem statement or a ```cases block:
 *   Input:            ### input          Sample Input 1
 *   3                 3                  3
 *   1 2 3             1 2 3              1 2 3
 *   Output:           ### output         Sample Output 1
 *   6                 6                  6
 * Text after "Input:" on the same line counts as the first line ("Input: 5").
 * An output ends at the end of its ``` block, or (outside blocks) at a blank line or heading, so the
 * prose after an example is not swallowed. Pass Markdown (fences intact) when reading a page.
 * Returns [] when nothing pairs up.
 */
export function parseCases(text) {
  const lines = normalizeNewlines(text).split('\n');
  const out = [];
  let cur = null;
  let section = null;
  const flush = () => {
    if (cur && cur.input !== null && cur.expected !== null) {
      out.push({ input: tidy(cur.input), expected: tidy(cur.expected) });
    }
  };
  let fenced = false;
  for (const raw of lines) {
    if (/^\s*```/.test(raw)) {
      fenced = !fenced;
      // A sample's output ends with its code block.
      if (!fenced && section === 'expected' && cur?.expected.trim()) section = null;
      continue;
    }
    const h = raw.match(HEADING);
    if (h && (h[2] || h[3].trim() === '')) {
      const kind = h[1].toLowerCase().startsWith('input') ? 'input' : 'expected';
      if (kind === 'input') {
        flush();
        cur = { input: '', expected: null };
      } else if (!cur) {
        continue; // an output without an input: not a case
      } else {
        cur.expected = '';
      }
      section = kind;
      const rest = h[3].trim();
      if (rest) cur[section] += `${rest}\n`;
      continue;
    }
    if (!cur || !section) continue;
    if (section === 'expected' && !fenced && cur.expected.trim() && (raw.trim() === '' || /^\s*#{1,6}\s/.test(raw))) {
      // Outside code blocks, a blank line or a heading after some output ends it ("Output: 6" then prose).
      section = null;
      continue;
    }
    if (/^\s*(?:#{1,4}\s*|\*\*)?\s*(?:explanation|constraints?|notes?|follow[- ]?up|example\s*#?\d*|sample\s*#?\d*)\s*(?:\*\*)?\s*(?:[:：]|$)/i.test(raw)) {
      section = null;
      continue;
    }
    cur[section] += `${raw}\n`;
  }
  flush();
  return out.filter((c) => c.input !== '' || c.expected !== '').slice(0, MAX_CASES);
}

function tidy(s) {
  return s.replace(/^\n+/, '').replace(/\s+$/, '');
}

/** Message asking Claude for extra edge-case tests in a format parseCases() reads back. */
export function edgeCasePrompt({ title, goal, files, existing }) {
  const code = files
    .map((f) => `// ${f.name}\n${f.content}`)
    .join('\n\n');
  return [
    `I'm practising "${title || 'this problem'}". Please give me 6 extra test cases for it: tricky edge cases (empty or minimum input, maximum sizes, duplicates, negatives, overflow, already-sorted, all-equal), each with the exact expected output.`,
    goal ? `Problem: ${goal}` : '',
    'Do not explain the solution and do not fix my code. Put ALL cases in ONE code block exactly like this:',
    '```cases\n### input\n<stdin lines>\n### output\n<expected stdout lines>\n### input\n...\n```',
    existing ? `I already have ${existing} case${existing === 1 ? '' : 's'}; don't repeat them.` : '',
    'My program reads stdin in this format:',
    '```java\n' + code.slice(0, 6000) + '\n```',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Short text block for a submission: what the cases showed. */
export function casesReport(cases, judged) {
  if (!judged?.length) return '';
  const s = summarize(judged);
  const lines = [`Test cases: ${s.passed}/${s.total} passed (run locally).`];
  judged.forEach((j, i) => {
    if (j.verdict === 'pass') return;
    const c = cases[i] ?? {};
    lines.push(`- Case ${i + 1}: ${j.label}${j.detail ? ` (${j.detail})` : ''}`);
    lines.push(`  input: ${oneLine(c.input)}`);
    if (j.diff) lines.push(`  expected: ${oneLine(j.diff.want)} | got: ${oneLine(j.diff.got)}${j.diff.line ? ` (line ${j.diff.line})` : ''}`);
  });
  return lines.join('\n');
}

function oneLine(s, max = 160) {
  const t = String(s ?? '').replace(/\n/g, ' ⏎ ');
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

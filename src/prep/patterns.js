// DSA patterns: catalogue, auto-detection from exercise text, and progress summaries.
// Pure functions only (unit-tested in test/unit/patterns.test.mjs).

export const PATTERNS = [
  ['arrays-hashing', 'Arrays & hashing', /\b(hash ?map|hash ?set|frequency|anagram|two sum|duplicate|group by|count(ing)? occurrences)\b/gi],
  ['two-pointers', 'Two pointers', /\b(two[- ]pointers?|palindrome|pair with|3sum|three sum|container with most water|remove duplicates from sorted)\b/gi],
  ['sliding-window', 'Sliding window', /\b(sliding window|substring|subarray of size|longest (substring|subarray)|at most k|minimum window)\b/gi],
  ['prefix-sum', 'Prefix sums', /\b(prefix sums?|range sum|subarray sum equals|cumulative sum)\b/gi],
  ['binary-search', 'Binary search', /\b(binary search|sorted array|search in rotated|lower bound|upper bound|minimi[sz]e the maximum|koko|capacity to ship)\b/gi],
  ['stack', 'Stack / monotonic stack', /\b(stack|valid parenthes[ie]s|next greater|monotonic|daily temperatures|histogram)\b/gi],
  ['linked-list', 'Linked list', /\b(linked ?list|listnode|reverse a list|cycle detection|merge two sorted lists)\b/gi],
  ['trees', 'Trees & BST', /\b(binary tree|bst|treenode|inorder|preorder|postorder|lowest common ancestor|level order|tree depth)\b/gi],
  ['heap', 'Heap / top-k', /\b(heap|priority ?queue|top[- ]?k|kth (largest|smallest)|median of|merge k)\b/gi],
  ['intervals', 'Intervals', /\b(intervals?|meeting rooms?|merge overlapping|insert interval)\b/gi],
  ['greedy', 'Greedy', /\b(greedy|jump game|gas station|activity selection|minimum number of (coins|arrows))\b/gi],
  ['backtracking', 'Backtracking', /\b(backtrack(ing)?|permutations?|combinations?|subsets?|n[- ]queens|sudoku|word search)\b/gi],
  ['graphs', 'Graphs (BFS/DFS)', /\b(graph|bfs|dfs|breadth[- ]first|depth[- ]first|number of islands|connected components?|topological|course schedule|shortest path|dijkstra)\b/gi],
  ['union-find', 'Union-find', /\b(union[- ]find|disjoint set|dsu|redundant connection)\b/gi],
  ['dp', 'Dynamic programming', /\b(dynamic programming|\bdp\b|memoi[sz]|knapsack|longest common subsequence|edit distance|coin change|climbing stairs|house robber|lis\b)\b/gi],
  ['trie', 'Trie', /\b(trie|prefix tree|autocomplete|word dictionary)\b/gi],
  ['bits', 'Bit manipulation', /\b(bit(wise)?|xor|single number|power of two|count(ing)? bits)\b/gi],
  ['math', 'Math & simulation', /\b(gcd|lcm|prime|sieve|modulo|matrix rotation|spiral|simulation)\b/gi],
].map(([id, label, re]) => ({ id, label, re }));

export const PATTERN_LABEL = Object.fromEntries(PATTERNS.map((p) => [p.id, p.label]));

/** Best-guess pattern from free text; null when nothing matches. Earlier, more specific hits win ties. */
export function detectPattern(text) {
  const t = String(text ?? '');
  let best = null;
  let bestCount = 0;
  for (const p of PATTERNS) {
    const n = (t.match(p.re) ?? []).length; // p.re is global: match() counts every hit
    if (n > bestCount) {
      best = p.id;
      bestCount = n;
    }
  }
  return best;
}

const DAY = 86400000;

/**
 * Per-pattern progress from saved projects.
 * project.meta.pattern, project.caseRuns[] ({ at, passed, total }), project.meta.level, project.stats.hintsUsed
 */
export function summarizePatterns(projects, now = Date.now()) {
  const rows = new Map(PATTERNS.map((p) => [p.id, { id: p.id, label: p.label, problems: 0, solved: 0, independent: 0, last: 0, hints: 0 }]));
  for (const p of projects) {
    const id = p?.meta?.pattern;
    if (!id || !rows.has(id)) continue;
    const r = rows.get(id);
    r.problems += 1;
    const runs = p.caseRuns ?? [];
    const solved = runs.some((x) => x.total > 0 && x.passed === x.total);
    if (solved) r.solved += 1;
    if (solved && !(p.stats?.hintsUsed > 0)) r.independent += 1;
    r.hints += p.stats?.hintsUsed ?? 0;
    r.last = Math.max(r.last, p.updatedAt ?? 0, ...runs.map((x) => x.at ?? 0));
  }
  const list = [...rows.values()];
  for (const r of list) {
    r.daysSince = r.last ? Math.floor((now - r.last) / DAY) : null;
    // 0..100: solved share, weighted toward hint-free solves, minus decay after 2 weeks idle.
    const base = r.problems ? (100 * (r.solved + r.independent)) / (2 * Math.max(r.problems, 3)) : 0;
    const decay = r.daysSince != null && r.daysSince > 14 ? Math.min(30, r.daysSince - 14) : 0;
    r.strength = Math.max(0, Math.round(base - decay));
  }
  return list;
}

/** The pattern to practise next: never-tried core patterns first, then the weakest / stalest. */
export function nextPattern(summary) {
  const core = ['arrays-hashing', 'two-pointers', 'sliding-window', 'binary-search', 'stack', 'trees', 'graphs', 'dp', 'heap', 'intervals', 'backtracking', 'linked-list'];
  const untried = core.map((id) => summary.find((r) => r.id === id)).find((r) => r && r.problems === 0);
  if (untried) return { ...untried, reason: 'not practised yet' };
  const ranked = summary
    .filter((r) => r.problems > 0)
    .sort((a, b) => a.strength - b.strength || (b.daysSince ?? 0) - (a.daysSince ?? 0));
  const r = ranked[0];
  if (!r) return null;
  return { ...r, reason: r.daysSince > 14 ? `last practised ${r.daysSince} days ago` : `strength ${r.strength}/100` };
}

export function problemRequestPrompt(patternId, level = 'medium') {
  const label = PATTERN_LABEL[patternId] ?? patternId;
  return [
    `Give me one ${level} interview problem that is solved with the "${label}" pattern. Don't name the pattern in the problem and don't give hints or the solution.`,
    'Write it like a real interview question: a short story, the exact stdin input format and stdout output format, constraints, and 2 examples written as:',
    'Input:\n<stdin>\nOutput:\n<stdout>',
    'Then give Java starter code: a public class Main whose main method reads the input from System.in with a Scanner or BufferedReader, calls a method I will implement (body: // TODO), and prints the result.',
  ].join('\n\n');
}

// ---------- mock interview history ----------

/** project.interviews[]: { startedAt, endedAt, limitMin, minutesUsed, hintsUsed, cases: { passed, total } | null, selfScore? } */
export function summarizeInterviews(projects) {
  const all = [];
  for (const p of projects) {
    const project = p.project ?? p;
    for (const iv of project.interviews ?? []) {
      all.push({ ...iv, title: project.meta?.title || project.files?.[0]?.name || 'Untitled', key: p.key });
    }
  }
  all.sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const done = all.filter((x) => x.endedAt);
  const withCases = done.filter((x) => x.cases?.total);
  const inTime = done.filter((x) => !x.limitMin || x.minutesUsed <= x.limitMin);
  const rated = done.filter((x) => x.selfScore);
  return {
    list: all,
    count: done.length,
    avgMinutes: done.length ? Math.round(done.reduce((s, x) => s + (x.minutesUsed ?? 0), 0) / done.length) : null,
    passRate: withCases.length
      ? Math.round((100 * withCases.reduce((s, x) => s + x.cases.passed, 0)) / withCases.reduce((s, x) => s + x.cases.total, 0))
      : null,
    inTimeRate: done.length ? Math.round((100 * inTime.length) / done.length) : null,
    avgSelfScore: rated.length ? Math.round((10 * rated.reduce((a, x) => a + x.selfScore, 0)) / rated.length) / 10 : null,
  };
}

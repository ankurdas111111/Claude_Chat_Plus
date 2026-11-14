// Mock-round scorecards: the fixed dimensions per round type, the parser for the ```scorecard block Claude
// writes at the end of a round, and the per-dimension trend across rounds. Pure (test/unit/scorecard.test.mjs).
//
// Scale 0/1/2 (a coarse scale leaves a grader less room to drift than 1-10): 0 missing or wrong, 1 partial, 2 strong.
// Block shape: { "dimensions": { "<dimension>": 0|1|2, … }, "first_gap": "…", "missed": ["…", …] }

/** Fixed dimensions per round type. LLD/coding follow the usual coding-interview rubric; HLD follows the delivery order. */
export const DIMENSIONS = {
  lld: ['communication', 'problem_solving', 'technical_competency', 'testing', 'design_extensibility'],
  hld: ['requirements', 'estimation', 'api_data_model', 'high_level_design', 'deep_dive', 'tradeoffs', 'communication'],
};

const DIMENSION_LABEL = {
  communication: 'Communication',
  problem_solving: 'Problem solving',
  technical_competency: 'Technical competency',
  testing: 'Testing',
  design_extensibility: 'Design & extensibility',
  requirements: 'Requirements',
  estimation: 'Estimation',
  api_data_model: 'API & data model',
  high_level_design: 'High-level design',
  deep_dive: 'Deep dive',
  tradeoffs: 'Trade-offs',
};

export const SCALE_TEXT = '0 = missing or wrong, 1 = partial, 2 = strong';

const MAX_GAP = 240;
const MAX_MISSED = 6;
const MAX_ITEM = 200;
const MAX_TRIES = 400; // opening braces tried per "dimensions" key, nearest first

/** Balanced `{…}` starting at text[start], string-aware. Returns the end index or -1. */
function matchBrace(text, start) {
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}' && --depth === 0) return i;
  }
  return -1;
}

/** The keys are exactly the round type's dimensions (object keys are unique, so equal length + all present). */
const sameDims = (keys, want) => !!want && keys.length === want.length && want.every((d) => keys.includes(d));

/** Check one parsed object. Returns { kind, scores, first_gap, missed } or null. Nothing is clamped or guessed. */
function validate(obj, kind) {
  const dims = obj?.dimensions;
  if (!dims || typeof dims !== 'object' || Array.isArray(dims)) return null;
  const keys = Object.keys(dims);
  const k = kind ?? Object.keys(DIMENSIONS).find((name) => sameDims(keys, DIMENSIONS[name]));
  const want = DIMENSIONS[k];
  if (!sameDims(keys, want)) return null; // unknown or missing dimension
  const scores = {};
  for (const d of want) {
    const v = dims[d];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 2) return null; // out of the 0/1/2 scale
    scores[d] = v;
  }
  const gap = obj.first_gap ?? '';
  const missed = obj.missed ?? [];
  if (typeof gap !== 'string' || !Array.isArray(missed) || missed.some((m) => typeof m !== 'string')) return null;
  return {
    kind: k,
    scores,
    first_gap: gap.replace(/\s+/g, ' ').trim().slice(0, MAX_GAP),
    missed: missed.map((m) => m.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM)).filter(Boolean).slice(0, MAX_MISSED),
  };
}

/**
 * The scorecard Claude wrote at the end of a round, or null. Works on markdown (a ```scorecard fence) and on the
 * rendered text of a code block (the label line then the JSON). Surrounding prose is ignored; when several
 * objects qualify, the last one wins. `kind` ('lld' | 'hld') is optional: it is inferred from the dimensions.
 */
export function parseScorecard(text, kind = null) {
  const t = String(text ?? '');
  if (!t.includes('dimensions')) return null;
  // From the last "dimensions" key backwards, try the opening braces before it, nearest first: the object that
  // holds the key starts there. Searching from the end means code before the block (Java, many braces) never
  // pushes the scorecard out of reach.
  for (let key = t.lastIndexOf('"dimensions"'); key !== -1; key = key > 0 ? t.lastIndexOf('"dimensions"', key - 1) : -1) {
    let tries = 0;
    for (let s = t.lastIndexOf('{', key - 1); s !== -1 && tries < MAX_TRIES; s = s > 0 ? t.lastIndexOf('{', s - 1) : -1, tries += 1) {
      const end = matchBrace(t, s);
      if (end < key) continue; // closes before the key (or never): not the object holding it
      let obj;
      try {
        obj = JSON.parse(t.slice(s, end + 1));
      } catch {
        continue;
      }
      const ok = validate(obj, kind);
      if (ok) return ok;
    }
  }
  return null;
}

/** "Requirements 2 · Estimation 1 · …" in the round type's dimension order. */
export function scoreLine(scores, kind) {
  return (DIMENSIONS[kind] ?? Object.keys(scores)).filter((d) => d in scores).map((d) => `${DIMENSION_LABEL[d] ?? d} ${scores[d]}`).join(' · ');
}

/** Rounds oldest first by `at` (a copy). */
export const oldestFirst = (rounds) => [...(rounds ?? [])].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));

/**
 * One dimension across rounds: "Trade-offs 1 → 2" (the last four rounds at most), or null with fewer than two
 * scored rounds. rounds: [{ at, scores }], sorted here unless `sorted` says they already are oldest first.
 */
export function trendText(rounds, dim, { sorted = false } = {}) {
  const values = (sorted ? (rounds ?? []) : oldestFirst(rounds)).map((r) => r?.scores?.[dim]).filter((v) => Number.isInteger(v));
  return values.length < 2 ? null : `${DIMENSION_LABEL[dim] ?? dim} ${values.slice(-4).join(' → ')}`;
}

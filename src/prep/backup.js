// Backup / restore helpers for the learning history (ccp* storage keys). Pure (test/unit/backup.test.mjs).
import { mergePlan } from './plan.js';
import { mergeDrills } from './drills.js';
import { mergeDsa } from './dsa.js';
import { mergeBoards } from './board.js';
import { NOTES_KEY, NOTE_IMG_PREFIX, NOTE_BODY_PREFIX, isNoteImgKey, isNoteBodyKey, isNoteBody, isImageDataUrl, mergeNotes, mergeNoteBody, notesIndex } from './notes.js';
//
// What a backup holds besides exercises and mistakes: evidence, concept marks, XP activity, badges, quiz
// history and results, bookmarks, saved prompts, the interview kit and rounds. NOT the transient keys that
// hold tab ids or one-off state (ccpHelperReply:*, ccpPendingQuiz, ccpSeenMsgs, ccpToolsTab, ccpJump,
// ccpHelperLinks, ccpDoubtLinks): restoring them on another browser would point at tabs that do not exist.
//
// Notes: ccpNotes (the index), one ccpNote:<id> per note's text and one ccpNoteImg:<id> per pasted image, so a
// restore is complete. SIZE: images are data URLs of up to 1600px (about 100 KB to 1 MB each), so a notebook with
// many screenshots makes a backup file of tens of MB. The per-note keys are not in BACKUP_KEYS; isLearningKey and
// LEARNING_KEY_PATTERN accept them by prefix. A merge keeps the stored image when both sides have one (an image id
// never changes); a note and its text each keep the newer updatedAt.

export const BACKUP_VERSION = 2;

/**
 * Learning keys that belong in a backup. `cap`: how many newest items the extension keeps (the writers in
 * src/tools/learn.js and index.js read their caps from here, so a merge keeps exactly what they keep).
 * `list`: stored as an array (everything else is an object).
 */
export const BACKUP_KEYS = {
  ccpEvidence: { cap: 3000, list: true },
  ccpActivity: { cap: 5000, list: true },
  ccpQuizzes: { cap: 500, list: true },
  ccpBadges: { list: true },
  ccpMarks: {},
  ccpResults: { cap: 200 },
  ccpBookmarks: { cap: 500, list: true },
  ccpPrompts: { list: true },
  ccpKit: {},
  ccpRound: {},
  ccpRounds: { cap: 20 }, // per problem
  ccpPlan: {}, // the Plan tab: topic states + graded sessions (prep/plan.js)
  ccpDrills: {}, // syntax drills: per-drill schedule, attempt log, skeleton rounds (prep/drills.js)
  [NOTES_KEY]: {}, // the Notes tab: { [id]: note } (prep/notes.js)
  ccpDsa: {}, // C++ practice: problems, your code, reviews (prep/dsa.js)
  ccpBoards: {}, // HLD whiteboard pages (prep/board.js)
  ccpSql: {}, // SQL practice: tasks, your queries and predictions, reviews (prep/sql.js; same shape)
};

export const LEARNING_KEY_PATTERN = new RegExp(`^(?:${Object.keys(BACKUP_KEYS).join('|')}|(?:${NOTE_IMG_PREFIX}|${NOTE_BODY_PREFIX})[A-Za-z0-9_-]{1,64})$`);

export const isLearningKey = (key) => Object.hasOwn(BACKUP_KEYS, key) || isNoteImgKey(key) || isNoteBodyKey(key);

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const at = (x) => (x && typeof x.at === 'number' ? x.at : 0);

function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

/**
 * Concatenate (current first) and drop items with identical JSON; `byId` dedupes by `id` instead (the backup wins).
 * @param {any[]} current
 * @param {any[]} incoming
 * @param {{ byId?: boolean, key?: (item: any) => string }} [opts]
 */
function concatUnique(current, incoming, { byId = false, key } = {}) {
  const out = new Map();
  for (const item of [...current, ...incoming]) {
    const k = key ? key(item) : byId && item && item.id != null ? `id:${item.id}` : stableStringify(item);
    out.delete(k); // later wins and moves to the end
    out.set(k, item);
  }
  return [...out.values()];
}

/** Keep the newest `cap` items of a list that is oldest-first (evidence, activity, quizzes, rounds). */
function newestLast(list, cap) {
  const sorted = list.map((x, i) => [x, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((p) => p[0]);
  return cap ? sorted.slice(-cap) : sorted;
}

/**
 * Merge one learning key: `current` is what the browser holds now (undefined when absent), `incoming` the
 * backup's value. Returns the value to store. Anything of an unexpected shape falls back to the backup's value.
 */
export function mergeLearning(key, current, incoming) {
  if (current === undefined || current === null) return incoming;
  if (incoming === undefined || incoming === null) return current;
  if (!validLearningValue(key, current) || !validLearningValue(key, incoming)) return incoming;
  if (isNoteImgKey(key)) return current; // same id, same picture
  if (isNoteBodyKey(key)) return mergeNoteBody(current, incoming);
  const cap = BACKUP_KEYS[key]?.cap ?? 0;
  switch (key) {
    case 'ccpEvidence':
    case 'ccpActivity':
    case 'ccpQuizzes':
      return newestLast(concatUnique(current, incoming), cap);
    case 'ccpRounds':
      // { [kind]: { [problemId]: [scorecard] } }: per problem, dedupe by message hash, keep the newest 20.
      return mergeNested(current, incoming, (cur, list) =>
        Array.isArray(list) && Array.isArray(cur) ? newestLast(concatUnique(cur, list, { key: (x) => x?.msg ?? stableStringify(x) }), cap) : list,
      );
    case 'ccpBadges':
      return [...new Set([...current, ...incoming])];
    case 'ccpBookmarks':
      // Stored newest first.
      return concatUnique(current, incoming, { byId: true }).sort((a, b) => at(b) - at(a)).slice(0, cap);
    case 'ccpPrompts':
      return concatUnique(current, incoming, { byId: true });
    case 'ccpMarks':
      return { ...current, ...incoming };
    case 'ccpResults': {
      const all = { ...current };
      for (const [k, v] of Object.entries(incoming)) if (!all[k] || at(v) >= at(all[k])) all[k] = v;
      return Object.fromEntries(Object.entries(all).sort((a, b) => at(b[1]) - at(a[1])).slice(0, cap));
    }
    case 'ccpKit':
      // { [kind]: { [problemId]: { status, at } } }: the newer entry wins.
      return mergeNested(current, incoming, (cur, v) => (!cur || at(v) >= at(cur) ? v : cur));
    case 'ccpRound':
      // One round in progress: the more recently started one stays.
      return (Number(current.startedAt) || 0) > (Number(incoming.startedAt) || 0) ? current : incoming;
    case 'ccpPlan':
      return mergePlan(current, incoming);
    case 'ccpDrills':
      return mergeDrills(current, incoming);
    case NOTES_KEY:
      return notesIndex(mergeNotes(current, incoming)); // by id, the newest updatedAt wins
    case 'ccpDsa':
    case 'ccpSql':
      return mergeDsa(current, incoming);
    case 'ccpBoards':
      return mergeBoards(current, incoming);
    default:
      return incoming;
  }
}

/**
 * Two-level merge of { [kind]: { [id]: leaf } } objects: a section that is not an object on either side takes
 * the backup's; inside a section `leaf(currentLeaf, incomingLeaf)` decides each id.
 */
function mergeNested(current, incoming, leaf) {
  const out = { ...current };
  for (const [kind, items] of Object.entries(incoming)) {
    if (!isObj(items) || !isObj(out[kind])) {
      out[kind] = items;
      continue;
    }
    out[kind] = { ...out[kind] };
    for (const [id, v] of Object.entries(items)) out[kind][id] = leaf(out[kind][id], v);
  }
  return out;
}

/** Merge the learning keys of a backup (the caller passes only those) into the current storage: { key: value to store }. */
export function mergeLearningData(currentAll, incoming) {
  const out = {};
  for (const [k, v] of Object.entries(incoming)) out[k] = mergeLearning(k, currentAll?.[k], v);
  return out;
}

/** A value of the right shape for its key (a hand-edited or damaged file must not poison storage). */
export function validLearningValue(key, value) {
  if (isNoteImgKey(key)) return isImageDataUrl(value);
  if (isNoteBodyKey(key)) return isNoteBody(value);
  return BACKUP_KEYS[key]?.list ? Array.isArray(value) : isObj(value);
}

/** Number of learning entries in a backup, for the import dialog. */
export function learningCount(data) {
  return Object.keys(data ?? {}).filter((k) => isLearningKey(k) && !isNoteImgKey(k) && !isNoteBodyKey(k)).length;
}

// Motivation layer: XP, levels, streak, daily goal, badges. Pure (test/unit/progress.test.mjs).
// Only active work earns XP (answering, reviewing, getting code to run, asking): reading earns nothing,
// so the numbers track practice, not scrolling.
//
// activity: [{ at, kind, xp, label }] where kind is one of the keys below.

export const XP = {
  'answer-right': 10,
  'answer-partial': 6,
  'answer-wrong': 3,
  'review-remembered': 8,
  'review-forgot': 2,
  'run-ok': 5,
  doubt: 2,
};
// Per-day caps for the easy-to-repeat ones.
export const DAILY_CAP = { 'run-ok': 30, doubt: 10 };
export const DAILY_GOAL = 50;

const LEVEL_NAMES = ['Novice', 'Apprentice', 'Practitioner', 'Engineer', 'Senior engineer', 'Staff engineer', 'Principal'];

export const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** XP this new activity is worth given what already happened today (applies the daily caps). */
export function xpFor(kind, activity, now = Date.now()) {
  const base = XP[kind] ?? 0;
  const cap = DAILY_CAP[kind];
  if (!cap) return base;
  const today = dayKey(now);
  const used = activity.filter((a) => a.kind === kind && dayKey(a.at) === today).reduce((s, a) => s + a.xp, 0);
  return Math.max(0, Math.min(base, cap - used));
}

/** Level n needs 100·n·(n+1)/2 total XP: 100, 300, 600, 1000, … */
export function levelFor(xp) {
  let n = 0;
  while (100 * ((n + 1) * (n + 2)) / 2 <= xp) n += 1;
  const floor = (100 * n * (n + 1)) / 2;
  const next = (100 * (n + 1) * (n + 2)) / 2;
  return { level: n + 1, name: LEVEL_NAMES[Math.min(n, LEVEL_NAMES.length - 1)], into: xp - floor, span: next - floor, next };
}

const dayBefore = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);

/**
 * Days with XP in a row, ending today (or yesterday: today is not over yet). Forgiving: one missed day in any 7,
 * between two study days, is a rest day and keeps the streak (a broken streak discourages; a repairable one much
 * less: Silverman & Barasch 2023). Rest days are not counted as study days. rest: one was used in the last 7 days.
 */
export function streakFor(activity, now = Date.now()) {
  const days = new Set(activity.filter((a) => a.xp > 0).map((a) => dayKey(a.at)));
  let d = new Date(now);
  if (!days.has(dayKey(d))) d = dayBefore(d);
  let n = 0;
  let rest = false;
  let lastRest = -Infinity;
  for (let i = 0; ; i += 1) {
    if (days.has(dayKey(d))) {
      n += 1;
      d = dayBefore(d);
    } else if (n > 0 && i - lastRest >= 7 && days.has(dayKey(dayBefore(d)))) {
      if (i < 7) rest = true;
      lastRest = i;
      d = dayBefore(d);
    } else break;
  }
  return { days: n, activeToday: days.has(dayKey(now)), rest };
}

export const BADGES = [
  ['first-answer', 'First answer', 'Answered your first quiz question'],
  ['perfect-quiz', 'Clean sweep', 'Every answer right in a quiz of 4 or more'],
  ['streak-3', '3-day streak', 'Practised 3 days in a row'],
  ['streak-7', 'Week streak', 'Practised 7 days in a row'],
  ['streak-30', 'Month streak', 'Practised 30 days in a row'],
  ['learned-5', '5 concepts learned', 'Five Java concepts at Learned'],
  ['learned-15', '15 concepts learned', 'Fifteen Java concepts at Learned'],
  ['comeback', 'Comeback', 'Got right a concept you had a mistake on'],
  ['answers-100', 'Hundred answers', 'Answered 100 questions'],
  ['reviewer', 'Reviewer', 'Cleared 10 due reviews'],
].map(([id, label, why]) => ({ id, label, why }));

/**
 * Which badges are earned now. ctx: { activity, quizzes: [{ right, total }], learned, comebacks }.
 */
export function earnedBadges({ activity, quizzes = [], learned = 0, comebacks = 0 }, now = Date.now()) {
  const answers = activity.filter((a) => a.kind.startsWith('answer-')).length;
  const reviews = activity.filter((a) => a.kind.startsWith('review-')).length;
  const streak = Math.max(streakFor(activity, now).days, longestStreak(activity));
  const has = {
    'first-answer': answers >= 1,
    'perfect-quiz': quizzes.some((q) => q.total >= 4 && q.right === q.total),
    'streak-3': streak >= 3,
    'streak-7': streak >= 7,
    'streak-30': streak >= 30,
    'learned-5': learned >= 5,
    'learned-15': learned >= 15,
    comeback: comebacks >= 1,
    'answers-100': answers >= 100,
    reviewer: reviews >= 10,
  };
  return BADGES.filter((b) => has[b.id]).map((b) => b.id);
}

/** The longest streak ever, with the same rest-day rule as streakFor. */
function longestStreak(activity) {
  const days = [...new Set(activity.filter((a) => a.xp > 0).map((a) => dayKey(a.at)))].sort();
  let best = 0;
  let run = 0;
  let prev = 0;
  let lastRest = -Infinity;
  for (const d of days) {
    const t = new Date(`${d}T12:00:00`).getTime();
    const gap = prev ? Math.round((t - prev) / 86400000) : 0;
    if (gap === 1) run += 1;
    else if (gap === 2 && t - lastRest >= 7 * 86400000) {
      run += 1;
      lastRest = t;
    } else {
      run = 1;
      lastRest = -Infinity;
    }
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

/** Everything the header shows. */
export function progressSummary(activity, now = Date.now()) {
  const total = activity.reduce((s, a) => s + a.xp, 0);
  const today = activity.filter((a) => dayKey(a.at) === dayKey(now)).reduce((s, a) => s + a.xp, 0);
  const answersToday = activity.filter((a) => a.kind.startsWith('answer-') && dayKey(a.at) === dayKey(now));
  return {
    xp: total,
    today,
    goal: DAILY_GOAL,
    goalMet: today >= DAILY_GOAL,
    accuracyToday: answersToday.length ? Math.round((100 * answersToday.filter((a) => a.kind === 'answer-right').length) / answersToday.length) : null,
    ...levelFor(total),
    streak: streakFor(activity, now),
  };
}

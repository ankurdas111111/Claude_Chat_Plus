// Mock-interview history: summaries for the Progress view. Pure (unit-tested in test/unit/interviews.test.mjs).

/** projects: [{ key, project }]; project.interviews[]: { startedAt, endedAt, limitMin, minutesUsed, hintsUsed, track, selfScore? } */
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
  const inTime = done.filter((x) => !x.limitMin || x.minutesUsed <= x.limitMin);
  const rated = done.filter((x) => x.selfScore);
  return {
    list: all,
    count: done.length,
    avgMinutes: done.length ? Math.round(done.reduce((s, x) => s + (x.minutesUsed ?? 0), 0) / done.length) : null,
    inTimeRate: done.length ? Math.round((100 * inTime.length) / done.length) : null,
    avgSelfScore: rated.length ? Math.round((10 * rated.reduce((a, x) => a + x.selfScore, 0)) / rated.length) / 10 : null,
  };
}

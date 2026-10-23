// Saved prompt library. Placeholders filled at insert time:
//   {{selection}}  text selected on the page (or in the workspace editor)
//   {{code}}       the file open in the code workspace
//   {{input}}      asked for when inserting (a one-line value, e.g. a topic)
// Pure helpers only; storage lives in index.js.

export const PROMPTS_KEY = 'ccpPrompts';

export const DEFAULT_PROMPTS = [
  { id: 'hint', title: 'Hint, not the answer', body: "I'm stuck. Give me the smallest hint that gets me moving: one question or one idea. Do not show code or the solution." },
  { id: 'eli5', title: 'Explain simply', body: 'Explain this as if I know basic Java but not this topic. One short analogy, then the precise version, then one common mistake:\n\n{{selection}}' },
  { id: 'review', title: 'Senior code review', body: 'Review this like a senior engineer in a code review: correctness first, then edge cases, complexity, naming and structure. List issues by severity; do not rewrite the whole thing.\n\n```java\n{{code}}\n```' },
  { id: 'complexity', title: 'Time & space complexity', body: 'What are the time and space complexity of my approach? Walk through it step by step, then tell me if a better bound is possible (just the idea, no code).\n\n```java\n{{code}}\n```' },
  { id: 'dry-run', title: 'Dry-run my code', body: 'Dry-run my code on a small input of your choice. Show the variables after each important step as a table, and stop where it goes wrong if it does.\n\n```java\n{{code}}\n```' },
  { id: 'mock-mc', title: 'Mock machine-coding round', body: 'Act as my interviewer for a 90-minute machine-coding round: build {{input}} in Java. Give the requirements only, then wait. Let me ask clarifying questions, review my class design before I code, then check that the code runs, is extensible and handles edge cases. Score me at the end.' },
  { id: 'mock-lld', title: 'Mock LLD interview', body: 'Act as my interviewer for a low-level design round: design {{input}}. Start with the problem statement only and let me drive: requirements, entities, relationships, APIs, then code. Challenge my choices like a real interviewer. Score me at the end.' },
  { id: 'mock-hld', title: 'Mock system design', body: 'Act as my interviewer for a system design round: design {{input}}. Let me drive: requirements, capacity estimates, APIs, data model, high-level design, deep dives, bottlenecks. Ask follow-ups a staff engineer would ask. Score me at the end.' },
  { id: 'quiz', title: 'Quiz me (5 questions)', body: 'Quiz me with 5 multiple-choice questions on {{input}}, from easy to hard. Number them and give options as A) B) C) D). Do not show the answers until I reply.' },
  { id: 'compare', title: 'Compare two approaches', body: 'Compare these approaches for {{input}}: when to use each, trade-offs, complexity, and what an interviewer expects me to say. Keep it to a table plus 3 bullet points.' },
  { id: 'flashcards', title: 'Make flashcards', body: 'Turn the key ideas from your last answer into 8 short flashcards (Q on one line, A on the next). Focus on what I am likely to forget.' },
  { id: 'tldr', title: 'TL;DR of this chat', body: 'Summarise this conversation so far in at most 8 bullets: what I learned, what I got wrong, and what I should practise next.' },
];

export function normalizePrompts(list) {
  if (!Array.isArray(list)) return DEFAULT_PROMPTS.map((p) => ({ ...p }));
  return list
    .filter((p) => p && typeof p.title === 'string' && typeof p.body === 'string')
    .map((p) => ({ id: String(p.id || newId()), title: p.title.slice(0, 120), body: p.body.slice(0, 20000), uses: Number(p.uses) || 0, last: Number(p.last) || 0 }));
}

export function newId() {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const needsInput = (body) => /\{\{\s*input\s*\}\}/.test(body);

export function fillPrompt(body, { selection = '', code = '', input = '' } = {}) {
  return body
    .replace(/\{\{\s*selection\s*\}\}/g, selection.trim() || '(nothing selected)')
    .replace(/\{\{\s*code\s*\}\}/g, code.trim() || '(no code open in the workspace)')
    .replace(/\{\{\s*input\s*\}\}/g, input.trim());
}

/** Fuzzy-ish ranking: all query words must appear in title or body; title hits and recent use rank higher. */
export function searchPrompts(list, query, now = Date.now()) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list
    .map((p) => {
      const t = p.title.toLowerCase();
      const b = p.body.toLowerCase();
      if (!words.every((w) => t.includes(w) || b.includes(w))) return null;
      let score = words.reduce((s, w) => s + (t.startsWith(w) ? 6 : t.includes(w) ? 3 : 1), 0);
      score += Math.min(p.uses ?? 0, 10) * 0.3;
      if (p.last && now - p.last < 3 * 86400000) score += 1;
      return { p, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p);
}

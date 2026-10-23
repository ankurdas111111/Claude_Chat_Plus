// Text of a doubt as sent to the doubts chat. Shared by the page and the background script.

/** Pure; unit-tested in test/unit/doubts.test.mjs. */
export function doubtMessage({ quote, question, lessonTitle, first }) {
  const intro = first
    ? `This is my doubts chat. I'm studying "${lessonTitle}" in another chat and will send side questions here, each quoting the part I'm asking about. Answer briefly and clearly, with a small Java example when it helps, and stay on my question.\n\n---\n\n`
    : '';
  const quoted = quote ? `From my lesson:\n${quote.split('\n').map((l) => `> ${l}`).join('\n')}\n\n` : '';
  return `${intro}${quoted}My doubt: ${question || 'Explain this simply, with a small example.'}`;
}

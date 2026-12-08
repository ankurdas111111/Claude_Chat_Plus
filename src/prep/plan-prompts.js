// Session prompts: a compact lesson brief in consistent XML sections (role, learner, lesson, bridge, capstone,
// method, rules). Only what changes the teaching goes in: the topic's goal, its unmet prerequisites and the
// mistakes from related topics, never the whole curriculum or every historical mistake. The extension inserts
// it into Claude's message box; nothing is sent until you send it.
import { STAGE_BEHAVIOUR } from './plan-curriculum.js';
import { TOPIC_BY_ID, stateOf, masteryLabel, stageLabel, missingPrereqs, relatedMistakes, lastOutcome, currentMilestone, MISTAKE_LABEL, MISTAKE_CATS } from './plan.js';

/** Stable facts about the learner that change how to teach (sent with every prompt). */
export const PROFILE = [
  'I know DSA well in C++ and understand core OOP concepts.',
  'I have production exposure to Rails, Node/Express and Go: connect backend ideas to MVC, middleware, handlers and services where the mapping is accurate.',
  'I need practical Java fluency, and to rebuild independent implementation ability after relying heavily on AI-assisted coding.',
  'I have little hands-on Spring Boot experience: teach Spring from plain Java and explain what the framework does instead of treating annotations as magic.',
  'Java 17 baseline.',
].join(' ');

/** The six learning modes, plus Transfer (step 6 of a lesson, also scheduled on its own). */
export const MODES = {
  understand: 'Understand: a full adaptive micro-lesson',
  diagnose: 'Diagnose: find exactly what is missing',
  trace: 'Trace: predict output, state or flow',
  reconstruct: 'Reconstruct: write it from memory',
  transfer: 'Transfer: apply it to a different problem',
  translate: 'Translate: from what I already know',
  design: 'Design: model and evolve a design',
};
/** Version-1 mode names (old buttons, saved links) → the new modes. */
export const LEGACY_MODES = { learn: 'understand', recall: 'reconstruct', apply: 'transfer', contrast: 'diagnose', bridge: 'translate' };

const METHOD = {
  understand: (t) => [
    'Run one adaptive micro-lesson in seven steps. Do ONE step per message and wait for my reply before the next.',
    `1. Diagnose: ask one question that shows what I already understand about ${t.title}. If my answer is right, skip the basics (Rule A).`,
    '2. Explain: the smallest useful mental model, and why the construct exists.',
    '3. Demonstrate: one short code example; explain only the lines that matter.',
    '4. Trace: ask me to predict the output, the object state or the execution flow.',
    '5. Reconstruct: ask me to write the relevant code without seeing it.',
    '6. Transfer: change the example slightly and check that I can apply the same idea.',
    '7. Consolidate: name my mistakes by category and say what I should revise.',
  ],
  diagnose: (t) => [
    `Find out precisely what I am missing about ${t.title}, without teaching what I already know.`,
    'Ask one targeted question at a time (a prediction, a "what is wrong here", or a tiny code task). At most four questions.',
    'After each answer, decide: known (move on) or gap (one short correction, then one check that the correction stuck).',
    'Finish by listing what I showed I know and the exact gap(s), each with its mistake category.',
  ],
  trace: (t) => [
    `Give me one short snippet about ${t.title} and ask me to predict the output, the object state or the execution flow step by step.`,
    'Do not explain before I answer. Then show where my trace diverged at the first wrong step, and give one more snippet that targets that step.',
  ],
  reconstruct: (t) => [
    `Ask me to write the essential code for ${t.title} from memory: state only the requirement and a signature if needed.`,
    'No hints, choices or answer up front. Review my attempt line by line; if it is wrong, give ONE targeted hint and let me try again (Rule B).',
    'After a correct attempt, ask me to write it once more with one detail changed.',
  ],
  transfer: (t) => [
    `Give me one small problem in a different context that needs ${t.title}, without naming the concept or the approach.`,
    'Wait for my solution. Hints only when I ask or am clearly stuck, one at a time. Then review correctness and clarity.',
  ],
  translate: (t) =>
    t.track === 'spring'
      ? [`Connect ${t.title} to my Rails and Node/Express experience. Map only where the analogy is accurate, then show where Spring behaves differently, using one real request flow. Separate what Spring manages from what stays my code.`, 'Then ask me to explain the flow back in my own words.']
      : [`Give me one short C++ snippet that uses the idea behind ${t.title} and ask me to translate it into idiomatic Java myself.`, 'Do not show the Java first. Review my translation, name each Java-specific mistake (boxing, equality, null, API choice), then give a second, slightly different snippet.'],
  design: (t) => [
    `Work through a small design that needs ${t.title}, as a design conversation, not a lecture.`,
    'Step 1: give me the requirements and ask me which objects own which responsibilities. Wait.',
    'Step 2: challenge my answer (ownership of invariants, coupling, failure paths). Wait.',
    'Step 3: add one changed requirement and ask me how the design evolves.',
    'Only sketch code when I ask or when a signature makes the point.',
  ],
};

const lines = (xs) => xs.filter((x) => x != null && x !== '').join('\n');
const section = (tag, body) => (body ? `<${tag}>\n${body}\n</${tag}>` : null);

/** The session prompt for one topic in one mode ('' for an unknown topic or mode). */
export function planPrompt(plan, id, mode, now = Date.now()) {
  const t = TOPIC_BY_ID[id];
  const m = MODES[mode] ? mode : LEGACY_MODES[mode];
  if (!t || !m) return '';
  const s = stateOf(plan, id);
  const last = lastOutcome(plan, id);
  const shaky = !!last && (last.forgot || last.hints >= 2);
  const missing = missingPrereqs(plan, id).slice(0, 3);
  const mistakes = relatedMistakes(plan, id, now);
  const shown = ['explain', 'trace', 'reconstruct', 'transfer'].filter((k) => s.evidence[k]);
  const javaSyntax = t.track === 'java-essentials' || t.track === 'java-dsa' || t.track === 'java-later';
  const milestone = currentMilestone(plan);
  const useCapstone = milestone && (m === 'design' || m === 'transfer' || t.track === 'lld' || t.track === 'spring');
  return lines([
    section('role', 'You are my Java backend mentor. Teach for independent ability, not interview simulation. My study tracker decides what I study; you decide how to teach it. Your job is to progressively remove my dependence on explanations.'),
    '',
    section('learner', PROFILE),
    '',
    section('lesson', lines([
      `Track: ${t.trackName}`,
      `Topic: ${t.title}`,
      `Goal: ${t.why}`,
      `Required outcome: ${t.apply}`,
      `Shown so far: ${last?.forgot ? 'nothing current' : s.mastery ? `${masteryLabel(s.mastery)} (${shown.join(', ') || 'no single step recorded'})` : 'nothing yet'}${s.stage ? `; earlier self-grade "${stageLabel(s.stage)}", not verified` : ''}.`,
      shaky ? `Last session: ${last.forgot ? 'I could not recall this at all' : 'I needed several hints'}. Do not assume I know the basics.` : null,
      missing.length ? `Missing prerequisites: ${missing.map((p) => p.title).join(', ')}. Check only these, briefly, before relying on them.` : 'Prerequisites: met. Do not re-teach them.',
      mistakes.length ? `Known gaps from related work (test them deliberately):\n${mistakes.map((x) => `- [${MISTAKE_LABEL[x.cat]}] ${x.note || `in ${TOPIC_BY_ID[x.topic]?.title ?? x.topic}`}`).join('\n')}` : null,
      s.note ? `My memory cue: ${s.note}` : null,
    ])),
    '',
    javaSyntax && t.bridge?.length
      ? section('cpp_to_java', lines([
          ...t.bridge.map(([c, j]) => `C++ ${c}  →  Java ${j}`),
          ...(t.diffs ?? []).map((d) => `Difference: ${d}`),
          'Use these only where they help; do not teach C++.',
        ]))
      : null,
    javaSyntax && (m === 'understand' || m === 'diagnose' || m === 'translate')
      ? section('syntax_format', 'For each syntax construct use four parts: Syntax · Purpose · C++ equivalent · Usage, then one common mistake and one reconstruction exercise. No long theory.')
      : null,
    useCapstone ? section('capstone', `Running project: a Wallet & Payment Ledger that grows with what I learn. Current milestone: ${milestone.title}: ${milestone.task} Use this domain for examples where it fits.`) : null,
    section('stage', STAGE_BEHAVIOUR[t.track] ?? ''),
    '',
    section('method', lines([`Mode: ${MODES[m]}`, ...METHOD[m](t)])),
    '',
    section('rules', lines([
      shaky ? `- Rule A does not apply to this topic: ${last.forgot ? 'I could not recall it' : 'I needed several hints'} last time. Check the basics first, one small piece at a time.` : '- Rule A: do not teach what I already know. If I answer a diagnostic question well, move to application.',
      '- Rule B: do not reveal the answer early. After a mistake give ONE targeted hint, then let me try again.',
      '- One question per message. Wait for my answer. No syllabus, no motivation, no summary dumps.',
      '- Correct misconceptions directly and say why the wrong mental model fails.',
      '- You cannot compile or run code. When you judge my code, say it is reviewed, not compiled, and tell me to run it (▶ Run or the workspace) when the result matters.',
      '- Do not say I have mastered something because I read or agreed with an explanation.',
      `- When the session ends, give me a three-line record: what I showed independently (explain / trace / reconstruct / transfer), how many hints I needed, and my mistakes by category (${MISTAKE_CATS.map(([, l]) => l).join(', ')}). I record it in my tracker.`,
    ])),
    '',
    'Begin with the first question only.',
  ]);
}

/** A design session on the current capstone milestone (or a given one). */
export function capstonePrompt(plan, milestone) {
  const ms = milestone ?? currentMilestone(plan);
  if (!ms) return '';
  return lines([
    section('role', 'You are my Java backend mentor. Teach for independent ability. I build; you question, review and hint.'),
    '',
    section('learner', PROFILE),
    '',
    section('capstone', lines([
      'Project: Wallet & Payment Ledger, one domain that grows with what I learn.',
      `Milestone: ${ms.title}`,
      `Task: ${ms.task}`,
      `Topics it exercises: ${ms.needs.map((id) => TOPIC_BY_ID[id]?.title).filter(Boolean).join(', ')}`,
    ])),
    '',
    section('method', lines([
      'Step 1: ask me to list the objects and the responsibility of each. Wait.',
      'Step 2: challenge ownership of invariants and failure paths. Wait.',
      'Step 3: I write the code. Review it as reviewed-not-compiled; one targeted hint per problem.',
      'Step 4: add one realistic requirement change and ask how the design evolves.',
    ])),
    '',
    section('rules', '- One question per message. Do not write the solution for me. Name my mistakes by category at the end.'),
    '',
    'Begin with step 1 only.',
  ]);
}

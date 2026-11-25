// Study plan (the Plan tab): a Java / DSA / LLD / Spring Boot roadmap with prerequisites, tutor prompts that
// make you retrieve and apply instead of read, and a self-graded spaced-review schedule. Merged from the
// standalone "Claude Learning Companion" 1.0.0 (26-Nov-2026). Pure (test/unit/plan.test.mjs).
//
// Storage: ccpPlan { version: 1, dailyMinutes, activeTrack, topicState: { [topicId]: TopicState }, sessions: [{ topic, grade, at }] }
// A grade also becomes concept-map evidence (EVIDENCE_FOR_GRADE) for the concept ids the topic lists in
// `concepts`, so Plan practice and quizzes feed the same strength numbers.

export const PLAN_KEY = 'ccpPlan';
/** Where the bolted-on companion script (the unsigned "1.2.4 Learning Integrated" build) kept the same data. */
export const LEGACY_PLAN_KEY = 'ccpLearningCompanionV1';
export const MAX_SESSIONS = 500;
const DAY = 86400000;

/** Who the tutor prompts are written for (sent with every prompt). */
export const PROFILE = [
  'I know DSA mainly in C++ and understand core OOP concepts.',
  'I have production exposure to Rails, Node/Express and Go, so connect new backend ideas to MVC, middleware, handlers, services and real request flows where useful.',
  'I can understand backend architecture and trace production systems, but I need to rebuild independent implementation fluency after relying heavily on AI-assisted coding.',
  'I have little to no hands-on Spring Boot experience. Teach Spring from plain Java and explain what the framework does rather than treating annotations as magic.',
].join(' ');

// T(id, title, why, apply, prereqs, concepts): `concepts` are ids in prep/concepts.js that a grade counts for.
const T = (id, title, why, apply, prereqs = [], concepts = []) => ({ id, title, why, apply, prereqs, concepts });

export const TRACKS = [
  {
    id: 'java-lld', name: 'Java for LLD', short: 'Java LLD',
    intro: 'The smallest practical Java foundation needed to model objects and implement maintainable LLD solutions.',
    topics: [
      T('classes', 'Classes, objects & fields', 'Model a domain concept as state plus behaviour.', 'Identify object identity, state and behaviour in a small payment or booking model.', [], ['classes']),
      T('constructors', 'Constructors, this & initialization', 'Create valid objects and establish invariants at construction time.', 'Write constructors that prevent invalid objects; distinguish this(...) from super(...).', ['classes'], ['constructors']),
      T('access', 'Encapsulation & access modifiers', 'Protect state and expose intentional operations.', 'Choose private, package-private, protected and public without defaulting to getters/setters.', ['classes'], ['encapsulation']),
      T('interfaces', 'Interfaces & abstract classes', 'Define contracts and shared implementation without coupling callers to concrete types.', 'Model PaymentMethod or PricingPolicy; know when an interface is enough.', ['classes', 'constructors'], ['interfaces', 'abstract']),
      T('composition', 'Composition & constructor injection', 'Build behaviour by wiring collaborators rather than growing inheritance trees.', 'Give a service a dependency through its constructor and explain why.', ['interfaces', 'constructors'], ['composition', 'di']),
      T('polymorphism', 'Polymorphism & overriding', 'Call behaviour through a stable type while implementations vary.', 'Add a new payment or pricing strategy without changing the caller.', ['interfaces'], ['polymorphism']),
      T('static-final', 'static, final & constants', 'Understand class-level state, non-reassignable references and constants.', 'Spot shared mutable static state and explain why final does not make an object immutable.', ['classes'], ['static']),
      T('enum-record', 'Enums & records', 'Represent a closed set of values and simple data carriers clearly.', 'Replace string status flags with enums; use records for value-shaped data.', ['classes'], ['enums-records']),
      T('equality', 'equals, hashCode & object identity', 'Make object equality correct, especially when objects are map keys or set members.', 'Implement value equality and explain the equals/hashCode contract.', ['classes', 'access'], ['equals-hashcode']),
      T('immutability', 'Immutability & defensive copying', 'Prevent accidental state changes and make objects easier to reason about.', 'Protect a collection field from external mutation; distinguish final reference from immutable object.', ['constructors', 'access'], ['immutability']),
      T('collections', 'Choosing List, Set, Map, Queue & Deque', 'Choose a collection based on access pattern, uniqueness, ordering and operations.', 'Select and iterate the right collection for a domain requirement.', ['classes'], ['list', 'set', 'map', 'queue']),
      T('maps-sets', 'HashMap, HashSet & frequency/index patterns', 'Use hashing for lookup, membership, deduplication and aggregation.', 'Build an index by ID; count frequencies; understand key equality.', ['collections', 'equality'], ['map', 'set']),
      T('queues-heaps', 'Queue, Deque & PriorityQueue', 'Model FIFO, double-ended operations and priority-based retrieval.', 'Use ArrayDeque for stack/queue operations and PriorityQueue for top-k/scheduling.', ['collections', 'generics'], ['queue']),
      T('generics', 'Generics & type safety', 'Write reusable types without losing compile-time guarantees.', 'Read and write generic class and method signatures; understand bounded types.', ['classes', 'collections'], ['generics']),
      T('sorting', 'Comparable, Comparator & sorting', 'Define natural and use-case-specific orderings safely.', 'Sort domain objects by one or more fields; avoid comparator overflow.', ['generics', 'collections'], ['compare']),
      T('errors-null', 'Exceptions, null & Optional', 'Represent failures and absence deliberately without hiding bugs.', 'Choose validation errors vs domain errors; avoid Optional.get and swallowed exceptions.', ['classes'], ['exceptions', 'npe']),
      T('money-time', 'BigDecimal & java.time for domain values', 'Avoid floating-point money errors and fragile date/time handling.', 'Represent money and time safely in a wallet or booking domain.', ['classes', 'enum-record']),
      T('lambdas-streams', 'Lambdas & essential Stream operations', 'Use functional syntax where it improves clarity, not as a default.', 'Read map/filter/sorted/collect and rewrite a stream as a loop when clearer.', ['collections', 'generics'], ['lambdas', 'streams']),
      T('concurrency-java', 'Java concurrency foundations', 'Understand shared state, race conditions, synchronization and concurrent collections.', 'Identify a check-then-act race and explain a basic locking strategy.', ['collections', 'immutability'], ['sync', 'concurrent-collections']),
    ],
  },
  {
    id: 'java-dsa', name: 'Java for DSA', short: 'Java DSA',
    intro: 'Translate your C++ DSA ability into idiomatic, reliable Java interview code.',
    topics: [
      T('arrays-strings', 'Arrays, loops & StringBuilder', 'Write Java array and string code fluently without fighting syntax.', 'Translate vector/string loops from C++ and build strings efficiently.', [], ['arrays', 'strings']),
      T('arraylist', 'ArrayList & iteration', 'Use dynamic arrays, indexes and iterators correctly.', 'Translate common vector operations and choose indexed vs enhanced loops.', ['arrays-strings'], ['list', 'iteration']),
      T('hashmap-dsa', 'HashMap & HashSet patterns', 'Implement frequency counting, indexing, membership and deduplication.', 'Translate unordered_map/unordered_set patterns from C++.', ['arraylist'], ['map', 'set']),
      T('sorting-dsa', 'Sorting & custom comparators', 'Sort primitives and objects using safe, concise comparator syntax.', 'Use Arrays.sort, List.sort and Comparator.comparing.', ['arraylist'], ['compare']),
      T('binary-search', 'Binary search templates', 'Maintain correct search invariants and boundary conditions.', 'Implement lower bound, upper bound and answer-space search.', ['arrays-strings']),
      T('two-pointers', 'Two pointers', 'Reduce nested scans by using sorted order or opposing/moving pointers.', 'Recognise and implement common pair/subarray pointer patterns.', ['arrays-strings', 'sorting-dsa']),
      T('sliding-window', 'Sliding window', 'Maintain a window incrementally instead of recomputing every range.', 'Implement fixed and variable windows with a frequency map.', ['hashmap-dsa', 'two-pointers']),
      T('stack-deque', 'Stack & monotonic deque', 'Use Deque for LIFO and monotonic structures.', 'Translate stack patterns; implement next greater element and window maximum.', ['arraylist'], ['queue']),
      T('queue-bfs', 'Queue & BFS', 'Process nodes or states level by level.', 'Implement BFS with ArrayDeque and a visited set.', ['hashmap-dsa', 'stack-deque'], ['queue']),
      T('heap-dsa', 'PriorityQueue, min-heap & max-heap', 'Maintain the smallest/largest item efficiently.', 'Translate C++ priority_queue and implement top-k patterns.', ['sorting-dsa'], ['queue']),
      T('recursion-backtracking', 'Recursion & backtracking', 'Model decisions as a tree and undo state safely.', 'Write base cases, choose-explore-unchoose and avoid shared-state bugs.', ['arrays-strings']),
      T('linked-list', 'Linked lists & pointer references', 'Manipulate node references and reason about aliasing.', 'Reverse a list, find a midpoint and detect a cycle.', ['classes']),
      T('trees', 'Binary trees & traversal', 'Represent recursive structures and traverse them correctly.', 'Implement DFS traversals, level order and common tree recursion.', ['recursion-backtracking', 'queue-bfs']),
      T('graphs', 'Graph representation, BFS & DFS', 'Represent adjacency lists and explore graph states.', 'Build List<List<Integer>>, handle visited state and disconnected graphs.', ['hashmap-dsa', 'queue-bfs', 'recursion-backtracking']),
      T('dp', 'Dynamic programming foundations', 'Turn repeated subproblems into memoized or tabulated solutions.', 'Identify state, transition, base cases and iteration order.', ['recursion-backtracking']),
    ],
  },
  {
    id: 'lld', name: 'LLD Foundations', short: 'LLD',
    intro: 'Learn to turn requirements into coherent objects, contracts and behaviours without forcing patterns.',
    topics: [
      T('requirements', 'Requirements, use cases & scope', 'Separate core behaviour, constraints and out-of-scope requirements.', 'Turn a short problem statement into explicit use cases and assumptions.', [], ['requirements']),
      T('domain-model', 'Domain model & responsibilities', 'Identify entities, value objects, services and ownership from behaviour.', 'Move beyond nouns: assign each operation to the object that owns the invariant.', ['requirements'], ['entities']),
      T('relationships-lld', 'Object relationships & lifecycle', 'Choose association, composition and aggregation based on ownership and lifecycle.', 'Explain who creates, owns, references and deletes a related object.', ['domain-model'], ['relationships']),
      T('api-contracts', 'Method contracts & API design', 'Design clear method names, parameters, return types and failure behaviour.', 'Define a small class API before writing implementation.', ['domain-model'], ['api-design']),
      T('invariants', 'State transitions & invariants', 'Keep domain objects valid across every operation.', 'Model order/payment/booking states and reject invalid transitions.', ['domain-model', 'api-contracts'], ['state-machine']),
      T('srp-ocp', 'SRP & OCP in real designs', 'Keep responsibilities cohesive and make likely variation explicit.', 'Refactor a class with multiple reasons to change; extend without speculative abstractions.', ['domain-model', 'api-contracts'], ['srp', 'ocp']),
      T('dip-lsp-isp', 'DIP, LSP & ISP practically', 'Use abstractions only when they improve substitution and dependency direction.', 'Spot a misleading interface or subtype contract violation.', ['interfaces', 'composition', 'srp-ocp'], ['dip', 'lsp', 'isp']),
      T('strategy-state', 'Strategy & State patterns', 'Separate interchangeable algorithms from state-dependent behaviour.', 'Choose between Strategy and State using a pricing or order example.', ['invariants', 'srp-ocp'], ['pat-strategy', 'pat-state']),
      T('observer-factory', 'Observer & Factory patterns', 'Decouple event subscribers and object creation where useful.', 'Explain the trade-offs and avoid introducing a pattern without a change pressure.', ['interfaces', 'dip-lsp-isp'], ['pat-observer', 'pat-factory']),
      T('error-design', 'Validation, errors & edge cases', 'Make invalid operations and failure paths explicit and testable.', 'List edge cases before coding and choose where validation belongs.', ['api-contracts', 'invariants'], ['edge-cases']),
      T('concurrency-lld', 'Concurrency & consistency in LLD', 'Protect invariants when requests arrive simultaneously.', 'Reason about double booking, duplicate payment and atomic state changes.', ['invariants', 'concurrency-java'], ['concurrency-design']),
      T('testing-lld', 'Testing object behaviour & boundaries', 'Test behaviour, invariants and collaboration without over-mocking.', 'Write a small set of example-based tests and identify useful seams.', ['api-contracts', 'error-design']),
    ],
  },
  {
    id: 'spring', name: 'Spring Boot', short: 'Spring',
    intro: 'Move from plain Java objects to a real Spring application, learning what the framework does at each step.',
    topics: [
      T('spring-bridge', 'Plain Java → Spring Boot', 'Understand which problems Spring solves and what stays ordinary Java.', 'Map your existing service/controller experience to a Spring application.'),
      T('ioc-container', 'IoC container & ApplicationContext', 'Understand how Spring creates, configures and wires application objects.', 'Trace startup from configuration and component scanning to usable beans.', ['spring-bridge', 'composition']),
      T('spring-beans', 'Beans, scopes & lifecycle', 'Understand bean registration, lifecycle callbacks and singleton scope.', 'Explain what a Spring bean is and why singleton does not mean thread-safe.', ['ioc-container']),
      T('spring-di', 'Constructor injection & bean wiring', 'Use constructor injection and understand dependency resolution.', 'Trace a controller → service → repository dependency graph.', ['ioc-container', 'interfaces'], ['di']),
      T('spring-config', 'Configuration, properties & profiles', 'Keep environment-specific configuration outside business logic.', 'Use typed configuration and profiles without hardcoding secrets.', ['spring-beans']),
      T('spring-mvc', 'Spring MVC request lifecycle', 'Follow an HTTP request through DispatcherServlet, controller and response conversion.', 'Connect route/controller concepts from Express or Rails to Spring MVC.', ['spring-di']),
      T('spring-dto', 'DTOs, validation & mapping', 'Separate transport models from domain/persistence models.', 'Validate incoming requests and avoid exposing JPA entities as API contracts.', ['spring-mvc', 'errors-null']),
      T('spring-errors', 'Exception handling & response semantics', 'Convert known application failures into predictable HTTP responses.', 'Use controller advice and structured error responses without swallowing exceptions.', ['spring-mvc', 'spring-dto']),
      T('spring-jpa', 'JPA entities, repositories & persistence context', 'Understand object-relational mapping and the persistence context.', 'Trace save/find operations and distinguish entity state from database rows.', ['spring-di', 'spring-dto']),
      T('spring-relations', 'Entity relationships & fetch behaviour', 'Model relationships without accidental query explosions or lifecycle confusion.', 'Choose owning sides, cascade and fetch behaviour deliberately.', ['spring-jpa', 'relationships-lld']),
      T('spring-tx', 'Transactions & propagation', 'Understand transaction boundaries, rollback rules and proxy-based behaviour.', 'Explain what happens when a service method calls another transactional method.', ['spring-jpa', 'invariants']),
      T('spring-concurrency', 'Database constraints, locking & idempotency', 'Protect correctness under concurrent requests and retries.', 'Design a safe wallet transfer or booking flow using DB constraints and transactions.', ['spring-tx', 'concurrency-lld'], ['concurrency-design']),
      T('spring-testing', 'JUnit 5, Mockito & Spring tests', 'Choose unit, slice and integration tests based on what needs proving.', 'Test service logic, controller behaviour and persistence separately.', ['spring-mvc', 'spring-jpa']),
      T('spring-capstone', 'Build a small layered Spring service', 'Combine controller, service, repository, transaction and test boundaries.', 'Implement one end-to-end wallet or payment use case with explicit invariants.', ['spring-errors', 'spring-tx', 'spring-testing']),
    ],
  },
];

export const ALL_TOPICS = TRACKS.flatMap((tr) => tr.topics.map((t, order) => ({ ...t, track: tr.id, trackName: tr.name, order })));
export const TOPIC_BY_ID = Object.fromEntries(ALL_TOPICS.map((t) => [t.id, t]));

export const STAGES = ['Not started', 'Introduced', 'Developing', 'Usable', 'Durable'];
export const stageLabel = (s) => STAGES[Math.max(0, Math.min(4, s || 0))];
export const GRADES = [
  ['forgot', 'Forgot'],
  ['hard', 'Hard'],
  ['good', 'Got it'],
  ['easy', 'Easy'],
];
/** Concept-map evidence a grade records (hard = recalled with help: neither proof nor a miss). */
export const EVIDENCE_FOR_GRADE = { forgot: 'review-forgot', hard: null, good: 'review-right', easy: 'review-right' };

export const emptyPlan = (now = Date.now()) => ({ version: 1, createdAt: now, dailyMinutes: 45, activeTrack: 'java-lld', topicState: {}, sessions: [] });
const EMPTY_STATE = { stage: 0, interval: 0, dueAt: 0, lastAt: 0, attempts: 0, good: 0, hard: 0, forgot: 0, note: '' };

/** A stored plan of any age or shape → a usable one (unknown fields are kept). */
export function normalizePlan(p, now = Date.now()) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return emptyPlan(now);
  const base = emptyPlan(now);
  return {
    ...base,
    ...p,
    topicState: p.topicState && typeof p.topicState === 'object' && !Array.isArray(p.topicState) ? p.topicState : {},
    sessions: Array.isArray(p.sessions) ? p.sessions : [],
    activeTrack: TRACKS.some((t) => t.id === p.activeTrack) ? p.activeTrack : base.activeTrack,
  };
}

export const stateOf = (plan, id) => ({ ...EMPTY_STATE, ...(plan.topicState?.[id] ?? {}) });

const INTERVALS = [1, 2, 4, 8, 16, 32, 60];

/** Record an honest self-grade: the new plan (input untouched) with the topic's next review scheduled. */
export function gradeTopic(plan, id, grade, now = Date.now()) {
  if (!TOPIC_BY_ID[id] || !GRADES.some(([g]) => g === grade)) return plan;
  const s = stateOf(plan, id);
  s.attempts += 1;
  s.lastAt = now;
  if (grade === 'forgot') {
    s.forgot += 1;
    s.stage = Math.max(0, s.stage - 1);
    s.interval = 1;
  } else if (grade === 'hard') {
    s.hard += 1;
    s.stage = Math.max(1, s.stage);
    s.interval = Math.max(1, Math.round((s.interval || 1) * 1.3));
  } else if (grade === 'good') {
    s.good += 1;
    s.stage = Math.min(4, Math.max(1, s.stage + 1));
    s.interval = INTERVALS.find((x) => x > s.interval) ?? Math.min(90, Math.round(s.interval * 1.5));
  } else {
    s.good += 1;
    s.stage = Math.min(4, Math.max(2, s.stage + 2));
    s.interval = Math.min(90, Math.max(3, Math.round((s.interval || 3) * 1.8)));
  }
  s.dueAt = now + s.interval * DAY;
  return {
    ...plan,
    topicState: { ...plan.topicState, [id]: s },
    sessions: [{ topic: id, grade, at: now }, ...plan.sessions].slice(0, MAX_SESSIONS),
  };
}

export const setNote = (plan, id, note) => ({ ...plan, topicState: { ...plan.topicState, [id]: { ...stateOf(plan, id), note: String(note ?? '').trim().slice(0, 500) } } });

export const dueTopics = (plan, now = Date.now()) =>
  ALL_TOPICS.filter((t) => {
    const d = stateOf(plan, t.id).dueAt;
    return d && d <= now;
  }).sort((a, b) => stateOf(plan, a.id).dueAt - stateOf(plan, b.id).dueAt);
export const startedTopics = (plan) => ALL_TOPICS.filter((t) => stateOf(plan, t.id).stage > 0);
export const durableTopics = (plan) => ALL_TOPICS.filter((t) => stateOf(plan, t.id).stage >= 4);
const trackTopics = (trackId) => (TRACKS.find((t) => t.id === trackId) ?? TRACKS[0]).topics.map((t) => TOPIC_BY_ID[t.id]);

/** First topic in the track that is not yet usable, then not yet durable, else the first. */
export function nextTopic(plan, trackId = plan.activeTrack) {
  const list = trackTopics(trackId);
  return list.find((t) => stateOf(plan, t.id).stage < 3) ?? list.find((t) => stateOf(plan, t.id).stage < 4) ?? list[0];
}

/** Percent of a track's topics at Usable or above. */
export function trackPct(plan, trackId) {
  const list = trackTopics(trackId);
  return list.length ? Math.round((list.filter((t) => stateOf(plan, t.id).stage >= 3).length / list.length) * 100) : 0;
}

export const MODES = { learn: 'Focused micro-lesson', recall: 'Active recall review', apply: 'Independent application', contrast: 'Useful comparison', bridge: 'Connect to prior experience' };

/** The tutor prompt for one topic in one mode: it asks Claude for the first step only and to wait for you. */
export function planPrompt(plan, id, mode) {
  const t = TOPIC_BY_ID[id];
  if (!t || !MODES[mode]) return '';
  const s = stateOf(plan, id);
  const weak = t.prereqs.map((p) => TOPIC_BY_ID[p]).filter((p) => p && stateOf(plan, p.id).stage < 2);
  const task = {
    learn: `Start with ONE diagnostic question about ${t.title}; wait for my answer before teaching. Adapt to my answer. Then teach only the essential mental model, show one small practical example, explain only the lines that matter, and use a stepwise worked example: reveal one meaningful step, ask me to predict or explain the next step, then wait. Fade support and finish with one tiny independent task. Do not dump a complete solution.`,
    recall: `Ask ONE open-ended retrieval question that makes me reconstruct ${t.title} from memory. Do not give hints, choices or the answer initially. Wait. After I answer, grade the accuracy, point out the exact gap, give the shortest correction and ask me to retrieve the corrected idea once more.`,
    apply: `Give me ONE small practical task using ${t.title}, ideally 10–15 minutes. State only requirements, constraints, expected behaviour and a minimal method/class signature if useful. Do not provide the solution or autocomplete. Wait for my attempt; then give progressive hints only when needed and review the final approach for correctness and clarity.`,
    contrast: `Compare ${t.title} with the closest commonly confused concept(s). Use one compact comparison table, one tiny code example where helpful, and one "which would you choose and why?" question. Do not lecture on unrelated concepts.`,
    bridge:
      t.track === 'spring'
        ? `Connect ${t.title} to my Rails and Node/Express experience. Map concepts only where the analogy is accurate, then clearly explain where Spring behaves differently. Use one real request flow and identify what Spring itself manages versus what remains my code.`
        : `Connect ${t.title} to the equivalent C++ idea I already know. Show side-by-side syntax only where it helps, call out Java-specific behaviour and pitfalls, then ask me to translate one small C++ pattern into Java without showing the answer.`,
  }[mode];
  return [
    'You are my precise, adaptive backend engineering tutor. This is a learning session, not an interview simulation.',
    '',
    'LEARNER CONTEXT',
    PROFILE,
    '',
    'TOPIC',
    `Track: ${t.trackName}`,
    `Topic: ${t.title}`,
    `Why it matters: ${t.why}`,
    `Practical use: ${t.apply}`,
    `Current self-recorded level: ${stageLabel(s.stage)}`,
    s.note ? `Previous memory cue / correction: ${s.note}\nUse it to test whether the gap is fixed.` : null,
    weak.length
      ? `Prerequisites still developing: ${weak.map((x) => x.title).join(', ')}. Briefly check only the prerequisite needed; do not restart the whole topic.`
      : 'Prerequisites: none currently flagged as weak.',
    '',
    `SESSION MODE: ${MODES[mode]}`,
    task,
    '',
    'TEACHING RULES',
    '- Optimise for durable understanding and independent use, not coverage or long explanations. If my diagnostic answer is already strong, skip basic explanation and move to application or transfer; if weak, teach only the missing prerequisite.',
    '- One concept at a time. Use concise language and practical examples. No generic introductions, motivation, or syllabus dumps.',
    '- Explain the mental model first, then precise behaviour, then the smallest useful code example.',
    '- For Java, target Java 17+ unless a feature requires a later version. Include imports only when they matter.',
    '- For DSA, use Java syntax and briefly map to C++ when useful. For Spring, connect to Rails/Express only when the mapping is genuinely accurate.',
    '- Use worked examples with completion/retrieval prompts; gradually remove scaffolding. Do not reveal an answer before I attempt it.',
    '- Ask one question at a time. Wait for my response; do not ask a list of questions.',
    '- Correct misconceptions directly and explain why the incorrect mental model fails.',
    '- End only when appropriate with a tiny recall prompt or application task, not a summary dump.',
    '- Do not claim I have mastered a topic because I read or agreed with an explanation.',
    '',
    'Begin now. Do only the first step required by this session mode and wait for me.',
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/** A Markdown snapshot of the plan, worded for a Claude Project's learning-state file. */
export function planMarkdown(plan, now = Date.now()) {
  const lines = ['# Study plan: progress snapshot', '', `Exported: ${new Date(now).toISOString().slice(0, 10)}`, `Daily target: ${plan.dailyMinutes} minutes`, '', '## Learning record'];
  for (const tr of TRACKS) {
    lines.push('', `### ${tr.name}`);
    for (const t of tr.topics) {
      const s = stateOf(plan, t.id);
      // attempts too: a topic graded Forgot drops to stage 0 but is still part of the record (and due)
      if (s.attempts || s.stage || s.note) lines.push(`- **${t.title}**: ${stageLabel(s.stage)}; ${s.attempts} practice sessions; ${s.good} successful recalls; ${s.forgot} forgotten reviews.${s.note ? ` Memory cue: ${s.note}` : ''}`);
    }
  }
  const due = dueTopics(plan, now);
  lines.push('', '## Due for revision', ...(due.length ? due.map((t) => `- ${t.title}`) : ['- None currently due.']));
  lines.push('', '## Instructions', 'Use this as supporting evidence, not proof of mastery. Verify independently through recall and implementation. Update 02_LEARNING_STATE.md only where the evidence supports it.');
  return lines.join('\n');
}

export const projectUpdate = (plan, now = Date.now()) =>
  `Update my 02_LEARNING_STATE.md using this progress snapshot. Preserve all previous evidence. Do not mark a topic mastered solely because it appears as Usable or Durable here; treat the statuses as my self-recorded practice evidence and ask for verification when necessary.\n\n${planMarkdown(plan, now)}`;

/** Backup merge: per topic the more recently practised state wins; sessions are unioned, newest first. */
export function mergePlan(current, incoming) {
  const cur = normalizePlan(current);
  const inc = normalizePlan(incoming);
  const topicState = { ...cur.topicState };
  for (const [id, s] of Object.entries(inc.topicState)) if (!topicState[id] || (s?.lastAt ?? 0) >= (topicState[id]?.lastAt ?? 0)) topicState[id] = s;
  const seen = new Set();
  const sessions = [...inc.sessions, ...cur.sessions]
    .filter((x) => {
      const k = `${x?.topic}|${x?.grade}|${x?.at}`;
      return seen.has(k) ? false : seen.add(k);
    })
    .sort((a, b) => (b?.at ?? 0) - (a?.at ?? 0))
    .slice(0, MAX_SESSIONS);
  return { ...cur, ...inc, topicState, sessions };
}

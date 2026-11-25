// Java, LLD and system design (HLD) concept map: catalogue, evidence -> strength/status, grading parser. Pure (test/unit/concepts.test.mjs).
//
// Evidence kinds and weights (positive = understanding shown, negative = struggle):
//   quiz-right +2 · quiz-partial -0.5 · quiz-wrong -3 · review-right +1.5 · review-forgot -1.5 · mistake -2
//   runtime -1.5 · compile -1 · doubt -0.5 · seen +0.3
// Older evidence counts less (half-life 30 days).

const C = (id, label, group, re, errors = null) => ({ id, label, group, re, errors });
const HLD_BLOCKS = 'System design: building blocks';
const HLD_DISTRIBUTED = 'System design: distributed systems';

export const CONCEPTS = [
  C('types', 'Primitive types & casting', 'Basics', /\b(primitive|int\b|long\b|double\b|char\b|boolean\b|type cast|casting|widening|narrowing|autoboxing|unboxing|wrapper class)/i, /possible lossy conversion|incompatible types: (int|long|double|float|char)|NumberFormatException/),
  C('operators', 'Operators & expressions', 'Basics', /\b(operator|precedence|ternary|bitwise|modulo|increment|short-circuit|integer division)/i, /ArithmeticException|bad operand types/),
  C('control', 'Control flow & loops', 'Basics', /\b(if-else|switch|for loop|while loop|do-while|break|continue|loop)\b/i, /unreachable statement|missing return statement/),
  C('strings', 'Strings, StringBuilder, immutability', 'Basics', /\b(string|stringbuilder|string pool|substring|immutable string|string\.format|charat)/i, /StringIndexOutOfBoundsException/),
  C('arrays', 'Arrays', 'Basics', /\barrays?\b|\[\]|array index/i, /ArrayIndexOutOfBoundsException|NegativeArraySizeException/),
  C('methods', 'Methods, overloading, pass-by-value', 'Basics', /\b(method signature|overloading|overload|pass[- ]by[- ]value|varargs|return type|parameters?)\b/i, /method .* cannot be applied to given types|no suitable method/),
  C('scope', 'Variables, scope & initialization', 'Basics', /\b(scope|local variable|shadowing|initiali[sz]ation|default value)\b/i, /cannot find symbol|might not have been initialized|already defined/),

  C('classes', 'Classes & objects', 'OOP', /\b(class|object|instance|new keyword|this keyword|instance variable)\b/i, /cannot be instantiated|non-static .* cannot be referenced/),
  C('constructors', 'Constructors & initialization order', 'OOP', /\bconstructors?|super\(|this\(|initiali[sz]er block/i, /constructor .* cannot be applied|call to super must be first/),
  C('encapsulation', 'Encapsulation & access modifiers', 'OOP', /\b(encapsulation|access modifier|private|protected|package-private|getter|setter)\b/i, /has private access|is not public in/),
  C('inheritance', 'Inheritance & super', 'OOP', /\b(inheritance|inherit|extends|superclass|subclass|super\.)\b/i, /cannot inherit from final|cyclic inheritance/),
  C('polymorphism', 'Polymorphism & overriding', 'OOP', /\b(polymorphism|overrid(e|ing)|@override|dynamic dispatch|upcast|downcast|late binding)\b/i, /ClassCastException|method does not override/),
  C('abstract', 'Abstract classes', 'OOP', /\babstract (class|method)/i, /is abstract; cannot be instantiated|does not override abstract method/),
  C('interfaces', 'Interfaces & default methods', 'OOP', /\b(interfaces?|implements|default methods?|functional interface|marker interface)\b/i, /does not override abstract method|is not abstract and does not override/),
  C('static', 'static & final', 'OOP', /\b(static|final keyword|final variable|final class|constant)\b/i, /non-static (method|variable) .* cannot be referenced from a static context|cannot assign a value to final variable/),
  C('nested', 'Inner, nested & anonymous classes', 'OOP', /\b(inner class|nested class|anonymous class|static nested)\b/i, null),
  C('enums-records', 'Enums & records', 'OOP', /\b(enum|record)\b/i, /enum switch case label must be the unqualified name/),
  C('equals-hashcode', 'equals, hashCode & toString', 'OOP', /\b(equals\(|hashcode|tostring|== vs equals|object equality)/i, null),
  C('immutability', 'Immutability', 'OOP', /\b(immutable|immutability|defensive copy|unmodifiable)\b/i, /UnsupportedOperationException/),

  C('exceptions', 'Exceptions: checked vs unchecked', 'Exceptions', /\b(exceptions?|checked|unchecked|throws|throw new|runtimeexception)\b/i, /unreported exception|exception .* is never thrown/),
  C('try', 'try/catch/finally & try-with-resources', 'Exceptions', /\b(try-with-resources|try\/catch|finally|catch block|autocloseable)\b/i, null),
  C('npe', 'null handling & Optional', 'Exceptions', /\b(null|nullpointerexception|optional)\b/i, /NullPointerException|NoSuchElementException: No value present/),

  C('list', 'List, ArrayList, LinkedList', 'Collections', /\b(list|arraylist|linkedlist)\b/i, /IndexOutOfBoundsException/),
  C('set', 'Set, HashSet, TreeSet', 'Collections', /\b(set|hashset|treeset|linkedhashset)\b/i, null),
  C('map', 'Map, HashMap internals, TreeMap', 'Collections', /\b(map|hashmap|treemap|linkedhashmap|bucket|load factor|rehash)/i, null),
  C('queue', 'Queue, Deque, PriorityQueue', 'Collections', /\b(queue|deque|arraydeque|priorityqueue|stack class)\b/i, /NoSuchElementException/),
  C('iteration', 'Iterators & fail-fast iteration', 'Collections', /\b(iterator|iterable|fail-fast|for-each|concurrentmodification)/i, /ConcurrentModificationException/),
  C('compare', 'Comparable & Comparator', 'Collections', /\b(comparable|comparator|compareto|sorting objects|sort by)\b/i, /cannot be cast to class java\.lang\.Comparable/),

  C('generics', 'Generics, wildcards & erasure', 'Generics', /\b(generics?|type parameter|wildcard|\? extends|\? super|type erasure|bounded type)\b|<T>/i, /incompatible types: .*<|unchecked (call|conversion|cast)|generic array creation/),

  C('lambdas', 'Lambdas & functional interfaces', 'Functional', /\b(lambda|functional interface|method reference|::|predicate|function<|supplier|consumer)\b/i, /local variables referenced from a lambda expression must be final|incompatible parameter types in lambda/),
  C('streams', 'Streams API', 'Functional', /\b(stream|map\(|filter\(|collect\(|reduce|collectors|flatmap)\b/i, /stream has already been operated upon/),

  C('threads', 'Threads & Runnable', 'Concurrency', /\b(threads?|runnable|thread\.start|join\(\)|thread lifecycle)\b/i, /IllegalThreadStateException/),
  C('sync', 'synchronized, locks & volatile', 'Concurrency', /\b(synchronized|lock|reentrantlock|volatile|race condition|deadlock|monitor|happens-before)\b/i, /IllegalMonitorStateException/),
  C('executors', 'Executors & CompletableFuture', 'Concurrency', /\b(executor|thread pool|completablefuture|future|callable)\b/i, /ExecutionException|RejectedExecutionException/),
  C('concurrent-collections', 'Concurrent collections & atomics', 'Concurrency', /\b(concurrenthashmap|copyonwrite|atomicinteger|atomic|blockingqueue)\b/i, null),

  C('memory', 'JVM memory: heap, stack, GC', 'JVM', /\b(heap|stack memory|garbage collect|gc\b|memory leak|jvm memory|metaspace)/i, /OutOfMemoryError|StackOverflowError/),
  C('string-pool', 'String pool & interning', 'JVM', /\b(string pool|intern\(|string literal)\b/i, null),
  C('modern', 'Modern Java: var, switch expressions, sealed, pattern matching', 'JVM', /\b(var keyword|switch expression|sealed|pattern matching|text block|instanceof pattern)\b/i, /sealed|permits/),

  // ---- LLD sheet ----
  C('srp', 'Single responsibility (SRP)', 'Principles', /\b(single responsibility|srp|one reason to change|god class|does too much)\b/i, null),
  C('ocp', 'Open/closed (OCP)', 'Principles', /\b(open[/-]closed|ocp|open for extension|closed for modification)\b/i, null),
  C('lsp', 'Liskov substitution (LSP)', 'Principles', /\b(liskov|lsp|substitutab\w*|subtype contract)/i, null),
  C('isp', 'Interface segregation (ISP)', 'Principles', /\b(interface segregation|isp|fat interface|role interface)\b/i, null),
  C('dip', 'Dependency inversion (DIP)', 'Principles', /\b(dependency inversion|dip|depend on abstractions?|program to an interface)\b/i, null),
  C('composition', 'Composition over inheritance', 'Principles', /\b(composition over inheritance|favou?r composition)\b/i, null),
  C('di', 'Dependency injection', 'Principles', /\b(dependency injection|constructor injection|inject(ed|ion)?|loose(ly)? coupl)/i, null),
  C('relationships', 'UML relationships (association, aggregation, composition)', 'Principles', /\b(association|aggregation|composition relationship|one-to-many|many-to-many|class diagram|uml|has-a|is-a)\b/i, null),
  C('state-machine', 'State machines & lifecycle', 'Principles', /\b(state machine|state transition|lifecycle|status enum)\b/i, /IllegalStateException/),
  C('pat-strategy', 'Strategy', 'Patterns', /\bstrateg(y|ies)\b/i, null),
  C('pat-factory', 'Factory', 'Patterns', /\b(factory|factories)\b/i, null),
  C('pat-builder', 'Builder', 'Patterns', /\bbuilder\b/i, null),
  C('pat-singleton', 'Singleton', 'Patterns', /\bsingleton\b/i, null),
  C('pat-observer', 'Observer / pub-sub', 'Patterns', /\b(observer( pattern)?|observers|pub-?sub|subscribers?|notify (all )?(observers|subscribers))\b/i, null),
  C('pat-state', 'State pattern', 'Patterns', /\bstate pattern\b/i, null),
  C('pat-decorator', 'Decorator', 'Patterns', /\bdecorator\b/i, null),
  C('pat-adapter', 'Adapter', 'Patterns', /\badapter\b/i, null),
  C('pat-command', 'Command', 'Patterns', /\b(command pattern|undo\/redo|undo and redo)\b/i, null),
  C('pat-chain', 'Chain of responsibility', 'Patterns', /\b(chain of responsibility|handler chain|next handler)\b/i, null),
  C('pat-composite', 'Composite', 'Patterns', /\bcomposite\b/i, null),
  C('pat-template', 'Template method', 'Patterns', /\btemplate method\b/i, null),
  C('requirements', 'Clarifying requirements & scope', 'Interview skills', /\b(clarifying questions?|functional requirements?|non-functional requirements?|requirements gathering|scope (of|the) (problem|system|design)|state (your|the) assumptions)\b/i, null),
  C('entities', 'Entities & responsibilities', 'Interview skills', /\b(core entit(y|ies)|identify(ing)? (the )?(entities|classes|objects)|domain model|nouns in the requirements)\b/i, null),
  C('api-design', 'Method & API design', 'Interview skills', /\b(method signatures?|api design|public api|interface design)\b/i, null),
  C('concurrency-design', 'Concurrency in LLD (double booking, locking)', 'Interview skills', /\b(double[- ]booking|race condition|concurrent (booking|access)|seat lock|optimistic lock|pessimistic lock|thread[- ]safe design)\b/i, null),
  C('extensibility', 'Designing for change', 'Interview skills', /\b(extensib\w*|extend later|add a new (type|kind)|future requirements?|pluggable)/i, null),
  C('edge-cases', 'Edge cases & error handling', 'Interview skills', /\b(edge cases?|corner cases?|invalid input|error handling|failure modes?)\b/i, null),

  // ---- System design (HLD) sheet. Seeded from the core concepts of system design interviews (networking, API design,
  // data modelling, indexing, caching, sharding, consistent hashing, CAP, numbers to know) plus queues, replication,
  // rate limiting and load balancing. Ids start with hld- (api-design etc. already mean something in LLD).
  // The regexes only use words that are clearly about distributed systems ("queue" alone is a Java collection;
  // "message queue", Kafka, SQS are not), so Java prose does not land here and HLD prose does not land in Java.
  C('hld-networking', 'Networking: TCP, HTTP, WebSockets, DNS', HLD_BLOCKS, /\b(tcp|udp|http\/?[23]?|https|tls|websockets?|long[- ]polling|server-sent events|dns|grpc|keep-alive|connection pooling|three-way handshake|round[- ]trip)\b/i, null),
  C('hld-api', 'API design: REST, idempotency, pagination', HLD_BLOCKS, /\b(restful|rest (api|endpoint|service)s?|graphql|idempotency keys?|idempotent|cursor[- ]based pagination|pagination|api gateway|api versioning|openapi|webhooks?|request\/response)\b/i, null),
  C('hld-data-model', 'Data modelling: SQL vs NoSQL', HLD_BLOCKS, /\b(sql vs nosql|nosql|relational (database|model)|document (store|database)|wide[- ]column|dynamodb|cassandra|mongodb|postgres(ql)?|mysql|schema design|data model(l?ing)?|denormali[sz]ation|acid (properties|transactions?)|key-value stores?|graph database)\b/i, null),
  C('hld-indexing', 'Indexing & search: B-trees, LSM, inverted index', HLD_BLOCKS, /\b(b-?trees?|lsm[- ]trees?|inverted index|full-text search|elasticsearch|secondary index(es)?|composite index(es)?|covering index|geohash|quadtree|trie|database index(es|ing)?)\b|\bindex(es|ing)\b/i, null),
  C('hld-caching', 'Caching & CDNs', HLD_BLOCKS, /\b(cach(e|es|ed|ing)|redis|memcached|cache[- ]aside|write[- ]through|write[- ]back|write[- ]behind|read[- ]through|ttl|cache eviction|lru eviction|cdn|cache stampede|thundering herd|hot keys?)\b/i, null),
  C('hld-load-balancing', 'Load balancing & scaling out', HLD_BLOCKS, /\b(load balanc(er|ers|ing)|round[- ]robin|least connections|horizontal scaling|scale (out|horizontally)|stateless services?|reverse prox(y|ies)|health checks?|auto-?scaling)\b/i, null),
  C('hld-sharding', 'Sharding & partitioning', HLD_DISTRIBUTED, /\b(shard(s|ed|ing)?|partition(s|ed|ing)? key|hot (partition|shard)s?|range partition(ing)?|hash partition(ing)?|resharding|database partitioning|partitioning (the|a) (data|database|table))\b/i, null),
  C('hld-consistent-hashing', 'Consistent hashing', HLD_DISTRIBUTED, /\b(consistent hash(ing)?|hash ring|virtual nodes|vnodes|rendezvous hashing)\b/i, null),
  C('hld-replication', 'Replication & failover', HLD_DISTRIBUTED, /\b(replicat(e|ion|ed)|leader[- ]follower|primary[- ]replica|multi-leader|read replicas?|failover|quorum|raft|paxos|leaderless)\b/i, null),
  C('hld-consistency', 'CAP theorem & consistency', HLD_DISTRIBUTED, /\b(cap theorem|pacelc|eventual(ly)? consisten(t|cy)|strong(ly)? consisten(t|cy)|linearizab\w*|distributed (lock|transaction)s?|two-phase commit|2pc|saga pattern|sagas?|read-your-writes|split[- ]brain)\b/i, null),
  C('hld-queues', 'Queues, streams & async processing', HLD_DISTRIBUTED, /\b(message (queue|broker)s?|kafka|rabbitmq|sqs|kinesis|pub-?sub|dead[- ]letter|consumer groups?|at-(least|most)-once|exactly-once|backpressure|event[- ]driven|async(hronous)? processing|fan-?out)\b/i, null),
  C('hld-rate-limiting', 'Rate limiting & throttling', HLD_DISTRIBUTED, /\b(rate limit(er|ers|ing)?|throttl(e|ing)|token bucket|leaky bucket|sliding window (log|counter)?|fixed window|circuit breakers?|exponential backoff)\b/i, null),
  C('hld-numbers', 'Numbers to know & estimation', HLD_BLOCKS, /\b(back-of-the-envelope|estimation|qps|queries per second|throughput|latency numbers|capacity planning|storage estimat\w*|bandwidth|requests per second|rps|peak (load|traffic))\b/i, null),
];

export const CONCEPT_BY_ID = Object.fromEntries(CONCEPTS.map((c) => [c.id, c]));

/** The Java you need for low-level design interviews: what the Java tab tracks (the rest still classifies).
 *  Design topics (SOLID, patterns, DI, UML, state machines) live in the LLD sheet below. */
export const LLD_JAVA = [
  'classes', 'constructors', 'encapsulation', 'inheritance', 'polymorphism', 'abstract', 'interfaces', 'static',
  'enums-records', 'equals-hashcode', 'immutability', 'exceptions', 'npe', 'list', 'set', 'map', 'queue', 'compare',
  'generics', 'lambdas', 'sync', 'concurrent-collections',
];

/** The LLD sheet: principles, design patterns and interview skills. */
export const LLD_SHEET = CONCEPTS.filter((c) => ['Principles', 'Patterns', 'Interview skills'].includes(c.group)).map((c) => c.id);
/** The system design sheet: networking, data, caching and the distributed-systems core. */
export const HLD_SHEET = CONCEPTS.filter((c) => [HLD_BLOCKS, HLD_DISTRIBUTED].includes(c.group)).map((c) => c.id);
const HLD_IDS = new Set(HLD_SHEET);
export const isHldConcept = (id) => HLD_IDS.has(id);
export const SHEETS = { java: LLD_JAVA, lld: LLD_SHEET, hld: HLD_SHEET };

/** Text that marks a chat as a system design round or quiz (the prompts from kit.js and quizPrompt). */
export const HLD_CONTEXT_RE = /45-minute system design round|these system design topics|\(system design interview\)/i;
/** Text that marks a chat as a low-level design round or a Java / LLD quiz: read as Java/LLD even when it says "rate limiter". */
export const LLD_CONTEXT_RE = /60-minute low-level design \(machine coding\) round|these low-level design topics|these Java concepts/i;
// Global copies, compiled once (String#match with /g resets lastIndex itself).
const GLOBAL_RE = CONCEPTS.map((c) => new RegExp(c.re.source, 'gi'));
export const GROUPS = [...new Set(CONCEPTS.map((c) => c.group))];

export const WEIGHTS = { 'code-applied': 1.5, 'code-smell': -1, 'assessment-strong': 4, 'assessment-ok': 1, 'assessment-weak': -3, 'quiz-right': 2, 'quiz-partial': -0.5, 'quiz-wrong': -3, 'review-right': 1.5, 'review-forgot': -1.5, mistake: -2, runtime: -1.5, compile: -1, doubt: -0.5, seen: 0.3 };
const HALF_LIFE_DAYS = 30;
const DAY = 86400000;

/**
 * Concepts a piece of text is about (question, doubt, lesson). Most specific first, at most `max`.
 * `hld` says which catalogue to read: true = system design concepts only (the chat is a system design round
 * or quiz), false = Java/LLD only, undefined = decide from the text (system design vocabulary must clearly
 * outweigh the Java/LLD vocabulary). The two never mix: HLD prose about queues or locks must not become
 * evidence for Java Queue or synchronized, and the other way round.
 */
/** @param {string} text @param {number} [max] @param {{ hld?: boolean }} [opts] @returns {string[]} */
export function classify(text, max = 3, { hld } = {}) {
  return pick(scored(text), hld).slice(0, max).map(([id]) => id);
}

/** [[conceptId, score]] best first. */
function scored(text) {
  const t = String(text ?? '');
  if (!t.trim()) return [];
  /** @type {[string, number][]} */
  const hits = [];
  CONCEPTS.forEach((c, i) => {
    // Total matched characters: "HashMap" outweighs a passing "null", and repeats add up.
    let n = 0;
    for (const m of t.match(GLOBAL_RE[i]) ?? []) n += m.length;
    if (n) hits.push([c.id, n]);
  });
  return hits.sort((a, b) => b[1] - a[1]);
}

/** Does this text read as system design rather than Java/LLD? (hits from scored()) */
function isHldText(hits) {
  const sum = (want) => hits.filter(([id]) => HLD_IDS.has(id) === want).reduce((s, [, n]) => s + n, 0);
  const hld = sum(true);
  return hld >= 12 && hld > sum(false);
}

/** Keep only the hits of one catalogue; `hld` undefined = whichever the text itself reads as. */
function pick(hits, hld) {
  const want = hld ?? isHldText(hits);
  return hits.filter(([id]) => HLD_IDS.has(id) === !!want);
}

/** A quiz question: its stem decides; the options only break a tie or fill in when the stem names nothing. */
/** @param {{ text: string, options?: { text: string }[] }} q @param {{ hld?: boolean }} [opts] @returns {string[]} */
export function classifyQuestion(q, { hld } = {}) {
  let hits = pick(scored(q.text), hld);
  if (!hits.length) hits = pick(scored((q.options ?? []).map((o) => o.text).join('\n')), hld);
  // The top concept, plus the runner-up only when it is nearly as strong (avoid blaming bystanders).
  return hits.filter(([, s], i) => i === 0 || (i === 1 && s >= 0.6 * hits[0][1])).map(([id]) => id);
}

/** Concepts behind a compiler message or a runtime error / stack trace. */
export function classifyError(message) {
  const m = String(message ?? '');
  return CONCEPTS.filter((c) => c.errors && c.errors.test(m)).map((c) => c.id);
}

/**
 * Read Claude's grading of numbered answers. Returns [{ q, verdict: 'right'|'wrong'|'partial' }] for the
 * questions it could find a verdict for. Handles "Q1: ✅ Correct", "1. ❌ Incorrect", "**Question 2** — Correct!",
 * "2) Not quite…", tables "| 3 | ✗ |".
 */
export function parseGrading(text, count) {
  const lines = String(text ?? '').split('\n');
  const out = new Map();
  const verdictOf = (s) => {
    if (/partially|partly|half[- ]right|almost|mostly (correct|right)|in spirit|on the right track|close,? but|not far off|nearly/i.test(s)) return 'partial';
    if (/✗|❌|✘|\b(incorrect|wrong|not (quite )?(right|correct)|not quite|isn't correct|is not correct)\b/i.test(s)) return 'wrong';
    if (/✓|✅|✔|\b(correct|right|exactly|spot on|well done|nailed it)\b/i.test(s)) return 'right';
    return null;
  };
  let current = null;
  for (const raw of lines) {
    const line = raw.replace(/\*\*/g, '').trim();
    const m = line.match(/^(?:#+\s*)?(?:\|\s*)?(?:q(?:uestion)?\s*)?(\d{1,2})\s*(?:[.):\-—–|]|\s)/i);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= count) {
      current = Number(m[1]);
      const v = verdictOf(line.slice(m[0].length, m[0].length + 160));
      if (v && !out.has(current)) out.set(current, v);
      continue;
    }
    if (current && !out.has(current)) {
      const v = verdictOf(line.slice(0, 160));
      if (v) out.set(current, v);
    }
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([q, verdict]) => ({ q, verdict }));
}

/**
 * @typedef {{ at: number, concept: string, kind: string, detail?: string, conv?: string | null, qid?: string }} Evidence
 * @typedef {'new' | 'learning' | 'learned' | 'revise'} ConceptStatus
 * @typedef {{
 *   id: string, label: string, group: string, score: number, n: number, right: number, wrong: number, errors: number,
 *   doubts: number, last: number, lastGood: number, lastBad: number, recent: Evidence[], applied?: number,
 *   assessed?: string, assessedAt?: number, strength?: number | null, auto?: ConceptStatus, status?: ConceptStatus,
 *   manual?: boolean, needsRevision?: boolean
 * }} ConceptRow
 */

/**
 * Per-concept summary from evidence + the user's own ticks.
 * @param {Evidence[]} events
 * @param {Record<string, ConceptStatus>} [marks] the user's own ticks
 * @param {number} [now]
 * @returns {ConceptRow[]}
 */
export function summarize(events, marks = {}, now = Date.now()) {
  /** @type {Map<string, ConceptRow>} */
  const rows = new Map(CONCEPTS.map((c) => [c.id, { id: c.id, label: c.label, group: c.group, score: 0, n: 0, right: 0, wrong: 0, errors: 0, doubts: 0, last: 0, lastGood: 0, lastBad: 0, recent: [] }]));
  for (const e of events) {
    const r = rows.get(e.concept);
    if (!r) continue;
    const age = Math.max(0, (now - e.at) / DAY);
    r.score += (WEIGHTS[e.kind] ?? 0) * Math.pow(0.5, age / HALF_LIFE_DAYS);
    r.n += 1;
    r.last = Math.max(r.last, e.at);
    if (e.kind === 'quiz-right' || e.kind === 'review-right') r.right += 1;
    if (e.kind === 'quiz-wrong' || e.kind === 'mistake' || e.kind === 'review-forgot') r.wrong += 1;
    if (e.kind === 'compile' || e.kind === 'runtime' || e.kind === 'code-smell') r.errors += 1;
    if (e.kind === 'code-applied') r.applied = (r.applied ?? 0) + 1;
    if (e.kind === 'doubt') r.doubts += 1;
    if (e.kind.startsWith('assessment-') && e.at >= (r.assessedAt ?? 0)) (r.assessed = e.kind.slice(11)), (r.assessedAt = e.at);
    if ((WEIGHTS[e.kind] ?? 0) > 0.5) r.lastGood = Math.max(r.lastGood, e.at);
    if ((WEIGHTS[e.kind] ?? 0) < 0) r.lastBad = Math.max(r.lastBad, e.at);
    r.recent.push(e);
  }
  return [...rows.values()].map((r) => {
    r.recent = r.recent.sort((a, b) => b.at - a.at).slice(0, 8);
    r.strength = r.n ? Math.max(0, Math.min(100, Math.round(50 + r.score * 8))) : null;
    r.auto = autoStatus(r, now);
    r.status = marks[r.id] ?? r.auto;
    r.manual = !!marks[r.id];
    // Learned but slipping: wrong recently, or nothing positive for 3 weeks.
    r.needsRevision = r.status === 'learned' && (r.lastBad > r.lastGood || (r.lastGood > 0 && now - r.lastGood > 21 * DAY));
    return r;
  });
}

/** @param {ConceptRow} r @param {number} now @returns {ConceptStatus} */
function autoStatus(r, now) {
  if (!r.n) return 'new';
  // Claude rating your code "strong" counts like three right answers.
  if (r.strength >= 75 && (r.right >= 3 || r.assessed === 'strong') && r.lastGood >= r.lastBad) return now - r.lastGood > 21 * DAY ? 'revise' : 'learned';
  if (r.wrong && r.lastBad > r.lastGood && r.right >= 2) return 'revise';
  return 'learning';
}

/** What to work on next: weakest concepts with real evidence of struggle, then learned-but-slipping ones. */
export function focusList(summary, max = 3) {
  const struggling = summary
    .filter((r) => r.n && r.strength != null && r.strength < 50)
    .sort((a, b) => a.strength - b.strength || b.lastBad - a.lastBad)
    .map((r) => ({ ...r, reason: reasonFor(r) }));
  const slipping = summary.filter((r) => r.needsRevision || (r.status === 'revise')).map((r) => ({ ...r, reason: 'due for revision' }));
  const seen = new Set();
  return [...struggling, ...slipping].filter((r) => !seen.has(r.id) && seen.add(r.id)).slice(0, max);
}

function reasonFor(r) {
  const bits = [];
  if (r.assessed === 'weak') bits.push('Claude rated it weak');
  if (r.wrong) bits.push(`${r.wrong} wrong answer${r.wrong === 1 ? '' : 's'}`);
  if (r.errors) bits.push(`${r.errors} error${r.errors === 1 ? '' : 's'} in your code`);
  if (r.doubts) bits.push(`${r.doubts} doubt${r.doubts === 1 ? '' : 's'}`);
  return bits.join(', ') || 'low strength';
}

/**
 * Claude's rating of your topics, from the ```mastery block the Collect request asks for:
 * { "interfaces": { "level": "strong", "why": "…" }, … } (or "interfaces": "strong").
 * Returns [{ id, level, why }] for known topic ids and levels.
 */
export function parseAssessment(text) {
  const m = String(text ?? '').match(/\{[\s\S]*\}/);
  if (!m) return [];
  let obj;
  try {
    obj = JSON.parse(m[0]);
  } catch {
    return [];
  }
  const out = [];
  for (const [id, v] of Object.entries(obj ?? {})) {
    const level = String(typeof v === 'string' ? v : v?.level ?? '').toLowerCase().replace(/[\s_]+/g, '-');
    if (!CONCEPT_BY_ID[id] || !['strong', 'ok', 'weak', 'not-seen'].includes(level)) continue;
    out.push({ id, level, why: String(typeof v === 'object' ? v?.why ?? '' : '').slice(0, 200) });
  }
  return out;
}

export function assessmentRequest() {
  return [
    'After the files, add ONE more code block with the language `mastery`: a JSON object rating me on these Java and low-level-design topics, judged only from what I wrote, designed and answered in this conversation (not from your code):',
    [...LLD_JAVA, ...LLD_SHEET].map((id) => `${id} = ${CONCEPT_BY_ID[id].label}`).join('; '),
    'Format: {"interfaces": {"level": "strong|ok|weak|not-seen", "why": "one short reason"}, …}. Use not-seen for topics this conversation never touched.',
  ].join('\n');
}

export function quizPrompt(ids) {
  const names = ids.map((id) => CONCEPT_BY_ID[id]?.label ?? id);
  const hld = ids.length > 0 && ids.every((id) => HLD_IDS.has(id));
  const design = ids.every((id) => LLD_SHEET.includes(id));
  const intro = hld
    ? `Quiz me on ${names.length === 1 ? `${names[0]} (system design interview)` : `these system design topics: ${names.join('; ')}`}.`
    : `Quiz me on ${names.length === 1 ? names[0] : `these ${design ? 'low-level design topics' : 'Java concepts'}: ${names.join('; ')}`}.`;
  const shape = hld
    ? 'Ask 5 questions, numbered 1 to 5, from easy to hard. Mix multiple choice (options on their own lines as A) B) C) D)) with scenario and trade-off questions ("with this traffic and this constraint, which approach would you pick and what do you give up?"). Do not reveal the answers until I reply.'
    : design
      ? 'Ask 5 questions, numbered 1 to 5, from easy to hard. Mix multiple choice (options on their own lines as A) B) C) D)) with one short design scenario ("which pattern / principle fits here and why?"). Do not reveal the answers until I reply.'
      : 'Ask 5 questions, numbered 1 to 5, from easy to hard. Mix multiple choice (options on their own lines as A) B) C) D)) with one "what does this code print?" question. Do not reveal the answers until I reply.';
  return [intro, shape, 'When I answer, grade each one on its own line starting with its number and ✅ or ❌, then explain the wrong ones briefly.'].join('\n\n');
}

/** The "Explain in doubts chat" request for a concept. */
export function explainPrompt(id) {
  const label = CONCEPT_BY_ID[id]?.label ?? id;
  return HLD_IDS.has(id)
    ? `Explain "${label}" for a system design interview simply: the idea, when to reach for it, the trade-offs, and the mistake candidates make most often.`
    : `Explain "${label}" in Java simply: the idea, a short example, and the mistake people make most often.`;
}

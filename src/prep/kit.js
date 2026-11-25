// Interview kit: LLD and system design problem banks, design patterns, capacity maths, latency numbers.
// Pure data + functions (test/unit/kit.test.mjs).
import { DIMENSIONS, SCALE_TEXT } from './scorecard.js';

const P = (id, title, level, focus) => ({ id, title, level, focus });

export const LLD_PROBLEMS = [
  P('parking-lot', 'Parking Lot', 'easy', 'entities, strategy for pricing, spot allocation'),
  P('vending-machine', 'Vending Machine', 'easy', 'state pattern, inventory, change'),
  P('tic-tac-toe', 'Tic-Tac-Toe', 'easy', 'board model, win check, extensible to N×N'),
  P('logger', 'Logging Framework', 'easy', 'levels, appenders, chain of responsibility, singleton'),
  P('lru-cache', 'LRU Cache', 'medium', 'HashMap + doubly linked list, O(1) ops, thread safety'),
  P('rate-limiter', 'Rate Limiter', 'medium', 'token bucket vs sliding window, per-user limits, strategy'),
  P('snake-ladder', 'Snake and Ladder', 'easy', 'game loop, dice strategy, board config'),
  P('elevator', 'Elevator System', 'medium', 'state machine, scheduling strategy, requests queue'),
  P('library', 'Library Management', 'easy', 'catalog, members, fines, reservations'),
  P('splitwise', 'Splitwise', 'medium', 'expense split strategies, balances, simplify debts'),
  P('bookmyshow', 'Movie Ticket Booking (BookMyShow)', 'medium', 'seat locking, concurrency, payments'),
  P('atm', 'ATM', 'medium', 'state pattern, cash dispenser chain, transactions'),
  P('shopping-cart', 'Shopping Cart & Checkout', 'medium', 'cart, pricing rules, discounts, observer for inventory'),
  P('meeting-scheduler', 'Meeting Room Scheduler', 'medium', 'interval overlap, booking, notifications'),
  P('pub-sub', 'Pub-Sub / Message Queue', 'medium', 'topics, subscribers, offsets, observer'),
  P('notification', 'Notification Service', 'medium', 'channels (SMS/email/push), templates, retries, factory'),
  P('task-scheduler', 'Task Scheduler', 'hard', 'priority queue, cron, executors, retries'),
  P('food-delivery', 'Food Delivery (Swiggy)', 'hard', 'orders, restaurants, delivery assignment strategy'),
  P('cab-booking', 'Cab Booking (Uber)', 'hard', 'matching strategy, trip state machine, pricing'),
  P('chess', 'Chess', 'hard', 'piece hierarchy, move validation, game state'),
  P('hotel-booking', 'Hotel Booking', 'medium', 'availability, booking state, cancellation policy'),
  P('wallet', 'Payment Wallet', 'hard', 'ledger, idempotency, transactions, concurrency'),
];

export const HLD_PROBLEMS = [
  P('url-shortener', 'URL Shortener (TinyURL)', 'easy', 'ID generation, read-heavy cache, redirects'),
  P('pastebin', 'Pastebin', 'easy', 'blob storage, expiry, read path'),
  P('rate-limiter-dist', 'Distributed Rate Limiter', 'medium', 'token bucket in Redis, consistency, edge vs service'),
  P('unique-id', 'Unique ID Generator', 'medium', 'Snowflake, clock skew, coordination'),
  P('notification-sys', 'Notification System', 'medium', 'fan-out, queues, retries, preferences, rate limits'),
  P('autocomplete', 'Search Autocomplete', 'medium', 'trie, top-k, caching, data pipeline'),
  P('web-crawler', 'Web Crawler', 'medium', 'frontier, politeness, dedup, distributed workers'),
  P('kv-cache', 'Distributed Cache', 'medium', 'consistent hashing, replication, eviction'),
  P('chat', 'Chat App (WhatsApp)', 'hard', 'WebSockets, delivery receipts, presence, fan-out'),
  P('news-feed', 'News Feed (Twitter/Instagram)', 'hard', 'fan-out on write vs read, ranking, caching'),
  P('video', 'Video Streaming (YouTube)', 'hard', 'upload pipeline, transcoding, CDN'),
  P('ride-hailing', 'Ride Hailing (Uber)', 'hard', 'geo index, matching, location updates'),
  P('ticketing', 'Ticket Booking (BookMyShow)', 'hard', 'seat holds, consistency, flash sales'),
  P('payments', 'Payment Gateway', 'hard', 'idempotency, ledger, reconciliation, retries, PCI'),
  P('drive', 'File Storage (Google Drive)', 'hard', 'chunking, sync, metadata, dedup'),
  P('docs', 'Collaborative Editor (Google Docs)', 'hard', 'OT/CRDT, presence, versioning'),
  P('metrics', 'Metrics & Monitoring', 'hard', 'time-series storage, aggregation, alerting'),
  P('leaderboard', 'Real-time Leaderboard', 'medium', 'sorted sets, sharding, top-k'),
  P('job-scheduler', 'Distributed Job Scheduler', 'hard', 'leases, at-least-once, retries, cron at scale'),
  P('proximity', 'Proximity Service (Yelp)', 'medium', 'geohash/quadtree, read-heavy, caching'),
  P('hotel', 'Hotel Reservation', 'medium', 'inventory, overbooking, transactions'),
  P('ecommerce', 'E-commerce Checkout', 'hard', 'cart, inventory reservation, orders, payments saga'),
];

export const HLD_PHASES = /** @type {[string, number, string][]} */ ([
  ['Requirements', 5, 'Functional + non-functional, scope, users. Ask before assuming.'],
  ['Estimates', 5, 'DAU, QPS (peak), storage, bandwidth. Use the calculator.'],
  ['API', 5, 'Endpoints or events, request/response, idempotency.'],
  ['Data model', 5, 'Entities, access patterns, SQL vs NoSQL and why.'],
  ['High-level design', 10, 'Boxes and arrows: clients, LB, services, stores, caches, queues.'],
  ['Deep dive', 10, 'The hardest part the interviewer cares about: scaling, consistency, hot keys.'],
  ['Wrap-up', 5, 'Bottlenecks, failure modes, what you would do next at 10×.'],
]).map(([name, min, hint]) => ({ name, min, hint }));

/** The end-of-round instruction that makes Claude write a machine-readable scorecard (read by scorecard.js). */
function scorecardInstruction(kind) {
  const dims = DIMENSIONS[kind].map((d) => `"${d}": 0|1|2`).join(', ');
  return [
    'When the round is over, after your spoken feedback, finish the same message with exactly ONE fenced code block whose language is `scorecard`, containing only this JSON:',
    `{"dimensions": {${dims}}, "first_gap": "the earliest point where my answer was wrong or thin", "missed": ["up to 5 things I missed"]}`,
    `Score every dimension with an integer: ${SCALE_TEXT}. Use the dimension names exactly as written and do not add any. Write the block once, only at the very end of the round.`,
  ].join('\n');
}

export function lldPrompt(p) {
  return [
    `Act as my interviewer for a 60-minute low-level design (machine coding) round: **${p.title}**.`,
    'Give me only the problem statement first, then wait. Let me ask clarifying questions and answer them briefly like a real interviewer.',
    'After I list requirements and entities, review my class design (SRP, OCP, the patterns I chose) before I code. Then ask me to write the core classes in Java and push back on anything that is not extensible or not thread-safe.',
    `At the end, tell me how I did on requirements, class design, code quality, testing, extensibility and communication, and give my top 3 improvements. (Areas interviewers probe here: ${p.focus}.)`,
    scorecardInstruction('lld'),
  ].join('\n\n');
}

export function hldPrompt(p) {
  return [
    `Act as my interviewer for a 45-minute system design round: **${p.title}**.`,
    'Give me only the prompt, then wait. Let me drive in this order: requirements, estimates, API, data model, high-level design, deep dive, wrap-up. Answer clarifying questions briefly.',
    'Ask the follow-ups a staff engineer would ask, push back on hand-waving, and keep me on time.',
    `At the end, tell me how I did on requirements, estimates, API and data model, high-level design, deep dive, trade-offs and communication, and list what I missed. (Areas interviewers probe here: ${p.focus}.)`,
    scorecardInstruction('hld'),
  ].join('\n\n');
}

/**
 * A round prompt's opening line as the page shows it (rendered markdown: no ** around the title, no final full
 * stop). A round started from /new is bound to the chat whose user message carries it (src/tools/learn.js).
 */
export function roundMarker(problem, kind) {
  return (kind === 'hld' ? hldPrompt(problem) : lldPrompt(problem)).split('\n')[0].replace(/\*\*/g, '').replace(/\.$/, '');
}

/** ccpKit with one problem's status set (and dated now); the rest of the kit is unchanged. */
export function withStatus(kit, kind, id, status) {
  return { ...kit, [kind]: { ...kit[kind], [id]: { ...(kit[kind]?.[id] ?? {}), status, at: Date.now() } } };
}

// ---------- back-of-the-envelope ----------

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB'];
export function bytes(n) {
  let i = 0;
  let v = n;
  while (v >= 1000 && i < UNITS.length - 1) (v /= 1000), (i += 1);
  return `${v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2).replace(/\.?0+$/, '')} ${UNITS[i]}`;
}
export function rate(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M/s`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k/s`;
  return `${n < 10 ? n.toFixed(1).replace(/\.0$/, '') : Math.round(n)}/s`;
}

/**
 * dau, writesPerUser (per day), readsPerWrite (read:write ratio), payloadBytes (per write),
 * retentionYears, peakFactor, replication.
 */
export function capacity({ dau, writesPerUser, readsPerWrite, payloadBytes, retentionYears, peakFactor = 3, replication = 3 }) {
  const writesPerDay = dau * writesPerUser;
  const writeQps = writesPerDay / 86400;
  const readQps = writeQps * readsPerWrite;
  const storagePerDay = writesPerDay * payloadBytes;
  const storageTotal = storagePerDay * 365 * retentionYears * replication;
  return {
    writeQps,
    readQps,
    peakWriteQps: writeQps * peakFactor,
    peakReadQps: readQps * peakFactor,
    storagePerDay,
    storageTotal,
    ingressPerSec: writeQps * payloadBytes,
    egressPerSec: readQps * payloadBytes,
  };
}

export function capacityText(input, r) {
  return [
    `Capacity estimate (DAU ${Number(input.dau).toLocaleString('en-US')}, ${input.writesPerUser} writes/user/day, read:write ${input.readsPerWrite}:1, ${bytes(input.payloadBytes)} per write, ${input.retentionYears} y retention, ×${input.replication} replication, peak ×${input.peakFactor}):`,
    `- Writes: ${rate(r.writeQps)} avg, ${rate(r.peakWriteQps)} peak`,
    `- Reads: ${rate(r.readQps)} avg, ${rate(r.peakReadQps)} peak`,
    `- Storage: ${bytes(r.storagePerDay)}/day, ${bytes(r.storageTotal)} total with replication`,
    `- Bandwidth: ${bytes(r.ingressPerSec)}/s in, ${bytes(r.egressPerSec)}/s out`,
  ].join('\n');
}

// Rules of thumb (order-of-magnitude; good enough for an interview, not for capacity planning).
export const LATENCY = [
  ['L1 cache reference', '0.5 ns'],
  ['Main memory reference', '100 ns'],
  ['Compress 1 KB (fast codec)', '2 µs'],
  ['Read 1 MB sequentially from memory', '~10 µs'],
  ['SSD random read', '~100 µs'],
  ['Round trip within a datacenter', '~0.5 ms'],
  ['Read 1 MB sequentially from SSD', '~1 ms'],
  ['Disk seek (HDD)', '~10 ms'],
  ['Cross-region round trip (e.g. Mumbai → US East)', '~200 ms'],
];
export const THROUGHPUT = [
  ['Redis (single node, simple ops)', '~100k ops/s'],
  ['Postgres/MySQL (single primary, simple writes)', '~1k–10k writes/s'],
  ['Kafka partition', '~10 MB/s; scale with partitions'],
  ['Web/app server (simple request)', '~1k–10k req/s per instance'],
  ['1 day', '86,400 s ≈ 10⁵ s'],
];

// ---------- design patterns ----------

const DP = (id, name, kind, intent, when, cue, java) => ({ id, name, kind, intent, when, cue, java });
export const PATTERNS = [
  DP('strategy', 'Strategy', 'Behavioral', 'Swap an algorithm at runtime behind one interface.', 'Several ways to do one thing (pricing, matching, splitting).', '"the rule may change", "support another way to…"',
    'interface PricingStrategy { long price(int hours); }\n\nclass FlatPricing implements PricingStrategy {\n    public long price(int hours) { return 50; }\n}\n\nclass HourlyPricing implements PricingStrategy {\n    public long price(int hours) { return 20L * hours; }\n}\n\nclass Ticket {\n    private final PricingStrategy pricing;\n    Ticket(PricingStrategy pricing) { this.pricing = pricing; }\n    long fee(int hours) { return pricing.price(hours); }\n}'),
  DP('factory', 'Factory Method', 'Creational', 'Create objects without the caller naming concrete classes.', 'The type depends on input/config (vehicle type, channel).', '"based on the type…", "add a new kind later"',
    'interface Notifier { void send(String to, String msg); }\nclass EmailNotifier implements Notifier { public void send(String to, String msg) { System.out.println("email " + to + ": " + msg); } }\nclass SmsNotifier implements Notifier { public void send(String to, String msg) { System.out.println("sms " + to + ": " + msg); } }\n\nclass NotifierFactory {\n    static Notifier of(String channel) {\n        return switch (channel) {\n            case "email" -> new EmailNotifier();\n            case "sms" -> new SmsNotifier();\n            default -> throw new IllegalArgumentException("Unknown channel: " + channel);\n        };\n    }\n}'),
  DP('builder', 'Builder', 'Creational', 'Build complex immutable objects step by step.', 'Many optional fields; avoid telescoping constructors.', '"lots of optional parameters"',
    'final class Order {\n    private final String id; private final String note; private final boolean express;\n    private Order(Builder b) { id = b.id; note = b.note; express = b.express; }\n    static Builder builder(String id) { return new Builder(id); }\n    static final class Builder {\n        private final String id; private String note = ""; private boolean express;\n        private Builder(String id) { this.id = id; }\n        Builder note(String n) { note = n; return this; }\n        Builder express(boolean e) { express = e; return this; }\n        Order build() { return new Order(this); }\n    }\n}'),
  DP('singleton', 'Singleton', 'Creational', 'Exactly one instance, globally reachable.', 'Shared config, logger registry. Use sparingly: hurts testing.', '"one instance across the app"',
    'final class Config {\n    private Config() {}\n    private static final class Holder { static final Config INSTANCE = new Config(); }\n    static Config get() { return Holder.INSTANCE; } // lazy + thread-safe without locks\n}'),
  DP('observer', 'Observer', 'Behavioral', 'Notify subscribers when something changes.', 'Events: price drops, order status, seat released.', '"notify users when…", "subscribe"',
    'import java.util.*;\n\ninterface Listener { void onEvent(String event); }\n\nclass EventBus {\n    private final List<Listener> listeners = new ArrayList<>();\n    void subscribe(Listener l) { listeners.add(l); }\n    void publish(String e) { listeners.forEach(l -> l.onEvent(e)); }\n}'),
  DP('state', 'State', 'Behavioral', 'Behaviour changes with internal state, without big if/else.', 'Vending machine, ATM, elevator, order lifecycle.', '"in state X the button does Y"',
    'interface MachineState { MachineState insertCoin(); MachineState select(); }\nclass Idle implements MachineState {\n    public MachineState insertCoin() { return new HasCoin(); }\n    public MachineState select() { System.out.println("Insert a coin first"); return this; }\n}\nclass HasCoin implements MachineState {\n    public MachineState insertCoin() { System.out.println("Already has a coin"); return this; }\n    public MachineState select() { System.out.println("Dispensing"); return new Idle(); }\n}'),
  DP('decorator', 'Decorator', 'Structural', 'Add behaviour by wrapping, without subclass explosion.', 'Toppings/add-ons, logging/caching around a service.', '"combine features freely"',
    'interface Coffee { long cost(); }\nclass Basic implements Coffee { public long cost() { return 100; } }\nclass WithMilk implements Coffee {\n    private final Coffee inner; WithMilk(Coffee c) { inner = c; }\n    public long cost() { return inner.cost() + 20; }\n}'),
  DP('adapter', 'Adapter', 'Structural', 'Make an incompatible interface fit the one you expect.', 'Third-party payment/SMS SDKs behind your own interface.', '"integrate an external provider"',
    'interface PaymentProvider { boolean pay(long paise); }\nclass LegacyGateway { int charge(double rupees) { return 0; } } // 0 = success\nclass LegacyAdapter implements PaymentProvider {\n    private final LegacyGateway g = new LegacyGateway();\n    public boolean pay(long paise) { return g.charge(paise / 100.0) == 0; }\n}'),
  DP('command', 'Command', 'Behavioral', 'Wrap a request as an object: queue, log, undo.', 'Undo/redo, job queues, remote control buttons.', '"undo", "queue the actions"',
    'import java.util.*;\n\ninterface Command { void run(); void undo(); }\nclass Editor { StringBuilder text = new StringBuilder(); }\nclass Append implements Command {\n    private final Editor e; private final String s;\n    Append(Editor e, String s) { this.e = e; this.s = s; }\n    public void run() { e.text.append(s); }\n    public void undo() { e.text.setLength(e.text.length() - s.length()); }\n}'),
  DP('chain', 'Chain of Responsibility', 'Behavioral', 'Pass a request along handlers until one handles it.', 'Log levels, approval flows, ATM note dispensing, middleware.', '"escalate to the next level"',
    'abstract class Handler {\n    private Handler next;\n    Handler then(Handler n) { next = n; return n; }\n    void handle(int amount) { if (next != null) next.handle(amount); }\n}\nclass NoteDispenser extends Handler {\n    private final int note; NoteDispenser(int note) { this.note = note; }\n    @Override void handle(int amount) {\n        int n = amount / note;\n        if (n > 0) System.out.println(n + " x " + note);\n        super.handle(amount % note);\n    }\n}'),
  DP('composite', 'Composite', 'Structural', 'Treat single objects and groups the same way.', 'File systems, org charts, menus, nested expenses.', '"a folder can contain folders"',
    'import java.util.*;\n\ninterface Node { long size(); }\nclass FileNode implements Node { private final long s; FileNode(long s) { this.s = s; } public long size() { return s; } }\nclass Folder implements Node {\n    private final List<Node> children = new ArrayList<>();\n    Folder add(Node n) { children.add(n); return this; }\n    public long size() { return children.stream().mapToLong(Node::size).sum(); }\n}'),
  DP('template', 'Template Method', 'Behavioral', 'Fix the algorithm skeleton; let subclasses fill steps.', 'Game turns, report generation, parsers with shared flow.', '"same steps, different details"',
    'abstract class Game {\n    final void play() { start(); while (!over()) turn(); end(); } // skeleton is fixed\n    abstract void start(); abstract boolean over(); abstract void turn(); abstract void end();\n}'),
];

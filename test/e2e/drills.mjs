// Syntax drills end to end (fixture claude.ai, test build, real JDK through the native host):
//   a daily session mixed across decks (compile error → fixed, hint, fast answer, peek, relearning at the end),
//   the idiom rule, Spring blanks / choices / typed controller, drills earned by your own errors, a timed LLD
//   skeleton round, Retype on a chat code block, and drills written by Claude (hidden, vetted, proven, removed).
// Usage: node build.mjs --test && NODE_PATH=<dir with playwright> node test/e2e/drills.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire((process.env.NODE_PATH ?? '.') + '/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ext = path.join(root, 'build-test');
const profile = fs.mkdtempSync(path.join(root, '.dev/e2e-run-'));
fs.cpSync(path.join(root, '.dev/e2e-profile/NativeMessagingHosts'), path.join(profile, 'NativeMessagingHosts'), { recursive: true });
const shots = path.join(root, '.dev/e2e-shots');
fs.mkdirSync(shots, { recursive: true });
const fixture = fs.readFileSync(path.join(root, 'test/e2e/fixture.html'), 'utf8');

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`✖ ${name}\n    ${String(e.message ?? e).split('\n').slice(0, 20).join('\n    ')}`);
    await globalThis.__page?.screenshot({ path: path.join(shots, `drills-fail-${failures}.png`) }).catch(() => {});
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

const ctx = await chromium.launchPersistentContext(profile, {
  headless: false,
  viewport: { width: 1400, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP claude.ai 127.0.0.1:9'],
});
await ctx.route('https://claude.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: fixture }));
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const page = ctx.pages()[0] ?? (await ctx.newPage());
globalThis.__page = page;
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const tools = page.locator('#ccp-tools-host');
const drills = () => sw.evaluate(async () => (await chrome.storage.local.get('ccpDrills')).ccpDrills);
const res = tools.locator('.drill-res');
const box = tools.locator('textarea.code-in');
const focused = () => page.evaluate(() => {
  const a = document.querySelector('#ccp-tools-host').shadowRoot.activeElement;
  return a ? `${a.tagName.toLowerCase()}${a.dataset.k ? `[${a.dataset.k}]` : ''}` : 'none';
});
const resolved = async (re, timeout = 30000) => {
  await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.drill-res')?.textContent ?? ''), re.source, { timeout });
  return res.innerText();
};

await page.goto('https://claude.ai/chat/0f3c2b8a-1d4e-4b7a-9a51-6c2d8e9f0a12');
await page.waitForTimeout(1800);

const titleIs = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.plan-title')?.textContent ?? ''), re.source, { timeout: 4000 });
const where = () => tools.locator('.drill .bar .meta').first().innerText();
const CHECK = () => tools.getByRole('button', { name: 'Check', exact: true }).click();
const ARR = 'int[] a = new int[5];\nint[] b = {3, 1, 2};';
const SHAPES = 'public interface Shape {\n    double area();\n}\nclass Circle implements Shape {\n    private final double r;\n    Circle(double r) { this.r = r; }\n    public double area() { return Math.PI * r * r; }\n}\nclass Rect implements Shape {\n    private final double w, h;\n    Rect(double w, double h) { this.w = w; this.h = h; }\n    public double area() { return w * h; }\n}';

await check('session: five new drills mixed across the decks; a compile error is shown on your own line; a fixed miss returns at the end of the session', async () => {
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+L');
  const card = tools.locator('.drill-today');
  await card.waitFor({ timeout: 5000 });
  assert(/5 drills today/.test(await card.innerText()) && /5 new/.test(await card.innerText()), await card.innerText());
  await card.getByRole('button', { name: 'Start drills' }).click();
  await box.waitFor({ timeout: 3000 });
  assert(/Declare arrays/.test(await tools.locator('.plan-title').innerText()), await tools.locator('.plan-title').innerText());
  assert(/1 of 5 · new/.test(await where()), await where());
  assert((await focused()) === 'textarea', `the answer box should have focus, not ${await focused()}`);
  assert((await tools.locator('.panel').evaluate((el) => el.getBoundingClientRect().width)) > 600, 'the panel should widen for a drill');
  // typed, not pasted: Enter keeps the indent (no completion of any kind)
  await page.keyboard.type('int[] a = new int[5]');
  await page.keyboard.press('Enter');
  await page.keyboard.type('int[] b = {3, 1, 2};');
  await page.keyboard.press('ControlOrMeta+Enter');
  const bad = await resolved(/compile|Not yet|Could not/);
  assert(/It does not compile yet/.test(bad) && /line 1: ';' expected/.test(bad), bad);
  assert((await focused()) === 'textarea', `focus should stay in the answer box after a failed check, not ${await focused()}`);
  assert((await box.inputValue()) === 'int[] a = new int[5]\nint[] b = {3, 1, 2};', `typed text lost: ${JSON.stringify(await box.inputValue())}`);
  let d = await drills();
  assert(d.state['dsa-arr-decl'].wrong === 1 && d.log.length === 1 && d.log[0].ok === false, JSON.stringify(d.state));
  await box.fill(ARR);
  await CHECK();
  const ok = await resolved(/Correct|Got it/);
  assert(/Got it\. Back at the end of this session and tomorrow, to make it stick/.test(ok) && /One way to write it/.test(ok), ok);
  d = await drills();
  assert(d.state['dsa-arr-decl'].interval === 1 && d.state['dsa-arr-decl'].right === 1, JSON.stringify(d.state['dsa-arr-decl']));
  assert((await focused()) === 'button[drill-next]', `focus should move to Next, not ${await focused()}`);
  await page.screenshot({ path: path.join(shots, 'drill-pass.png') });
});

await check('session: a hint shows only the shape and does not promote; clean and fast skips a step; a peek is a miss', async () => {
  await page.keyboard.press('Enter'); // Next drill: the second deck's first drill
  await titleIs(/A class with validation/);
  assert(/2 of 6 · new/.test(await where()), `the missed drill should have been added to the end: ${await where()}`);
  assert((await box.inputValue()) === '' && (await focused()) === 'textarea', 'the next drill starts empty with focus in the box');
  await tools.getByRole('button', { name: 'Hint', exact: true }).click();
  const hint = await res.innerText();
  assert(/Hint: the shape of one answer/.test(hint) && /p····· c···· A······ \{/.test(hint) && !/private final String id/.test(hint), hint);
  await box.fill('public class Account {\n    private final String id;\n    private long balance;\n    public Account(String id) { this.id = id; }\n    public String getId() { return id; }\n    public long getBalance() { return balance; }\n    public void deposit(long amount) {\n        if (amount <= 0) throw new IllegalArgumentException("amount must be positive");\n        balance += amount;\n    }\n}');
  await CHECK();
  assert(/Correct, with the hint\. It counts, but stays at 1 day/.test(await resolved(/Correct|Got it/)), await res.innerText());
  let d = await drills();
  assert(d.state['lld-class-basic'].interval === 1 && d.state['lld-class-basic'].right === 1 && d.log[0].hint === true, JSON.stringify(d.log[0]));
  await tools.getByRole('button', { name: 'Next drill' }).click();
  // third deck: a Spring fill-in
  await titleIs(/Application entry point/);
  await tools.locator('input.blank').nth(0).fill('SpringBootApplication');
  await tools.locator('input.blank').nth(1).fill('run');
  await CHECK();
  assert(/Correct, from memory\. Next review in 2 days/.test(await resolved(/Correct|Got it/)), await res.innerText());
  await tools.getByRole('button', { name: 'Next drill' }).click();
  await titleIs(/2D array/);
  await box.fill('int[][] g = new int[3][4];\nArrays.fill(g[1], 7);');
  await box.press('ControlOrMeta+Enter');
  const fast = await resolved(/Correct|Got it/);
  assert(/Correct, from memory\. \d+ s \(fluent is \d+ s or less\)\. Fast and clean, so it skips a step: next review in 4 days/.test(fast), fast);
  d = await drills();
  assert(d.state['dsa-arr-2d'].interval === 4 && d.state['dsa-arr-2d'].bestSec >= 1 && d.log[0].fast === true, JSON.stringify(d.state['dsa-arr-2d']));
  await tools.getByRole('button', { name: 'Next drill' }).click();
  await titleIs(/Interface \+ two implementations/);
  await box.press('Control+Space');
  const peeked = await resolved(/Peeked/);
  assert(/Peeked: this drill comes back tomorrow/.test(peeked) && /class Circle implements Shape/.test(peeked), peeked);
  d = await drills();
  assert(d.state['lld-interface-impl'].wrong === 1 && d.log[0].peek === true, JSON.stringify(d.log[0]));
  // typing it after the peek still works, and is not counted as recalled
  await box.fill(SHAPES);
  await CHECK();
  assert(/Got it\. Back at the end of this session and tomorrow, to make it stick/.test(await resolved(/Correct|Got it/)), await res.innerText());
  d = await drills();
  assert(d.state['lld-interface-impl'].wrong === 1 && d.state['lld-interface-impl'].right === 0, 'a typed answer after a peek must not count as recalled');
});

await check('relearning: both missed drills return at the end, are typed from memory, and still come back tomorrow', async () => {
  await tools.getByRole('button', { name: 'Next drill' }).click();
  await titleIs(/Declare arrays/);
  assert(/6 of 7 · again, from memory this time/.test(await where()), await where());
  assert((await box.inputValue()) === '' && !/One way to write it/.test(await tools.locator('.view.plan').innerText()), 'the second try starts with nothing on screen');
  await box.fill(ARR);
  await CHECK();
  assert(/Correct, from memory this time\. It still comes back tomorrow/.test(await resolved(/Correct|Got it/)), await res.innerText());
  await tools.getByRole('button', { name: 'Next drill' }).click();
  await titleIs(/Interface \+ two implementations/);
  await box.fill(SHAPES);
  await CHECK();
  await resolved(/Correct, from memory this time/);
  let d = await drills();
  assert(d.state['dsa-arr-decl'].interval === 1 && d.state['dsa-arr-decl'].right === 2 && d.state['lld-interface-impl'].right === 1 && d.state['lld-interface-impl'].interval === 1, JSON.stringify([d.state['dsa-arr-decl'], d.state['lld-interface-impl']]));
  await tools.getByRole('button', { name: 'Finish' }).click();
  const done = await tools.locator('.view.plan').innerText();
  assert(/Session done/.test(done) && /3 right first time · 2 missed, then typed from memory · 2 to see again tomorrow/.test(done), done);
  const ev = await sw.evaluate(async () => (await chrome.storage.local.get('ccpEvidence')).ccpEvidence ?? []);
  assert(ev.some((e) => e.kind === 'review-right' && e.detail === 'Drill: 2D array + Arrays.fill') && ev.some((e) => e.kind === 'review-forgot' && e.detail === 'Drill: Declare arrays'), 'drill results did not reach the concept map');
  assert(ev.filter((e) => e.detail === 'Drill: Declare arrays').every((e) => e.kind === 'review-forgot'), 'the second try must not turn the miss into a success on the concept map');
  // the pace is used up: three more for today on request, and the pace itself can be changed
  await tools.getByRole('button', { name: '+3 new drills' }).click();
  await titleIs(/Write the application class|Sort an array descending|Abstract class/);
  assert(/1 of 3 · new/.test(await where()), await where());
  await tools.getByRole('button', { name: '← Drills' }).click();
  await tools.locator('select[aria-label="New drills a day"]').selectOption('10');
  await page.waitForTimeout(400);
  d = await drills();
  assert(d.pace === 10 && d.bonus?.n === 3, JSON.stringify([d.pace, d.bonus]));
  await tools.locator('select[aria-label="New drills a day"]').selectOption('3');
  await page.waitForTimeout(400);
});

await check('a working answer that dodges the drill\'s idiom is not accepted; a wrong result says why', async () => {
  await tools.getByRole('button', { name: 'Count words with merge' }).click();
  await box.fill('Map<String, Integer> count = new HashMap<>();\nfor (String w : words) {\n    count.put(w, count.getOrDefault(w, 0) + 1);\n}');
  await CHECK();
  assert(/It works, but this drill is about merge/.test(await resolved(/merge|Correct/)), await res.innerText());
  await box.fill('Map<String, Integer> count = new HashMap<>();\nfor (String w : words) {\n    count.merge(w, 2, Integer::sum);\n}');
  await CHECK();
  assert(/Not yet: expected a=3, b=1, c=1 but got/.test(await resolved(/expected a=3/)), await res.innerText());
  await tools.getByRole('button', { name: '← Drills' }).click();
});

await check('Spring deck: blanks are marked one by one; a choice explains itself; a controller is typed, compiled and checked for its annotations', async () => {
  await tools.getByRole('tab', { name: 'Spring', exact: true }).click();
  await tools.getByRole('button', { name: 'REST controller: GET by id' }).click();
  const blanks = tools.locator('input.blank');
  assert((await blanks.count()) === 3, `blanks: ${await blanks.count()}`);
  await blanks.nth(0).fill('restcontroller');
  await blanks.nth(1).fill('GetMapping');
  await blanks.nth(2).fill('@PathVariable');
  await blanks.nth(2).press('Enter');
  assert(/1 of 3 not right yet/.test(await resolved(/not right yet/)), await res.innerText());
  assert((await blanks.nth(0).getAttribute('aria-invalid')) === 'true' && (await blanks.nth(1).getAttribute('aria-invalid')) === 'false', 'each blank should be marked');
  await blanks.nth(0).fill('RestController');
  await CHECK();
  assert(/Got it\./.test(await resolved(/Correct|Got it/)) && /@PathVariable binds/.test(await res.innerText()), await res.innerText());
  await tools.getByRole('button', { name: 'Finish' }).click();
  await tools.getByRole('button', { name: 'Back to drills' }).click();
  await tools.getByRole('button', { name: 'Default bean scope' }).click();
  await tools.locator('label.opt', { hasText: 'Singleton: one instance per container, and thread safety is your job' }).click();
  await CHECK();
  const why = await resolved(/Correct|Got it/);
  assert(/Correct, from memory/.test(why) && /Keep beans stateless/.test(why), why);
  await tools.getByRole('button', { name: 'Finish' }).click();
  await tools.getByRole('button', { name: 'Back to drills' }).click();
  // typed Spring: real annotations, compiled against stand-ins; a framework import is harmless
  await tools.getByRole('button', { name: 'Write a GET endpoint' }).click();
  assert(/interface OrderService/.test(await tools.locator('.drill pre.code').first().innerText()) && !/@interface RestController/.test(await tools.locator('.view.plan').innerText()), 'the given types are shown, the stand-in annotations are not');
  const controller = (param) => `import org.springframework.web.bind.annotation.*;\n\n@RestController\n@RequestMapping("/orders")\npublic class OrderController {\n    private final OrderService service;\n\n    public OrderController(OrderService service) {\n        this.service = service;\n    }\n\n    @GetMapping("/{id}")\n    public OrderDto get(${param}Long id) {\n        return service.find(id);\n    }\n}`;
  await box.fill(controller(''));
  await CHECK();
  assert(/Not yet: the id parameter needs @PathVariable/.test(await resolved(/Not yet|Correct|compile/)), await res.innerText());
  await box.fill(controller('@PathVariable ').replace('service.find(id);', 'service.find(id)'));
  await CHECK();
  assert(/line 14: ';' expected/.test(await resolved(/line \d+/)), `the line number should count the import line: ${await res.innerText()}`);
  await box.fill(controller('@PathVariable '));
  await CHECK();
  assert(/Got it\./.test(await resolved(/Correct|Got it/)), await res.innerText());
  const d = await drills();
  assert(d.deck === 'spring' && d.state['spring-scope'].interval === 2 && d.state['spring-controller-get'].interval === 1 && d.state['spring-w-controller-get'].right === 1, JSON.stringify(d.state));
  await tools.getByRole('button', { name: 'Finish' }).click();
  await tools.getByRole('button', { name: 'Back to drills' }).click();
});

await check('your own repeated compile error puts its drill first, marked "from your own errors"', async () => {
  await sw.evaluate(async () => {
    const { ccpEvidence = [] } = await chrome.storage.local.get('ccpEvidence');
    const now = Date.now();
    const errs = [1, 2, 3].map((i) => ({ at: now - i * 60000, concept: 'lambdas', kind: 'compile', detail: 'incompatible types: bad return type in lambda body', conv: 'x' }));
    await chrome.storage.local.set({ ccpEvidence: [...ccpEvidence, ...errs] });
  });
  await tools.getByRole('tab', { name: 'Today', exact: true }).click();
  const card = tools.locator('.drill-today');
  await page.waitForFunction(() => /from your own errors/.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.drill-today')?.textContent ?? ''), null, { timeout: 5000 });
  assert(/2 drills today/.test(await card.innerText()) && /2 from your own errors/.test(await card.innerText()), await card.innerText());
  await card.getByRole('button', { name: 'Start drills' }).click();
  const head = await tools.locator('.view.plan').innerText();
  assert(/1 of 2 · from your own errors/.test(head) && /You hit a related error 3 times lately/.test(head), head);
  const title = await tools.locator('.plan-title').innerText();
  assert(/Sort intervals by start|Heap of int\[\] with a comparator/.test(title), title);
  const answer = /Sort intervals/.test(title) ? 'Arrays.sort(iv, (x, y) -> Integer.compare(x[0], y[0]));' : 'PriorityQueue<int[]> pq = new PriorityQueue<>((x, y) -> Integer.compare(x[1], y[1]));';
  await box.fill(answer);
  await box.press('ControlOrMeta+Enter');
  assert(/Correct, from memory/.test(await resolved(/Correct|Not yet|compile/)), await res.innerText());
  await tools.getByRole('button', { name: '← Drills' }).click();
  // solved: that drill is no longer flagged, the other still is
  assert(/Today: 1 drill\b/.test(await tools.locator('.view.plan .focus').first().innerText()), await tools.locator('.view.plan .focus').first().innerText());
});

await check('LLD skeleton round: timed, compiled and scored out of 10; the review request goes to the message box unsent', async () => {
  await tools.getByRole('tab', { name: 'LLD skeleton' }).click();
  await tools.getByRole('button', { name: 'Parking Lot' }).click();
  const timer = tools.locator('.drill-timer');
  assert(/^1[45]:\d\d$/.test(await timer.innerText()), await timer.innerText());
  await box.fill('public enum VehicleType { BIKE, CAR }\npublic class Vehicle {\n    private final VehicleType type;\n    Vehicle(VehicleType type) { this.type = type; }\n}\nclass ParkingSpot {}\nclass Ticket {}\npublic class ParkingLot {\n    Ticket park(Vehicle v) { }\n}');
  await tools.getByRole('button', { name: 'Score it' }).click();
  const first = await resolved(/\/10/);
  assert(/^[3-6]\/10/.test(first) && /✗ Compiles/.test(first) && /line 9: missing return statement/.test(first) && /not found: Pricing/.test(first), first);
  await box.fill('public enum VehicleType { BIKE, CAR }\npublic interface PricingStrategy {\n    long price(int hours);\n}\npublic class Vehicle {\n    private final VehicleType type;\n    Vehicle(VehicleType type) { this.type = type; }\n}\nclass ParkingSpot {}\nclass Ticket {}\npublic class ParkingLot {\n    Ticket park(Vehicle v) { throw new UnsupportedOperationException(); }\n}');
  await tools.getByRole('button', { name: 'Score again' }).click();
  await page.waitForFunction(() => /^10\/10/.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.drill-res')?.textContent ?? ''), null, { timeout: 30000 });
  await page.screenshot({ path: path.join(shots, 'drill-skeleton.png') });
  const sentBefore = (await page.evaluate(() => window.__sent ?? [])).length;
  await tools.getByRole('button', { name: 'Ask Claude to review' }).click();
  await page.waitForTimeout(400);
  const msg = await page.locator('.ProseMirror').innerText();
  assert(/first 15 minutes of a low-level design interview for "Parking Lot"/.test(msg) && /interface PricingStrategy/.test(msg), msg.slice(0, 300));
  assert((await page.evaluate(() => window.__sent ?? [])).length === sentBefore, 'the review request was sent; it should only be inserted');
  await page.evaluate(() => (document.querySelector('.ProseMirror').textContent = ''));
  const d = await drills();
  assert(d.skeletons.length === 2 && d.skeletons[0].score === 10 && d.skeletons[0].problem === 'parking-lot', JSON.stringify(d.skeletons));
  await tools.getByRole('button', { name: '← Drills' }).click();
  assert(/best 10\/10/.test(await tools.locator('.problem', { hasText: 'Parking Lot' }).innerText()), 'best score should be listed');
  await page.keyboard.press('Escape');
});

await check('Retype on a chat code block: the code is hidden, your typing is compared line by line, then the code comes back', async () => {
  const bar = page.locator('cx-code-toolbar').nth(2);
  const pre = page.locator('cx-code-toolbar + pre').nth(2);
  const original = await pre.locator('code').innerText();
  await bar.getByRole('button', { name: 'Retype' }).click();
  const card = page.locator('cx-retype');
  await card.waitFor({ timeout: 3000 });
  assert(!(await pre.isVisible()), 'the original code should be hidden');
  const input = card.locator('textarea');
  assert(await input.evaluate((el) => el.getRootNode().activeElement === el), 'the retype box should have focus');
  const lines = original.split('\n').filter((l) => l.trim() && !l.trim().startsWith('//')); // what the comparison counts
  await input.fill(lines.slice(0, -1).join('\n') + '\nint notInTheOriginal = 1;');
  await card.getByRole('button', { name: 'Check' }).click();
  const part = await card.locator('.res').innerText();
  assert(new RegExp(`${lines.length - 1} of ${lines.length} lines match`).test(part) && /notInTheOriginal/.test(part) && /1 original line is missing or different/.test(part), part);
  assert(!part.includes(lines[lines.length - 1].trim()) || lines.slice(0, -1).some((l) => l.trim() === lines[lines.length - 1].trim()), 'the missed line must not be revealed before you ask');
  // spacing and comments do not matter
  await input.fill(original.replace(/^\s+/gm, '').replace(/ = /g, '=') + '\n// my note');
  await input.press('ControlOrMeta+Enter');
  assert(new RegExp(`All ${lines.length} lines match, from memory`).test(await card.locator('.res').innerText()), await card.locator('.res').innerText());
  await page.screenshot({ path: path.join(shots, 'retype.png') });
  await card.getByRole('button', { name: 'Show code and close' }).click();
  assert((await pre.isVisible()) && (await card.count()) === 0, 'the code should be back and the card gone');
  // a one-line command is not worth retyping: no button there
  await page.evaluate(() => {
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    m.setAttribute('data-is-streaming', 'false');
    m.innerHTML = '<pre><code class="language-bash">npm test</code></pre>';
    document.querySelector('main').append(m);
  });
  await page.waitForFunction(() => document.querySelectorAll('cx-code-toolbar').length === document.querySelectorAll('main pre').length, null, { timeout: 5000 });
  const offered = await page.locator('cx-code-toolbar').evaluateAll((bars) => bars.map((b) => !b.shadowRoot.querySelector('[data-act="retype"]').hidden));
  // fixture: two unlabelled Input/Output samples, two Java blocks, then the one-line command
  assert(offered.join() === 'false,false,true,true,false', `retype offered on: ${offered}`);
});

await check('drills from Claude: asked for from your weak spots, answers hidden in the chat, unsafe ones refused, each proven with the JDK before it counts, a faulty one removed', async () => {
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  if (!(await tools.getByRole('tab', { name: 'Drills', exact: true }).isVisible())) await page.keyboard.press('Alt+Shift+L'); // the shortcut toggles
  await tools.getByRole('tab', { name: 'Drills', exact: true }).click();
  await tools.getByRole('tab', { name: 'From Claude' }).click();
  assert(/No drills from Claude yet/.test(await tools.locator('.view.plan').innerText()), 'empty deck message');
  const sentBefore = (await page.evaluate(() => window.__sent ?? [])).length;
  await tools.getByRole('button', { name: 'On my weak spots' }).click();
  await page.waitForFunction(() => /Added to the message box\. Press Send\./.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.toast')?.textContent ?? ''), null, { timeout: 5000 });
  assert((await page.evaluate(() => window.__sent ?? [])).length === sentBefore, 'the drill request was sent; it should only be inserted');
  const asked = await page.locator('.ProseMirror').innerText();
  await page.evaluate(() => (document.querySelector('.ProseMirror').textContent = ''));
  assert(/Write 5 short Java syntax drills/.test(asked) && /I keep missing these.*Count words with merge/.test(asked) && /=== DRILL\ntitle: Sum an int array with a stream/.test(asked), asked.slice(0, 600));
  // Claude answers: one good drill, one whose own answer fails its check, one that would start a program
  await page.evaluate(() => {
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    m.setAttribute('data-is-streaming', 'true');
    const pre = document.createElement('pre');
    const c = document.createElement('code');
    c.className = 'language-drills';
    c.textContent = ['=== DRILL', 'title: Sum a list with a stream', 'scope: stmt', 'ask: Compute `int total`, the sum of `List<Integer> xs`, with a stream.', '--- given', 'List<Integer> xs = List.of(4, 5, 6);', '--- check', 'check(total == 15, "total should be 15 but was " + total);', '--- answer', 'int total = xs.stream().mapToInt(Integer::intValue).sum();',
      '=== DRILL', 'title: A faulty one', 'scope: stmt', 'ask: Set `int n` to 2.', '--- check', 'check(n == 3, "n should be 3");', '--- answer', 'int n = 2;',
      '=== DRILL', 'title: An unsafe one', 'scope: stmt', 'ask: Set `int k` to 1.', '--- check', 'check(k == 1, "k");', '--- answer', 'int k = 1; new ProcessBuilder("open", "/").start();'].join('\n');
    pre.append(c);
    m.append(pre);
    window.__drillsReply = m;
    document.querySelector('main').append(m);
  });
  const marker = page.locator('cx-drills');
  await marker.waitFor({ timeout: 5000 });
  const pre = page.locator('pre:has(code.language-drills)');
  assert(!(await pre.isVisible()), 'the block with the answers must be hidden');
  assert(/Claude is writing practice drills/.test(await marker.locator('.m').innerText()) && !(await marker.getByRole('button').isVisible()), `while streaming: ${await marker.locator('.m').innerText()}`);
  await page.evaluate(() => window.__drillsReply.setAttribute('data-is-streaming', 'false'));
  await page.waitForFunction(() => /2 practice drills from Claude/.test(document.querySelector('cx-drills').shadowRoot.textContent), null, { timeout: 5000 });
  assert((await page.locator('cx-code-toolbar').evaluateAll((bars) => bars.filter((b) => b.nextElementSibling?.querySelector?.('code.language-drills')).map((b) => getComputedStyle(b).display))).every((x) => x === 'none'), 'no Copy toolbar over the hidden answers');
  await marker.getByRole('button', { name: 'Add to my drills' }).click();
  await page.waitForFunction(() => /Added 2 drills/.test(document.querySelector('cx-drills').shadowRoot.textContent), null, { timeout: 5000 });
  assert(/1 left out \(An unsafe one: it would start other programs on your computer\)/.test(await marker.locator('.m').innerText()), await marker.locator('.m').innerText());
  const rows = tools.locator('.problem');
  await page.waitForFunction(() => document.querySelector('#ccp-tools-host').shadowRoot.querySelectorAll('.problem').length === 2, null, { timeout: 5000 });
  assert(/Sum a list with a stream/.test(await rows.nth(0).innerText()) && /not proven yet/.test(await rows.nth(0).innerText()), await rows.nth(0).innerText());
  // the good one: proven on first use, then graded
  await tools.getByRole('button', { name: 'Sum a list with a stream', exact: true }).click();
  await box.fill('int total = 0;\nfor (int x : xs) total += x;');
  await CHECK();
  // first use: a live status says the drill is being proven with the JDK, and Check is off meanwhile
  const status = tools.locator('[data-k="drill-status"]');
  await page.waitForFunction(() => /proving this drill with your JDK/.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('[data-k="drill-status"]')?.textContent ?? ''), null, { timeout: 30000 });
  assert((await status.getAttribute('role')) === 'status' && (await status.getAttribute('aria-live')) === 'polite' && (await tools.locator('[data-k="drill-check"]').isDisabled()), 'status must be a polite live region with Check disabled');
  assert(/Correct, from memory/.test(await resolved(/Correct|Not yet|proven/)), await res.innerText());
  let d = await drills();
  const good = Object.values(d.custom).find((x) => x.title === 'Sum a list with a stream');
  assert(good.verified === true && d.state[good.id].right === 1, JSON.stringify(good));
  await tools.getByRole('button', { name: 'Finish' }).click();
  assert(/Next drills are due (tomorrow|later today|in \d+ days)|No later drills are scheduled yet/.test(await tools.locator('[data-k="next-due"]').innerText()), 'the session summary should say when the next drills are due');
  await tools.getByRole('button', { name: 'Back to drills' }).click();
  // the faulty one: found out and removed, nothing recorded
  await tools.getByRole('button', { name: 'A faulty one', exact: true }).click();
  await box.fill('int n = 3;');
  await CHECK();
  await page.waitForFunction(() => /was faulty/.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.toast')?.textContent ?? ''), null, { timeout: 30000 });
  d = await drills();
  assert(Object.keys(d.custom).length === 1 && !Object.keys(d.state).some((id) => id.startsWith('c-') && id !== good.id), JSON.stringify(Object.keys(d.custom)));
  await page.screenshot({ path: path.join(shots, 'drills-from-claude.png') });
  // adding the same reply while a session is on screen: it is kept, and no "Start these now" is offered
  await tools.getByRole('button', { name: 'Back to drills' }).click();
  await tools.getByRole('button', { name: 'Sum a list with a stream', exact: true }).click();
  await box.waitFor({ timeout: 3000 });
  const cdp = await ctx.newCDPSession(page);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context));
  await cdp.send('Runtime.enable');
  await page.waitForTimeout(300);
  const extra = ['=== DRILL', 'title: Double an int', 'scope: stmt', 'ask: Set `int y` to twice `int x`.', '--- given', 'int x = 4;', '--- check', 'check(y == 8, "y should be 8");', '--- answer', 'int y = x * 2;'].join('\n');
  for (const w of worlds.filter((x) => /^chrome-extension:/.test(x.origin))) await cdp.send('Runtime.evaluate', { contextId: w.id, expression: `globalThis.__ccpTools?.addDrillsFrom([${JSON.stringify(extra)}])` }).catch(() => null);
  await cdp.detach();
  await page.waitForFunction(() => /Added 1 drill to/.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.toast')?.textContent ?? ''), null, { timeout: 5000 });
  assert((await tools.locator('.toast').getByRole('button', { name: 'Start these now' }).count()) === 0, 'Start these now must not be offered while a session is in progress');
  assert(await box.isVisible(), 'the session in progress was ended');
  // from the drill list: Add, then Start these now begins the added drill
  await tools.getByRole('button', { name: '← Drills' }).click();
  await tools.getByRole('button', { name: 'Add to my drills' }).click();
  await page.waitForFunction(() => /Added 1 drill to/.test(document.querySelector('#ccp-tools-host').shadowRoot.querySelector('.toast')?.textContent ?? ''), null, { timeout: 5000 });
  await tools.locator('.toast').getByRole('button', { name: 'Start these now' }).click();
  await titleIs(/A faulty one/);
  assert(await box.isVisible(), 'Start these now should open the drill');
  await tools.getByRole('button', { name: '← Drills' }).click();
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  if (await tools.locator('.panel').isVisible()) await page.keyboard.press('Alt+Shift+L');
});

await check('Skip while a check is still running records nothing for either drill (review 1-Dec-2026)', async () => {
  await page.keyboard.press('Alt+Shift+L');
  await tools.locator('[data-tab="deck-dsa"]').click();
  const before = await drills();
  const logLen = before.log.length;
  const was = JSON.stringify(before.state['dsa-list-basic'] ?? null);
  await tools.locator('[data-k="drill-dsa-list-basic"]').click();
  await box.fill('List<Integer> list = new ArrayList<>();\nlist.add(4);\nlist.add(8);\nlist.add(15);\nlist.remove(0);');
  await CHECK();
  await tools.locator('[data-k="drill-skip"]').click();
  await page.waitForTimeout(6000); // longer than the JDK run
  const after = await drills();
  assert(after.log.length === logLen && JSON.stringify(after.state['dsa-list-basic'] ?? null) === was, `a skipped drill was graded: ${JSON.stringify(after.log[0])}`);
  await page.keyboard.press('Escape');
});

await check('no page errors', async () => assert(!errors.length, errors.join('\n')));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);

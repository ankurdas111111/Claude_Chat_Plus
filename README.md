# Claude Chat Plus: Java, LLD & System Design Workspace

A Chrome extension (Manifest V3) that turns claude.ai into a place to learn Java and practise LLD and system design interviews. **Claude teaches** (lessons, quizzes, reviews). **The extension** makes the chat readable, lets you answer Claude's questions inline, compiles and runs code on your machine, and keeps an honest record of what you know.

## What it does

**Reading**
- Full-width chat (closes the empty sidebar gutter), reading fonts, text size and spacing, high-contrast light/dark themes, focus mode.
- Code blocks: line numbers, wrap, copy, **▶ Run**, **Open in workspace**; click a line number to ask about that line.

**Answer inline**
- Claude's questions become an answer card under its message: multiple choice, true/false and open questions. Options written on separate lines of one paragraph are read correctly.
- When Claude grades your answers, a **results card** appears under its reply: score, XP, each question ✓/~/✗ (click to correct a misread grade: every effect is reversed and re-applied), how each concept moved (`Interfaces 64 → 72 ▲ · Learning → Learned`), *Quiz me on what I missed*, *Review mistakes*.

**Compiler** (your JDK, nothing uploaded)
- **▶ Run** on any Java code block in the chat. Loose statements are wrapped in `Main` with common imports; blocks with several public types still compile; errors point at the block's own lines; input for `System.in`; *Ask Claude why*.
- C++ (runner side): the same local runner also compiles and runs C++ (`-std=c++17`, AddressSanitizer + UBSan where available, a fallback `<bits/stdc++.h>` for Apple clang). The installer records your `c++`/`clang++`/`g++`; rerun it after updating.
- Workspace: multi-file editor (CodeMirror 6), Compile / Run / Test, `javac` diagnostics in the editor, stdin, stack-trace links. About 30 common compiler errors and 13 common crashes get a handwritten *In plain words* line under the real message, with no click and no hint cost (`src/prep/java-errors.js`).
- No suggestions pop up while you type, so you learn the syntax by writing it; <kbd>Ctrl+Space</kbd> still lists names on demand (no snippet code). ⋯ → *Suggest while typing* turns them back on.
- **Collect**: the Java classes of the exercise you are working on (yours or Claude's) join the workspace as one runnable project: one file per type, the latest version wins, no duplicates. Classes from earlier exercises in the same chat stay out. The latest version wins: when Claude sends a newer version of a file (usually the fix for your edit), it replaces yours and your version is kept under *References*; while the chat has nothing newer, your edits stand. A class that now has its own file is removed from any other file that also declared it (no *duplicate class* errors from the starter `Main.java`).
  While it runs, the one-line marker in the chat and the workspace status say which stage it is in (sent, Claude writing with a running line count, checking the answer, loading), so a long answer never looks stuck. Run results and counters save quietly: Run never marks your code *Unsaved*.
  - **⇣ Collect** asks Claude for this exercise's complete code and sends along the classes you wrote or changed, so Claude fits them in. After it loads, a file stays when the program uses it (directly or through another kept class) or it is a `…Test` of the program; anything else moves to *References* instead of breaking the build.
  - **▾ → All exercises, kept separate** asks for every exercise in the chat, each labelled `// Exercise: <name>`. The open exercise gets its own part; every other exercise is saved as its own exercise with its own `Main`. Pick one from the list under the workspace title to open and run it on its own.

**Concepts and mistakes (updated on every answer)**
- **Concepts** tab: 40 Java concepts (basics, OOP, exceptions, collections, generics, functional, concurrency, JVM, design) with status *to learn / learning / learned / revise* (automatic, or tick it yourself), strength 0-100 from evidence, and *Focus next*.
- Evidence comes from: graded answers, compile and runtime errors (workspace and ▶ Run), doubts you ask, lessons you read, reviews in the notebook. Older evidence counts less (30-day half-life); a learned concept that slips is flagged *revise*.
- Mistakes are written to the review notebook automatically: wrong quiz answers (with your answer and Claude's explanation) and compile errors that keep coming back. They return on a spaced-repetition schedule (1, 2, 4, 8, 16, 32 days).

**Motivation**
- XP only for active work: answers (+10 right, +6 partly, +3 for trying), reviews (+8 / +2), code that runs (+5, capped), doubts (+2, capped). Reading earns nothing.
- Levels (Novice → Principal), daily goal ring (50 XP), streak, accuracy today, 10 badges for real milestones, due-review nudge. The streak forgives one missed day in any seven (a rest day between two study days); the quiz toast leads with what was right and what was saved for review, points after.

**Doubts chat**
- Select text in a lesson → **Ask in doubts chat** / **Explain** / **Quote here**. Each lesson gets ONE doubts chat in its own window, full size like the lesson's (nothing is tiled, shrunk or minimised); every doubt from that lesson goes there with the quoted text. **Doubts → / ← Back to lesson** pill and <kbd>Alt+Shift+D</kbd> switch between the two windows. Doubts count as evidence for the concept map.

**Study plan** (Plan tab, <kbd>Alt+Shift+L</kbd>)
The extension is the learning coordinator (what to learn next, which prerequisite is missing, what to revise, when to progress); Claude is the teacher (how to explain, adapt, review and generate exercises). No API key, no server: prompts go into Claude's message box and nothing is sent until you send it.
- **Path**: *1 Java Essentials* (12 topics: just enough Java for DSA and LLD) → *2 Java DSA* (15, from C++) → *3 LLD* (12) → *4 Spring Boot* (14, from plain Java). A track opens when 75% of the previous one is shown at Reproduce (or once you practise in it; any topic can still be opened). A topic you could not recall does not count toward that 75% until you practise it again, but reviews that are merely overdue never re-lock a track. Streams, concurrency, static/final, comparators in depth and other Java topics are in *Later*: deferred, not deleted, and they appear as a prerequisite when an exercise first needs them.
- **Today**: the next best session with the reason, filled to your daily minutes by a small, explainable rule order: missing prerequisite → overdue review → repeated mistake → next lesson → transfer exercise. *Start with Claude* inserts the session prompt. The panel opens on Plan when topics are due or started (a tab you picked before is remembered).
- **Learn** (one topic): seven modes (*Understand* runs the seven-step adaptive micro-lesson: diagnose, explain, demonstrate, trace, reconstruct, transfer, consolidate; *Diagnose*, *Trace*, *Reconstruct*, *Transfer*, *From C++* / *From Rails / Express*, *Design*), the C++ → Java table and differences for that topic, a syntax card (syntax · purpose · C++ · usage · common mistake), and the mistakes Claude will test.
- **Prompts** are compact XML sections (role, learner, lesson, cpp_to_java, capstone, stage, method, rules): only the topic's goal, its *unmet* prerequisites and mistakes from *related* topics, never the whole curriculum. Rules: don't teach what I already know (not for a topic you could not recall or needed several hints on last time: the brief says so); one targeted hint, never the answer early; one question per message; code review is "reviewed, not compiled".
- **Record a session** (learner-confirmed, nothing is scraped from Claude's replies): what you showed (explained · traced · reconstructed · transferred), hints (none · one · several: no option is pre-selected, and one is required unless you could not recall), could not recall, and mistakes by category (syntax, language understanding, API selection, DSA reasoning, OOP design, framework). Mastery is *Understand → Reproduce → Apply → Transfer*, only from what you showed. A line above Save shows what saving will do (`Saves: Reproduce, back in 4 days`). *Could not recall* clears what was shown, caps the level at Reproduce, marks the topic *Relearn* (with its due date) and skips it as the next lesson. Reviews fall due from 00:00 of their day. Next review: forgot or several hints 1 day · one hint 2 · independent reconstruction 4 · independent transfer 8, then doubling (heuristics, tune them to your retention).
- **Review**: due topics, repeated mistakes (same category twice in three weeks, until a later session leaves it out), weak topics. **Progress**: the path with *Used on your own* (Apply or Transfer) and *still fresh* (not due for review) counts, mastery counts with what each stage means, mistakes by category, recent sessions, and the **Wallet & Payment Ledger** capstone (8 milestones from a Wallet class to a transactional Spring service; *Build with Claude*, *Mark built*).
- *Copy update for Claude Project* gives a Markdown snapshot for a Claude Project's learning-state file. Plan progress is part of the Progress backup; old backups import.
- Upgrading keeps every topic, note, attempt and review date (`ccpPlan` version 1 → 2, idempotent). Version-1 self-grades (*Introduced … Durable*) are shown as an earlier record, never as demonstrated mastery; one that was *Usable* counts as a met prerequisite and gets a quick *Diagnose* check instead of a full lesson. Progress saved by the standalone *Claude Learning Companion* script (`ccpLearningCompanionV1`) is picked up the first time the Plan tab opens. If browser storage cannot be read, the Plan tab shows a *Retry* banner and saves nothing, so a failed read can never overwrite your plan. If Claude's message box cannot be found, the error toast offers *Copy prompt*.

**Syntax drills** (Plan tab → *Drills*; today's set is also on *Today*)
- You type Java from memory in a plain box (no completion). **Check** compiles your answer with the local Java runner and runs a hidden check: a compile error is shown on your own line number, a wrong result says what was expected.
- Decks: *Java for DSA* (43), *Java for LLD* (31), *Spring Boot* (41) and *From Claude* (yours, unlimited).
- **Spring Boot is typed and compiled too.** 26 fill-in / multiple-choice drills to recognise an annotation, each followed by a drill where you write the controller, service, entity, repository, `@Transactional` method or exception handler in full (15). They compile against stand-in annotations and types with Spring's names; the check reads your annotations by reflection and calls your code with fakes. No Spring container starts, so this proves syntax and wiring, not runtime behaviour.
- **Drills from Claude** (*From Claude* tab): ask for 5 new drills *on my weak spots*, *from this chat* or on a topic. Claude's reply is hidden in the chat (it holds the answers) behind one line with **Add to my drills** (then **Start these now**, unless a session is open). The request is inserted into the message box and you press Send. Nothing Claude writes is trusted: a drill that would touch files, the network, other programs, input or system settings is refused, and each drill is proven with your JDK the first time you check an answer (its own answer must pass its check, and an empty answer must not). A faulty drill is removed and nothing is recorded.
- A session is mixed across the decks: drills from your own errors first, up to 5 due, then new ones up to your pace (3, 5 or 10 a day; **+3 new** on request).
- **Missed drills come back in the same session**, after the others, to be typed with nothing on screen, and again tomorrow.
- **Hint** shows only the shape of an answer (first letters); a correct answer then counts but does not move the drill up. **Peek** (or <kbd>Ctrl+Space</kbd>) shows the answer and counts as a miss.
- Schedule: clean answers return in 2, 4, 8, 16, 32, 60 days; clean *and* within the drill's target time skips a step, so time is not spent on what is already fluent. A miss returns tomorrow.
- An answer that works but avoids the idiom the drill is about (say `getOrDefault` in the `merge` drill) is not accepted.
- **From your own errors**: a compile or runtime error you hit 3 times in 30 days (in the workspace or ▶ Run) puts the matching drill first, until you get it right.
- **LLD skeleton** rounds: 15 minutes to type only interfaces, enums and class signatures for one of 12 design problems; compiled and scored out of 10 (compiles, core entities named, an interface, an enum, five types), with *Ask Claude to review*.
- **Retype** on any code block in the chat: the code is hidden, you type it from memory, and it is compared line by line (spacing, blank lines and comments ignored).
- A finished session says when the next drills are due. Without the Java runner (Java drills need the native runner; fill-in and choice drills still work), code drills show the answer for you to grade yourself. Drill progress and your drills from Claude are part of the backup.

**Interview kit** (Interview tab)
- 22 LLD (machine coding) and 22 system design problems: **Start** puts the round prompt in the message box (you press Send); status per problem.
- Timed system-design phase guide (requirements → estimates → API → data model → design → deep dive → wrap-up).
- Back-of-the-envelope calculator (QPS, storage, bandwidth), latency and throughput rules of thumb.
- 12 design patterns with intent, when to use, the interview cue, and a Java skeleton you can add to the workspace.
- Workspace LLD and System design tabs: 15 guided sections each, class / architecture diagrams from text, *Send design for review*; Interview mode with timer and history.

**Chat tools** (☰ or <kbd>Alt+Shift+O</kbd>): outline with search, saved messages and passages across chats, export (Markdown, all code, JSON), prompt library. <kbd>Alt+Shift+P</kbd> opens a palette that finds every action (study plan, workspace, drills, review, text size, line width, export…) with its shortcut, and your saved prompts; *Keyboard shortcuts* there lists them all. The ☰ button sits beside the workspace button, in one row. Fully usable from the keyboard: arrow keys move between tabs, focus stays on the control you pressed, <kbd>Alt+Shift+A</kbd> reaches the popup for selected text, and removing a saved item or prompt offers Undo.

**Ask about your own code, inline** (workspace): select code in the editor or text in the Output panel → **✦ Ask** (or <kbd>⌘/Ctrl+Shift+K</kbd>) → pick *Explain · Why error? · Improve · Complexity · Hint only* or type a question. The answer streams into a card next to your code; follow-ups continue in the same card. Selecting other code while the card is open moves the card to the new selection and keeps the earlier answers. The card stays inside the window as the answer grows; drag it by its header (or <kbd>Alt</kbd>+arrows) and later cards open where you left it. The question goes to a separate **code-helper chat** (one per lesson, in a background tab right after the lesson's tab, listed in your claude.ai history), never to the lesson chat. A helper chat that an older version kept alone in a minimised window is moved into that tab. *Show helper chat* opens the whole conversation.

**Help on an error, least first, in the same helper card**: a compiler error in Problems (or a crashed run in Output) offers *Help: Hint · Explain · Example · Smallest fix*, and a failing test *Ask Claude why this fails*. The error, where it is and the lines around it go to the code-helper chat; the answer streams into a card that opens beside the error and grows away from it, never in the lesson chat. A hint or an explanation keeps any code Claude adds folded behind *Show code*. After each answer one button offers the next step (*More help: Example →*, then *Next: Teach the concept →*). Hint, Example and Smallest fix count as hints for the exercise (Explain does not). A second chip on the same error asks only the new question; one pressed while an answer is still coming is asked right after it. *Save as mistake* still saves the error to Mistakes.

**Getting a question to a side chat** (code helper and doubts): a question is retried by itself when the chat's page is still loading, was reloaded, or was unloaded by the browser to save memory, and when Firefox stops the extension's background script part-way (it does that after 30 seconds without messages, so the asking page keeps it awake). Every question carries an id and a side chat types each id once, so a retry never sends a question twice. Errors are shown in plain words, never the browser's own message.

**Study from selections**: select text in an answer → *Ask for: Simpler · Java example · LLD angle · Interview Q · Common mistake* (sent to the doubts chat), or **Save** the passage with a note. Export → *Study notes .md* (saved passages + review-notebook mistakes) or *Anki deck .csv* (File → Import in Anki, no settings to change).

**Look** (popup): *Quick looks* in one click (Study day, Study night, Work, Code review), page colours *Paper · Sepia · Daylight · Graphite · Night · Black (AMOLED) · Gruvbox · Nord* (every palette checked for WCAG contrast: body text ≥ 7:1), an accent colour, reading text 14 to 32 px and code text 12 to 24 px. Packaged fonts, no network (OFL licences in `static/fonts/`): Literata, Atkinson Hyperlegible Next, Lexend, Inter and JetBrains Mono; only the two you select are loaded. Fira Code, Cascadia Code and SF Mono are used when installed.

**Width** (popup, Reading): *Line width* is a row of steps: Narrow, Medium, Wide, Full, and Custom (a slider for any width from 560 to 1600px). *Full width* gives the conversation all the free width: the extension measures the wrappers around the messages and releases the ones that are narrower, and keeps doing so after a new chat, a resize or a reload. The composer, code blocks, sidebar and side panels are left alone. Pick Narrow, Medium, Wide or Custom for a fixed width, which also works through the page's own width limits. On the page, <kbd>Alt+Shift+[</kbd> / <kbd>Alt+Shift+]</kbd> step it narrower / wider. If the page cannot be widened, the popup says so under Line width, and *Check this page* has a *Column width* row (column px of free px, plus the wrappers in the way). A Quick look keeps its own width setting and the status line names what it changed, with Undo for 8 seconds (also after Reset).

**Works on every claude.ai conversation page**: chats, Cowork sessions (`/cowork/…`), Claude Code on the web (`/code/…`) and projects. Cowork tool-activity rows ("Ran 6 commands…") are left out of exports.

**One practice workspace, four tracks.** A switch at the top of the code workspace picks the track; each shows only its own tabs, and *Review* (your mistake notebook) and *Progress* belong to all of them.

- **LLD (Java)**: *Code*, *Design*, *Java*, *LLD*, as before.
- **DSA (C++)**, *C++ practice* (<kbd>Alt+Shift+C</kbd>): read the problem in the chat; *⇣ Get test cases* asks Claude for its sample tests and a C++ starter (a `dsa-problem` block; the exchange is hidden like a Collect, with a marker that names its stage); *New problem* asks for a fresh one by topic and difficulty. *Run tests* (<kbd>⌘/Ctrl+Shift+Enter</kbd>) compiles and runs every sample and your own cases with the local runner (C++17, AddressSanitizer/UBSan): pass/fail per case, your output beside the expected, crash lines, time limits. *Submit to Claude* (<kbd>⌘/Ctrl+Enter</kbd>) asks for a review that teaches slowly; its `dsa-review` block is kept under *Reviews*, the mistakes it names join the review notebook (*Revision*), and *Record in study plan* logs the session on that DSA topic.
- **SQL (PostgreSQL)**, *SQL practice*: *⇣ Next task* asks Claude for a schema with rows, one task, stepped hints and the expected result (a hidden `sql-task` exchange), reusing the chat's schema when there is one. Write the query by hand, type a prediction, and *Submit*. A build made with `node build.mjs --firefox --sql-engine` adds *Run* (<kbd>⌘/Ctrl+Shift+Enter</kbd>): the query runs on a real PostgreSQL in your browser (PGlite 0.6.1, WASM, shipped with the extension, no network) against the task's tables, in a transaction that is rolled back, showing the rows or PostgreSQL's exact error and whether the result matches the expected one (the expected grid stays hidden until you submit or peek). The signed 1.11.0 ships without it: a company proxy (Zscaler) refused to upload a package containing the engine to addons.mozilla.org. *Submit to Claude* has Claude judge it as the database and as an interviewer; the `sql-review` verdict and mistakes are kept and join *Revision*.
- **HLD**, *Whiteboard* (and the *System design* notes): one page per design, all kept. Drag components (client, load balancer, service, database, cache, queue, object storage, CDN, external API) or notes, text and zones onto the board, double-click to write on them, drag from a dot to another box for an arrow (label it; *Async* makes it dashed). Pan by dragging the board, zoom with ⌘/Ctrl+wheel or the buttons, Shift+drag to select several, ⌘/Ctrl+D duplicates, ⌘/Ctrl+Z undoes. Nothing grades you: *Discuss with Claude* only puts the design, as text, in the message box. Stored in `ccpBoards`; C++ and SQL work in `ccpDsa` and `ccpSql` (all in backups).

On macOS the local runner lifts Firefox's download quarantine from a program it has just compiled, or Gatekeeper would refuse to run it. PGlite's Emscripten loader evaluates code only to load Postgres extensions, which SQL practice never does; the build replaces those two `eval` calls with an error so the extension stays eval-free.

**Notes** (chat tools → *Notes*): one Markdown note per chat (or any topic), saved as you type. Paste text and it keeps its shape: copy a Claude reply and its headings, lists, code blocks, bold/italic and tables arrive as Markdown (plain text is pasted as it is). Paste a screenshot or photo and it is shrunk to at most 1600 px, stored, and shown as a thumbnail; the note holds a small `![](ccp-img:…)` token for it. *Write* shows the Markdown, *Read* shows it formatted. A note is created when you first type or paste, never just by opening the tab. Autosave waits 600 ms after you stop typing and also saves when you leave the box, switch tabs or close the page; if storage is full it says *Not saved* with a *Retry* button and keeps your text. If another claude.ai tab changes the same note, a *Changed in another tab* bar offers *Load latest* or *Keep mine*. *Delete* asks inside the panel and offers *Undo*. **Download this note .docx** / **Download all notes .docx** (also *Export → All notes .docx*) write a real Word file, built in the browser with no library: a title page with the date range and contents, one *Heading 1* section per note (oldest first, with its date, each on a new page), *Heading 2/3*, real bullet and numbered lists, a *Code* style in a monospace font with shading, quotes, tables, bold/italic/inline code, links, and pictures at most 6 inches wide with their proportions kept. It opens in Word, Pages, Google Docs and LibreOffice. Notes and their pictures are in *Export backup* (pictures make the backup file larger) and merge by note, newest edit winning. Pictures are why the extension asks for `unlimitedStorage`; it adds no other permission.

**Check this page** (extension popup): tests every claude.ai selector and parser the extension relies on against the live page and saves `claude-chat-plus-check.json` to Downloads. Failed checks are listed first, in plain words, above the rest. Use it when something looks wrong after claude.ai changes.

## Download for Firefox (signed, ready to install)

| Your computer | Folder | What is in it |
|---|---|---|
| macOS | [`releases/firefox/mac`](releases/firefox/mac) | the add-on (`.xpi`), the Java-runner installer `install.sh`, `INSTALL.md` |
| Windows | [`releases/firefox/windows`](releases/firefox/windows) | the add-on (`.xpi`), the Java-runner installer `install-windows.bat`, `INSTALL.md` |

The add-on file is the same on both; only the optional local Java runner (▶ Run, Compile, Test) installs differently.
Drag the `.xpi` onto Firefox and click **Add**, then follow `INSTALL.md` for the runner. `node dev/release-firefox.mjs <signed.xpi>` rebuilds both folders from a newly signed build.

## Install (Chrome)

1. `chrome://extensions` → **Developer mode** → **Load unpacked** → choose the `build` folder (or unzip `dist/claude-chat-plus-extension-1.1.0.zip` and choose that folder).
2. Refresh claude.ai.
3. For the compiler: install a JDK 17+, press **Enable local Java runner** in the popup, run `native-host/install.sh` (macOS/Linux) or `install-windows.bat`, restart Chrome. On macOS with Homebrew the installer uses the stable `opt/<formula>` path, so `brew upgrade` does not break it.

Updating: rebuild (or unzip over the folder), press reload on the extension card, refresh claude.ai. Removing the extension deletes its data: export a backup from Progress first.

## Firefox (153 or newer)

1. `node build.mjs --firefox` → `build-firefox/` (same code; background script instead of a service worker, add-on id `claude-chat-plus@ankurdas`). `npx web-ext lint --source-dir build-firefox` passes with 0 errors.
2. **Try it now (temporary):** `about:debugging` → *This Firefox* → *Load Temporary Add-on…* → pick `build-firefox/manifest.json`. Firefox removes temporary add-ons when it restarts, **and their saved data with them**: export a backup from Progress first, or set `extensions.webextensions.keepStorageOnUninstall` and `extensions.webextensions.keepUuidOnUninstall` to `true` in `about:config`.
3. **Keep it (permanent):** release Firefox only installs signed add-ons. Sign it privately (unlisted, not published) with your own addons.mozilla.org API keys: `npx web-ext sign --source-dir build-firefox --channel unlisted --api-key <JWT issuer> --api-secret <JWT secret>`, then *about:addons* → ⚙ → *Install Add-on From File…*.
4. If the toolbar icon says it needs permission, open the popup and press **Allow on claude.ai** (Firefox makes site access opt-in).
5. Java runner: `bash native-host/install.sh` registers it for Firefox too; restart Firefox.

Signed builds (rebuild with `node build.mjs --firefox --dev`, which must reproduce the xpi apart from `META-INF/`):

| Version | Tag | File | SHA-256 |
|---|---|---|---|
| 1.2.0 | `v1.2.0-firefox` | `dist/firefox/claude-chat-plus-firefox-1.2.0.xpi` | `b39f31b4e6c8d3f137eb6df7be2ae262bf1ffc2e7ed5db4c4b7ddfeab2d47fa4` |
| 1.2.1 | `v1.2.1-firefox` | `dist/firefox/claude-chat-plus-firefox-1.2.1.xpi` | `3d523f004777374faf889d52632e5976256819b36d28eb1de126d9bdec04818d` |
| 1.2.2 | `v1.2.2-firefox` | `dist/firefox/claude-chat-plus-firefox-1.2.2.xpi` | `217df8db48a27acc49be7beb98460bbff1baeb4937b6fbd1ca913552895a005d` |
| 1.2.3 | `v1.2.3-firefox` | `dist/firefox/claude-chat-plus-firefox-1.2.3.xpi` | `a48af1fce0588fc618c6dcfe1befbfcfdeda2fd48c6a302c76e82d120000e643` |
| 1.3.0 | `v1.3.0-firefox` | `dist/firefox/claude-chat-plus-firefox-1.3.0.xpi` | `1d3eb9abe3681a5f3c691896c015b5e873a4b5832c44976e08b9842f80882732` |
| 1.4.0 | `v1.4.0-firefox` | `dist/firefox/claude-chat-plus-firefox-1.4.0.xpi` | `fcb8f17e54afa1e6c66191ba4284ffe4ce48a3543588f09efcd8d978232e6320` |
| 1.4.1 | `v1.4.1-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.4.1.xpi` | `73163f27db91ab92f6674c4e099850ee536185492eb6da1f89364345cd117b17` |
| 1.5.0 | `v1.5.0-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.5.0.xpi` | `53e3b21ec74d8d88d6f701b4108ac88f78ef268ea1f307f74d46a98a2780cc23` |
| 1.6.0 | `v1.6.0-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.6.0.xpi` | `63e65f868ae0dbdc6af1d50c7a3afaeb9d6a0b5bf99862fc047f08627c807100` |
| 1.6.2 | `v1.6.2-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.6.2.xpi` | `00260062df6416910097fd7a5ccb30e84c42d54f8f80aee1ce1eaffcf162942d` |
| 1.6.3 | `v1.6.3-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.6.3.xpi` | `f09e529a44493352d947c6730f4ecd66d7b0926ece762b99963e714722b10584` |
| 1.7.0 | `v1.7.0-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.7.0.xpi` | `d148563c5e03304242177b9630eaced8524b120ed3e55ed7f9894b044c5566d6` |
| 1.7.1 | `v1.7.1-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.7.1.xpi` | `ff69836039508a3de40982284be31272c9b2374ef847c771c50a8e5b63186589` |
| 1.7.2 | `v1.7.2-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.7.2.xpi` | `7cb9b71046c2812a9167d1fe0e6a031927be818c56b928d2124ebe44910994f3` |
| 1.8.0 | — | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.8.0.xpi` | `8589fc65b85e2cc2a267e0ecdffbefbac7f3254aceb98365a9acd045add3eb6a` |
| 1.8.1 | — | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.8.1.xpi` | `ab57a735d0c29181692b25e2cee3b0075583ef5ef6640bd1fa694052f835e7c9` |
| 1.8.2 | — | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.8.2.xpi` | `e90cd15143157611595f755a402a11bd4a383ab0414edd1bc3edfb9c924de383` |
| 1.8.3 | — | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.8.3.xpi` | `b1dc108096f78addaef778cef3967d22642d8d60bd8339913141412a377b0dcd` |
| 1.9.0 | — | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.9.0.xpi` | `9cec32fc24d271f4e5865e4617a38c6d09249892f8abc576ecea702e42e1449c` |
| 1.9.1 | `v1.9.1-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.9.1.xpi` | `26898980ce0df395b6606fee281e38c004cbe3f6eef52abad694b8353bffe289` |
| 1.9.2 | `v1.9.2-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.9.2.xpi` | `96183c351024f85047005e2c20c8ac31ed472ea720628151a5869249a01eb785` |
| 1.9.3 | `v1.9.3-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.9.3.xpi` | `db9e4ef62a6559f62e793bd5706fde77eee6a2b0377dad98984f24be9f047924` |
| 1.10.0 | `v1.10.0-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.10.0.xpi` | `1f25c518810bb7d48023b6ed3fa57d8051f4c3af092f4e99509c068ee27a277e` |
| 1.10.1 | `v1.10.1-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.10.1.xpi` | `23d203f66221851b58b21a5a4e716989cdca75a84cef8ec4a2469cbacf0d8a59` |
| 1.11.0 | `v1.11.0-firefox` | `releases/firefox/{mac,windows}/claude-chat-plus-firefox-1.11.0.xpi` | `3871bcc52a54f5fd3971682cea62d9a5c3f1d6500118c35de4e9b64a21c64365` |

## Keyboard

| Key | Action |
|---|---|
| Alt+Shift+W | Open / close the workspace |
| Alt+Shift+O | Chat tools panel |
| Alt+Shift+L | Study plan (Plan tab) |
| Alt+Shift+P | Palette: every action (with its shortcut) and saved prompts |
| Alt+Shift+D | Switch lesson ⇄ doubts chat |
| Alt+Shift+F | Focus mode (hide Claude's sidebar) |
| Alt+Shift+= / Alt+Shift+- | Text size up / down by 1px |
| Alt+Shift+[ / Alt+Shift+] | Line width one step narrower / wider: Narrow (760px), Medium (900px), Wide (1100px), Full |
| Ctrl/⌘+Enter | Submit solution / send answers |
| Ctrl/⌘+S | Save the workspace |
| Ctrl/⌘+Shift+K | Ask Claude about the selected code or output (workspace) |
| Alt+Shift+A | Move into the popup for the selected chat text (Ask, Explain, Save, lenses) |
| ← → Home End | Move between tabs in the chat tools panel and its views |

## Data and privacy

Everything stays in this browser (`chrome.storage.local`); the extension makes no network requests of its own. Keys: `prefs`, `draft:*` (projects, files, notes, diagrams, attempts, interview history, collected-file sync state), `mistakes`, `chatPrefs`, `quiz:*`, `ccpEvidence`, `ccpMarks`, `ccpActivity`, `ccpQuizzes`, `ccpBadges`, `ccpResults`, `ccpPendingQuiz`, `ccpSeenMsgs`, `ccpPrompts`, `ccpBookmarks`, `ccpDoubtLinks`, `ccpKit`, `ccpRound`, `ccpPlan`, `ccpNotes` (the notes list), one `ccpNote:<id>` per note's text and one `ccpNoteImg:<id>` per pasted picture. Text reaches Claude only through its own message box when you press a send/insert action. The Java runner compiles and runs code on your computer in a temporary folder (not a sandbox: it runs with your permissions, like any IDE).

Safety rails around running code:
- Code only runs from your own click or key press. A script in the claude.ai page that "presses" Run, Test or Submit gets an error instead (compiling, which runs nothing, is not gated).
- ▶ Run on a chat block that can start programs, write or delete files, use the network or load native code says so and waits for *Run it anyway*.
- The runner only starts Java class names (never JVM options), kills a program at its timeout even if it never reads its input, keeps each reply under the browser's 1 MB limit, and cleans up its temporary folder even when the browser stops it.
- A doubt is only typed into that lesson's doubts chat; a window you have since used for another chat is left alone.
- The "Check this page" report describes the page's structure, never your conversation's text.

## Build and test

```
npm install
npm run check                # everything below that needs no browser: lint, typecheck, unit tests, both builds
npm run lint                 # ESLint 10 (flat config) over every hand-written file
npm run typecheck            # TypeScript checkJs over src/ (JSDoc types; src/core/content.js excluded)
npm test                     # unit tests (concepts, grading parser, XP/streaks, collector, snippets, kit, plan, drills, drills from Claude, run safety, runner protocol with a real JDK; every drill's reference answer is compiled and run)
node build.mjs               # build/ (production)   --test: build-test/ with nativeMessaging granted   --dev: unminified   --firefox
CCP_EXTRA_HOST_DIR="$PWD/.dev/e2e-profile/NativeMessagingHosts" bash native-host/install.sh
NODE_PATH=<folder containing playwright> npm run test:e2e     # end-to-end, headed (run.mjs + features.mjs + drills.mjs)
```

`src/core/content.js` is the vendored 1.0.1 bundle: change it only through a numbered `dev/patches/NN_*.py` script (exact-match anchors, applied once), so every change to it stays reviewable.

The end-to-end suite loads the test build into Playwright's Chromium, serves `test/e2e/fixture.html` (a claude.ai-shaped chat) at real `https://claude.ai/...` addresses (the real site is made unreachable for that browser) and uses the real Java runner. It covers the popup self-check, outline/bookmarks/export/palette, full-width gutter, reading styles, answer cards, grading → results card → correction, concept map and progress header, the doubts window flow, ▶ Run, workspace run with input, collecting classes into a runnable project, the interview kit, and the Progress view. `test/e2e/shots.mjs` captures the design tabs in every layout.

## Source layout

```
src/core/content.js        the 1.0.1 workspace + chat reading tools, de-bundled into an editable module
                           (the original src/ tree was not available); changed only through dev/patches/*.py
src/core/popup.js, service-worker.js
src/background/            doubts.js (lesson ⇄ doubts-chat links), helper.js (code-helper chat), common.js (queued link store, retried handover)
src/prep/                  pure, unit-tested logic: concepts, progress (XP), collect, kit, plan, interviews, run safety, doubt-message,
                           notes (model, autosave), note-format (Markdown parser), docx + zip (the .docx writer)
src/tools/                 page features: tools panel, concepts view, results card, doubts, learn (evidence),
                           runblock + snippet (▶ Run), self-check, markdown export, prompts, interview view
static/                    manifest, popup html/css
native-host/               JavaRunnerHost.java (compile/run/test/cases) + installers
test/unit, test/e2e        node --test suites; Playwright suite + fixture
original-1.0.1/            the shipped 1.0.1 build, untouched
```

## Limitations

- claude.ai changes its page often. Selectors live in `src/tools/page.js` and the core; **Check this page** shows what broke.
- Reading Claude's grading is best effort (it is asked to grade as `1. ✅ …`); a wrong read is one click to correct on the results card.
- Concept tagging is keyword-based (40 concepts); it is right most of the time and visible everywhere, so you can tick a status yourself.
- The doubts chat is a second claude.ai window, not an embedded panel: claude.ai cannot be framed inside another page.
- No JUnit or external libraries; tests are `*Test` classes with `main`, run with assertions on.

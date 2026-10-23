# Claude Chat Plus: Java, DSA, LLD & System Design Workspace

A Chrome extension (Manifest V3) that turns claude.ai into an interview-prep IDE with chat power tools.
**Claude teaches** (explanations, hints, reviews, feedback). **The extension handles** the editor, compiling and running on your computer, diagrams, saving, and your learning records.

- **Code:** multi-file Java editor (CodeMirror 6) with tabs per file, autocomplete, snippets, find & replace, folding, multiple cursors, and a diff against the starter code.
- **Compile, run, test, locally:** real `javac` diagnostics underlined in the editor, program output, stdin, time limits, stack-trace links, and `*Test` classes. Runs through a small helper on *your* computer; nothing is uploaded.
- **Exercise panel:** title, goal, requirements, constraints, expected output, milestones and hints, detected from the lesson and always editable. Import one block or all lesson files.
- **LLD:** 15 guided design sections plus a UML class diagram from simple text, or generated from your Java code.
- **System design (HLD):** 15 sections plus an architecture diagram (clients, services, DBs, caches, queues).
- **Practice modes:** Guided, Independent, Revision (fresh re-attempt, earlier attempts kept), Interview (timer + interview-style evaluation).
- **Mistake notebook:** save mistakes in your own words; they come back on a spaced-repetition schedule (1, 2, 4, 8, 16, 32 days).
- **Progress:** exercises, your level next to the real evidence (compiles, tests, hints), recurring mistakes, suggested next step, export/import backups.
- **DSA test cases (new in 1.1):** a Cases tab next to Problems/Output/Tests. Each case is stdin plus the expected stdout; **✓ Cases** compiles once and runs them all on your JDK, with a verdict per case (passed, wrong answer with the first differing line, runtime error, time limit). Five compare modes (trailing spaces, all whitespace, any line order, numbers ±1e-6, exact). Examples are imported from the problem automatically; **Ask Claude for edge cases** gets more in a format the importer reads back.
- **DSA patterns (new):** tag a problem with one of 18 patterns (two pointers, sliding window, DP, graphs…; guessed from the lesson). Progress shows strength per pattern from real evidence (all cases passing, without hints, recency) and picks what to practise next, with a one-click "ask Claude for a <pattern> problem".
- **Mock interview history (new):** every finished Interview-mode session is recorded (time used vs limit, cases passed, hints) and you rate yourself after Claude's review; Progress shows averages and the trend.
- **Chat tools (new):** ☰ button or <kbd>Alt+Shift+O</kbd>: **Outline** of the whole chat (every question, answer headings, jump to any of them, search inside the chat with highlights), **Bookmarks** across chats with notes, **Export** (Markdown copy/download with headings, lists, tables and fenced code kept; all code blocks; JSON). **Prompt library** with a palette on <kbd>Alt+Shift+P</kbd>: 12 learning prompts (hint-not-answer, senior review, complexity, dry-run, mock DSA/LLD/HLD rounds, quiz…), your own prompts, and placeholders `{{selection}}`, `{{code}}` (the open workspace file) and `{{input}}` (asked when you insert).
- **Chat reading tools** (from earlier versions): full-width reading, high-contrast themes, reading fonts, better code blocks, answer cards for Claude's quizzes, quick replies, ask-about-a-line.

---

## 1. Install the extension

1. Unzip `claude-chat-plus-extension.zip` to a folder you'll keep (for example `Documents\claude-chat-plus`).
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder (the one containing `manifest.json`).
4. Pin the extension (puzzle icon → pin).
5. Refresh claude.ai. A **`</> Open Code Workspace`** button appears bottom right.

The extension ID is always `banepaheiakfaefehjmbnmjefnodnfmb` (fixed by the manifest key), so the runner below keeps working across updates.

**Updating:** unzip the new version over the same folder, then press the reload icon on the extension card in `chrome://extensions` and refresh claude.ai. Your work is kept. Don't use **Remove**: that deletes all saved data. (Export a backup from Progress first if unsure.)

## 2. Install the local Java runner (for Compile / Run / Test)

The editor, design tools, review and progress work without it. Compiling needs a **JDK 17 or newer** (`javac -version` must work in a terminal; Eclipse Temurin is a good free choice).

1. Click the extension icon → **Enable local Java runner** → allow. (Chrome asks once for "Communicate with cooperating native applications".)
2. Run the installer from the `native-host` folder inside the extension folder you loaded:
   - **Windows:** double-click `install-windows.bat`. No admin rights needed. It installs to `%LOCALAPPDATA%\ClaudeChatPlus\JavaRunner` and registers the runner for Chrome and Edge (current user only).
   - **macOS:** install a JDK if needed (`brew install --cask temurin`, or the .pkg from adoptium.net). Open **Terminal**, type `bash ` (with a space), drag `install.sh` from the extension's `native-host` folder into the window, and press Return.
   - **Linux:** `bash native-host/install.sh`.
3. **Restart Chrome** completely.
4. Popup → **Check connection** should say *Ready: Java 21 with compiler* (your version).

Uninstall: `uninstall-windows.bat`, or `bash native-host/install.sh --uninstall`.

If something is wrong, the workspace shows a setup card with the exact problem (not enabled, not installed, Chrome not restarted, no compiler) and a **Check again** button. It never pretends code compiled.

## If nothing appears on claude.ai

Click the extension icon. The **On this tab** line says what's wrong and offers the fix:

- **"Chrome is blocking this extension on claude.ai"** → press **Allow on claude.ai** (or right-click the icon → *This can read and change site data* → *On claude.ai*), then refresh.
- **"Not running on this tab yet"** → press **Refresh this tab**. Needed once after installing or updating.
- **"Running (v1.0.1)"** but no button → the page console (View → Developer → JavaScript Console) shows a `[Claude Chat Plus]` message; send it to me.

Also check on `chrome://extensions` that the card is switched on, shows no red **Errors** button, and that you loaded the folder that contains `manifest.json` (not the zip, and not a parent folder). Chrome 110 or newer is required. On a work Mac, an administrator policy can block extensions on some sites.

## 3. The ideal learning workflow

1. **Ask Claude for a lesson or problem.** For example: *"Teach me interfaces vs abstract classes, then give me an exercise with starter code"*, or *"Give me the Parking Lot LLD problem. Don't give a solution."*
2. **Open the workspace.** A banner offers it when Claude posts an exercise. The starter code becomes your first file; the Exercise panel fills in the title, requirements and expected output (edit anything).
   - Several files in the lesson? **Exercise → Import all N files**.
   - Any code block: **Use…** asks whether it becomes a new exercise, a new file, a read-only reference, or replaces the open file. Nothing is replaced silently.
3. **Work in small steps.** Add milestones and tick them off. **Compile** often; click a problem to jump to it. **▶ Run** with input if the program reads `System.in`.
4. **Stuck on an error?** Under each compiler error: *Explain simply · Why it happens · Smallest fix · Just a hint · Teach the concept*. The real message and the surrounding lines go to Claude. Prefer **Just a hint** to keep it your own work.
5. **Write a test.** Tests tab → *Insert a test class template* (a `…Test` class with a `main` and `check(...)`). **Test** runs every `*Test` class with assertions on.
6. **Submit to Claude** (Ctrl+Enter). The message contains all files and the *real* latest compile/test results (only if they match the current code). By default it's placed in Claude's box for you to read and send; turn on *Press Send automatically* if you prefer.
   - Smaller questions: **▾ → Current file / Selected code / Ask about this method**.
7. **For LLD problems,** before coding: LLD design tab → fill *Requirements → Clarifying questions → Entities → Relationships → …*; draw or **Generate from code**; **Send design for review**. Use the **Design** layout to see design and code side by side.
8. **For system design,** the System design tab: requirements, capacity estimates, APIs, data model, architecture diagram, caching, queues, scaling, consistency, failures, bottlenecks. **Send design for review**.
9. **Record mistakes.** *Save as mistake* on any error, or **Review → + Add mistake**: what you did, why it was wrong, the correct principle, a practice question.
10. **Review daily.** The badge shows how many are due. Recall the principle *before* opening the answer, then **I remembered / Easy / I forgot**. **Quiz me in chat** asks Claude for a fresh question.
11. **Prove it later.** Switch the exercise to **Revision** (fresh attempt from the starter; earlier attempts are kept) or **Interview** (timer, no hints, then *Finish & get review*). Set your level in Progress; it shows the evidence next to it and warns when the level is ahead of the evidence.

## 4. Workspace reference

| Area | What it does |
|---|---|
| Header | Title (● = unsaved), save status, practice mode, layouts **Chat · Split · Focus · Design**, settings |
| Code | Files (+ new, rename, delete; warnings when a file name doesn't match its public class, with a one-click fix), editor, Compile / ▶ Run / class picker / Test / Input, Compare, Snippets, status chip, Submit |
| Bottom panel | Problems (javac), Output (stdout, stderr, exit code, time, stack-frame links), Tests (pass/fail per class), Cases (stdin → expected stdout, verdict and diff per case, compare mode, import, ask for edge cases, ask why a case fails) |
| Exercise | Title, track (Java/DSA/LLD/HLD), topic, DSA pattern, level, goal, requirements, constraints, expected behaviour, milestones, hints (reveal one at a time; counted as evidence), lesson code blocks |
| LLD design | Sections: requirements, clarifying questions, functional and non-functional requirements, actors and use cases, entities, responsibilities, relationships, interfaces, enums and state transitions, method signatures, implementation plan, tests and edge cases, trade-offs, extensions; class diagram |
| System design | Sections: requirements, capacity estimates, APIs, data model, architecture, component responsibilities, request flows, caching, queues, scaling (LB, replication, partitioning), consistency vs availability, failure handling, observability, security, bottlenecks; architecture diagram |
| Review | Mistake notebook with spaced repetition and filters |
| Progress | Stats, next step, recurring mistake types, DSA pattern strength + practise next, mock-interview history with self-rating, all exercises with level and evidence, backup/restore, reset |
| Chat tools (☰) | Outline + search, Prompts (library, editor, palette), Bookmarks (all chats, notes), Export (Markdown, code, JSON) |

**Diagram syntax.** Class diagram:

```
abstract Vehicle {
  - plate: String
  + plate(): String
}
interface Payable
class Bike
Bike --|> Vehicle          extends
Card ..|> Payable          implements
Lot "1" *-- "many" Floor   composition (owns)
Lot o-- Gate               aggregation (has)
Spot --> Vehicle : holds   association
Lot ..> FeeStrategy        dependency
```

Architecture: `Client -> Load Balancer -> API : HTTPS`, `API -> Redis [cache], Orders DB [db]`, `A <-> B`. Types: `db cache queue lb service client storage cdn external`.

## 5. Keyboard

| Key | Action |
|---|---|
| Alt+Shift+W | Open / close the workspace (change at `chrome://extensions/shortcuts`) |
| Ctrl+Enter | Submit solution to Claude |
| Ctrl+S | Save now (it also autosaves) |
| Ctrl+F / Ctrl+Shift+F | Find / find & replace |
| Ctrl+Shift+P | Insert a Java snippet (each shows the C++ equivalent) |
| Ctrl+Space | Autocomplete (snippets by prefix: `psvm`, `sout`, `map`, `strategy`, `lock`, `test`…) |
| Alt+drag | Rectangular selection; Ctrl+click adds cursors |
| Esc | Close a dialog or menu; leave a full-window layout |
| Alt+Shift+F | Chat focus mode (hides Claude's sidebar) |
| Alt+Shift+O | Chat tools panel (outline, prompts, bookmarks, export) |
| Alt+Shift+P | Prompt palette: type to search, Enter adds to the message box, Ctrl/⌘+Enter adds and sends, Esc closes |

## 6. Data and privacy

- Everything is stored **only in this browser** (`chrome.storage.local`): `prefs`, `draft:<conversation>:<exercise>` (files, notes, diagrams, attempts, stats, test cases and their last results, interview history), `mistakes`, `chatPrefs`, `chatStatus`, `quiz:*`, `ccpPrompts`, `ccpBookmarks`.
- The extension makes **no network requests** and has no analytics. Text reaches Claude only when you press a send/submit action, and by default you still press Send yourself.
- Code is compiled and run **on your computer** by the runner, in a temporary folder that is deleted afterwards. Limits: 60 files, 2 MB source, 64 KB output per stream, 2–30 s time limit (default 10 s); for test cases: 50 cases, 12 KB output per stream per case, 120 s for all cases together.
- **Backups:** Progress → *Export backup* (JSON). *Import backup* can merge or replace. *Reset progress* / *Delete everything* require typing `DELETE`.
- Removing the extension deletes its data. The runner keeps nothing.

**What the runner is (and isn't).** Your programs run as normal Java processes with your user's permissions, exactly like running `java` in a terminal; it's not a sandbox. Only run code you understand. It is not started from inside the browser's privileged context: Chrome starts the runner only for this extension's ID, per request, and it exits after answering.

## 7. Permissions

| Permission | Why |
|---|---|
| `storage` | Saves your work and settings locally |
| `https://claude.ai/*` | Runs only on claude.ai |
| `nativeMessaging` (optional) | Asked for only when you press *Enable local Java runner*; lets the extension talk to the runner you installed |

## 8. Architecture

```
claude.ai page
 ├─ content.js (Shadow DOM, isolated from Claude's CSS/JS)
 │   ├─ workspace.js      shell: project, autosave, layouts, tabs, sending to Claude
 │   ├─ studio/*.js       views: code, exercise, design (LLD/HLD), review, progress; dialogs
 │   ├─ studio/project.js multi-file model + Java helpers (pure, unit-tested)
 │   ├─ studio/prompts.js every message sent to Claude (pure, unit-tested)
 │   ├─ studio/diagram*.js diagram parsing, layout and SVG
 │   ├─ studio/srs.js     spaced repetition
 │   └─ chat/*.js         reading and quiz enhancements
 ├─ service-worker.js     relays runner requests; keyboard command
 └─ popup                 settings, runner enable/check
        │ chrome.runtime.sendNativeMessage (stdio JSON)
        ▼
JavaRunnerHost.java  (your computer) javax.tools compile → java -ea run → JSON results
```

Key decisions:

- **CodeMirror 6, bundled** (no CDN, no workers, no `eval`; works under claude.ai's CSP). One editor state per file keeps undo history per file.
- **Native messaging + your JDK** instead of a cloud compiler: private, offline, real diagnostics, and no untrusted code in the extension. JUnit isn't bundled; tests are plain `*Test` classes with `main`, run with `-ea`.
- **Projects keyed by conversation + starter hash**, versioned (`v: 2`) with automatic migration of older single-file drafts.
- **Honesty rules in code:** results are attached to a submission only if their code hash matches the current files; "Sent" is shown only after the Send button was actually pressed; missing message box → clear error, nothing claimed.
- **No silent overwrites:** importing, generating diagrams, examples and revision attempts all ask, and keep the previous version.

## 9. Limitations

- **Live claude.ai not re-verified for this version.** Tests run against a local page that mimics claude.ai's structure. If Claude changes its page, the message-box or code-block detection in `src/content/claude-dom.js` may need adjusting.
- **Windows installer not executed in testing** (no Windows machine available). It was reviewed by hand; the Linux/macOS installer and the full runner chain were tested in Chromium.
- **Runtime permission prompt not automated:** the test build grants `nativeMessaging` up front; the production build asks via the popup.
- No JUnit, Maven/Gradle or external libraries: standard library only.
- No minimap; very large files (thousands of lines) work but the explorer has no folders.
- The runner is not a security sandbox (see Privacy).
- Diagrams are auto-laid-out; you can't drag boxes. Copy the text to keep variants.
- Data is per browser profile; use Export/Import to move it.

## 10. Testing

```
npm install
npm test                              # unit tests: test cases, patterns, real Java runner protocol
node build.mjs --test                 # build-test/: nativeMessaging granted up front
CCP_EXTRA_HOST_DIR="$PWD/.dev/e2e-profile/NativeMessagingHosts" bash native-host/install.sh
NODE_PATH=<folder containing playwright> node test/e2e/run.mjs
```

The end-to-end suite loads the test build into Playwright's Chromium and serves `test/e2e/fixture.html` (a page shaped like a claude.ai chat) at real `https://claude.ai/...` addresses, so the content script injects exactly as it does live. It covers: no launcher on the sign-in page; outline, search and bookmarks; Markdown export (headings, nested lists, tables, fenced Java); the prompt palette (insert, `{{input}}`, send); lesson detection importing sample cases; the real runner failing the starter code with a diff and passing a correct solution; and the new Progress sections. It runs headed (headless Chromium hangs with extensions in some macOS sandboxes).

## 11. Building

```
node build.mjs          # build/       production (claude.ai only, nativeMessaging optional)
node build.mjs --test   # build-test/  nativeMessaging pre-granted for the e2e suite
node build.mjs --dev    # build/       not minified, for debugging
```

The build fails if any bundle contains `eval`/`new Function`, or is not valid UTF-8 (Chrome refuses to load such a content script).

## 12. Project layout

```
static/manifest.json, popup.html, popup.css
build.mjs                     esbuild bundling + checks
native-host/                  JavaRunnerHost.java (compile/run/test/cases) + installers
src/core/content.js           the 1.0.1 workspace and chat reading tools, de-bundled into an editable
                              ES module (the original src/ tree was not available)
src/core/popup.js, service-worker.js
src/prep/cases.js             test cases: compare modes, verdicts, reading Input/Output from text (pure)
src/prep/patterns.js          DSA patterns, strength, practise-next, interview summaries (pure)
src/tools/                    chat tools: page adapter (all claude.ai selectors), Markdown export,
                              prompt library, panel UI
test/unit/                    node --test
test/e2e/                     Playwright suite + claude.ai-shaped fixture
dev/                          dev browser launcher, CDP helper, the patch scripts that turned 1.0.1 into 1.1
original-1.0.1/               the shipped 1.0.1 build, untouched, for comparison
```

## 13. Changes in 1.1.0

- New: test cases (Cases tab, runner `cases` action), DSA track and patterns, pattern strength in Progress, mock-interview history, chat tools (outline, search, bookmarks, export, prompt library and palette).
- Fixed: the workspace launcher showed on claude.ai's sign-in and other non-chat pages and covered the cookie banner (`:host { all: initial }` overrode the `hidden` attribute).
- Fixed: on macOS with Homebrew's JDK the installer saved the versioned `Cellar/…/<version>/` path, which `brew upgrade` deletes; it now uses the stable `opt/<formula>` link.
- Submissions and interview reviews include the case results when they match the current code.

# Claude Chat Plus: Java, LLD & System Design Workspace

A Chrome extension (Manifest V3) that turns claude.ai into a learning IDE.
**Claude teaches** (explanations, hints, reviews, feedback). **The extension handles** the editor, compiling and running on your computer, diagrams, saving, and your learning records.

- **Code:** multi-file Java editor (CodeMirror 6) with tabs per file, autocomplete, snippets, find & replace, folding, multiple cursors, and a diff against the starter code.
- **Compile, run, test, locally:** real `javac` diagnostics underlined in the editor, program output, stdin, time limits, stack-trace links, and `*Test` classes. Runs through a small helper on *your* computer; nothing is uploaded.
- **Exercise panel:** title, goal, requirements, constraints, expected output, milestones and hints, detected from the lesson and always editable. Import one block or all lesson files.
- **LLD:** 15 guided design sections plus a UML class diagram from simple text, or generated from your Java code.
- **System design (HLD):** 15 sections plus an architecture diagram (clients, services, DBs, caches, queues).
- **Practice modes:** Guided, Independent, Revision (fresh re-attempt, earlier attempts kept), Interview (timer + interview-style evaluation).
- **Mistake notebook:** save mistakes in your own words; they come back on a spaced-repetition schedule (1, 2, 4, 8, 16, 32 days).
- **Progress:** exercises, your level next to the real evidence (compiles, tests, hints), recurring mistakes, suggested next step, export/import backups.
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
| Bottom panel | Problems (javac), Output (stdout, stderr, exit code, time, stack-frame links), Tests (pass/fail per class) |
| Exercise | Title, track (Java/LLD/HLD), topic, level, goal, requirements, constraints, expected behaviour, milestones, hints (reveal one at a time; counted as evidence), lesson code blocks |
| LLD design | Sections: requirements, clarifying questions, functional and non-functional requirements, actors and use cases, entities, responsibilities, relationships, interfaces, enums and state transitions, method signatures, implementation plan, tests and edge cases, trade-offs, extensions; class diagram |
| System design | Sections: requirements, capacity estimates, APIs, data model, architecture, component responsibilities, request flows, caching, queues, scaling (LB, replication, partitioning), consistency vs availability, failure handling, observability, security, bottlenecks; architecture diagram |
| Review | Mistake notebook with spaced repetition and filters |
| Progress | Stats, next step, recurring mistake types, all exercises with level and evidence, backup/restore, reset |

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

## 6. Data and privacy

- Everything is stored **only in this browser** (`chrome.storage.local`): `prefs`, `draft:<conversation>:<exercise>` (files, notes, diagrams, attempts, stats), `mistakes`, `chatPrefs`, `chatStatus`, `quiz:*`.
- The extension makes **no network requests** and has no analytics. Text reaches Claude only when you press a send/submit action, and by default you still press Send yourself.
- Code is compiled and run **on your computer** by the runner, in a temporary folder that is deleted afterwards. Limits: 60 files, 2 MB source, 64 KB output per stream, 2–30 s time limit (default 10 s).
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
npm test            # unit tests + end-to-end suite
npm run test:unit   # 39 tests: project model, Java helpers, prompts, diagrams, SRS, runner protocol
npm run test:e2e    # 176 checks in real Chromium with the real runner installed for the test profile
```

On Linux without a display, wrap the e2e suite: `xvfb-run -a npm run test:e2e`. Set `CHROME=/path/to/chrome` if Chromium isn't at the default Playwright path.

The end-to-end suite covers: injection and re-render safety; editor typing, auto-indent, autocomplete, search, snippets, compare; file create/rename/delete with validation and the name-mismatch fix; autosave and restore after reload; real compile errors with lint marks, jump-to-line, error help prompts and saving mistakes; run with output, stdin, exceptions with stack links, timeouts and several mains; passing and failing tests; every submit kind, the duplicate guard, review vs auto-send, and the missing-message-box error; all layouts and Esc; exercise detection, milestones, hints in Independent mode, block import as reference/file; multi-file import; LLD generation, SVG, syntax errors and review; HLD; interview and revision modes; the review queue; progress evidence warnings, export, import and reset confirmation; narrow screens; the runner-missing setup card and recovery; popup runner status and the keyboard command; and the chat reading tools.

## 11. Building

```
npm run build       # build/       production (claude.ai only, nativeMessaging optional)
npm run build:test  # build-test/  also matches the local test page; nativeMessaging pre-granted
```

The build fails if any bundle contains `eval` or `new Function`.

## 12. Project layout

```
manifest.json                 MV3 manifest (key → stable extension ID)
build.mjs                     esbuild bundling
native-host/                  JavaRunnerHost.java + installers (Windows, macOS/Linux)
src/background/               service worker (runner relay, keyboard command)
src/popup/                    settings popup (chat settings, runner status)
src/content/index.js          entry
src/content/workspace.js      workspace shell
src/content/editor.js         CodeMirror editor, viewer, compare view
src/content/storage.js        local storage, backup, reset
src/content/claude-dom.js     claude.ai integration (message box, code blocks)
src/content/studio/           views and pure logic (see Architecture)
src/content/chat/             chat reading tools
test/unit/                    node --test unit tests (incl. real runner protocol tests)
test/e2e.mjs, test/fixture/   end-to-end suite and claude.ai-like page
```

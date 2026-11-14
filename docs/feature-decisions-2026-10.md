# Feature decisions, October 2026 (v1.2.0)

Research: about 30 web searches and 110 repos seen. Ten READMEs were opened and read: voyager-crew/voyager (GPL-3.0, ideas only), she-llac/claude-counter (MIT), Gary131/claude-bookmarks, Css-Stylus-Styles/ClaudeChat-Gruvbox-Dark (Apache-2.0), itsmartashub/GPThemes, bujue3709/GPT-Conversation-Toolkit (MIT), danny-avila/LibreChat (MIT), open-webui/open-webui, HKUDS/DeepTutor (Apache-2.0) and imurtazahassan/SideThread (MIT). No code was copied; only ideas were taken.

Each feature was tested against four questions:

1. Does it help with learning Java, LLD or system design?
2. Does it work with page DOM/CSS alone, with no network and no API key?
3. Is it already covered?
4. How fragile is it against claude.ai changes?

| Feature (source) | Decision | Why |
|---|---|---|
| Cowork / Claude Code pages treated as conversations | **Built** | The live report from 27-Oct showed the workspace hidden, the tools off and every session sharing one draft. |
| Tool-activity rows left out of export | **Built** | They leaked into Markdown on Cowork. |
| Inline ask on your own code, answered in the workspace (user request, 28-Oct) | **Built** | This is the core learning loop. It uses a separate helper chat, so the lesson chat stays clean. |
| Learning lenses on a selection (SideThread quick-action chips) | **Built** | Java example, LLD angle, interview question, common mistake, simpler. It reuses the doubts chat. |
| Save a passage with a note (claude-bookmarks) | **Built** | Revision material at passage level, not message level. It reuses the bookmark store. |
| Study notes and Anki export (chatGPT-to-Anki, DeepTutor flash cards) | **Built** | Spaced repetition outside the browser. It needs no AnkiConnect or network. |
| Page palettes, accent colour, code font (GPThemes, Gruvbox, I-Look2, Dracula) | **Built** | Look and feel. Every palette passes a WCAG contrast unit test. |
| Timeline rail (Voyager, Toolkit) | Later | Useful in long lessons. The outline already covers navigation. |
| Fold long messages (thread-collapse) | Later | Helps revision of long lessons. It needs care with claude.ai virtualisation. |
| Mastery gate / question bank practice (DeepTutor) | Later | The concept map and "Quiz me on what I missed" cover most of it. |
| Answers-only or selected-turn export (Toolkit) | Later | Small, but low learning value. |
| Token counter, usage bars, cache timer (claude-counter) | **No** | Reads claude.ai's private API, breaks often, and adds no learning value. |
| Chat folders, sidebar colour labels (Voyager, nest-for-claude) | **No** | The sidebar DOM is fragile, and this is organisation, not learning. |
| Cloud sync (Voyager) | **No** | Needs a backend. Export/import backups exist. |
| PNG long-image export (Toolkit) | **No** | Needs a bundled html2canvas. Markdown export is better for notes. |
| Vim keys in the composer (Voyager) | **No** | Not a learning feature. |
| Quote reply, side-thread per selection, outline search, focus mode | Already had | Covered by Quote here, the doubts chat, Outline and Focus mode. |
| Message forking (LibreChat) | **No** | claude.ai has native edit and retry. |

## Unverified on live claude.ai

These items are tested only against the claude.ai-shaped fixture. Run **Check this page** on a real chat and a Cowork page to confirm them.

- **Palettes.** The variable names (`--bg-*`, `--text-*`, `--border-*`) come from the `bg-bg-000/50` class seen in the 27-Oct report and from public userstyles. The new *Page colours applied* check compares the real background behind the text with the palette.
- **Cowork tool rows.** The export now skips `role=button`, `summary`/`details`, short `aria-expanded` blocks and `data-testid*=tool`. The new `lastAnswerTree` field in the report shows Cowork's real structure if any rows still leak.
- **Helper chat in a minimised window.** It relies on claude.ai sending and streaming in a background window. Replies are detected with a MutationObserver, which is not throttled the way timers are. If no reply arrives within 2 minutes, the card says so and offers *Show helper chat*.

// Chat tools styles (Shadow DOM). Follows claude.ai's light/dark page; one accent shared with the workspace.
export const CSS = `
:host {
  all: initial;
  --bg: #fbfaf7; --bg-2: #f2efe8; --bg-3: #e9e5dc; --border: #ddd8cc; --text: #29261f; --muted: #6f6a5f;
  --accent: #c96442; --accent-2: #b35634; --accent-strong: #9f4a2a; --accent-text: #9f4a2a; --focus: #2563eb; --ok: #2f7a43; --warn: #7a5c0e; --error: #b42318;
  --mark: #fde68a; --on-accent: #fff; --sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --shadow: 0 12px 32px rgba(40, 30, 10, .18);
  --sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color-scheme: light;
}
:host([data-theme="dark"]) {
  --bg: #26251f; --bg-2: #2f2d27; --bg-3: #3a3830; --border: #48453c; --text: #ece9e1; --muted: #a8a397;
  --accent-2: #e39a7d; --accent-strong: #f0b48a; --accent-text: #e39a7d; --focus: #7aa7ff; --on-accent: #1d1d1f; --ok: #7fcf8d; --warn: #e7c46b; --error: #f19a9a; --mark: #7a5d12; --shadow: 0 12px 32px rgba(0, 0, 0, .5);
  color-scheme: dark;
}
:host([hidden]) { display: none !important; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
button, input, textarea { font: inherit; color: var(--text); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

.fab {
  position: fixed; right: var(--fab-right, 16px); bottom: var(--fab-bottom, 62px); z-index: 2147483000;
  width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--border);
  background: var(--bg); color: var(--text); font: 600 16px/1 var(--sans); cursor: pointer; box-shadow: var(--shadow);
}
.fab:hover { border-color: var(--accent); }
.fab[aria-expanded="true"] { border-color: var(--accent); color: var(--accent-text); }
:host([data-shift]) .fab { display: none; }

.panel {
  position: fixed; right: 16px; bottom: var(--panel-bottom, calc(var(--fab-bottom, 62px) + 46px)); z-index: 2147483000;
  width: min(440px, calc(100vw - 32px)); max-height: min(72vh, 680px, calc(100vh - var(--fab-bottom, 62px) - 168px), var(--panel-cap, 9999px));
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--bg); color: var(--text); font: 13px/1.45 var(--sans);
  border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow);
}
:host([data-shift]) .panel { right: auto; left: 16px; }
.panel.wide { width: min(640px, calc(100vw - 32px)); max-height: min(84vh, 820px, calc(100vh - var(--fab-bottom, 62px) - 88px), var(--panel-cap, 9999px)); }
.hdr { display: flex; align-items: center; gap: 4px; padding: 4px 6px 0 8px; border-bottom: 1px solid var(--border); }
.tabs { display: flex; gap: 0; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tabs::-webkit-scrollbar { display: none; }
.tabs.fade { mask-image: linear-gradient(to right, #000 calc(100% - 14px), transparent); }
.tab { border: 0; background: none; padding: 8px 6px; cursor: pointer; color: var(--muted); border-bottom: 2px solid transparent; white-space: nowrap; font-size: 12.5px; }
.tab:hover { color: var(--text); }
.tab.active { color: var(--text); border-bottom-color: var(--accent); font-weight: 600; }
.x { border: 0; background: none; cursor: pointer; color: var(--muted); width: 28px; height: 28px; border-radius: 6px; }
.x:hover { background: var(--bg-3); color: var(--text); }
.body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.view { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; padding: var(--sp-2) 10px var(--sp-2); gap: 6px; }
/* basis auto: the panel has no fixed height, so a 0 basis would collapse the list */
.scroll { flex: 1 1 auto; min-height: 0; overflow: auto; margin: 0; padding: 0; }
.bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.spacer { flex: 1; }
.meta { margin: 0; font-size: 11.5px; color: var(--muted); }
.warn { margin: 0; font-size: 12px; color: var(--warn); }
.empty { color: var(--muted); margin: var(--sp-2) 2px; list-style: none; }
.search, .field, .note { width: 100%; padding: 6px 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-2); }
.field { resize: vertical; line-height: 1.45; }
mark { background: var(--mark); color: inherit; border-radius: 2px; }

.btn { display: inline-flex; align-items: center; gap: 4px; padding: 5px 11px; border-radius: 7px; border: 1px solid var(--border); background: var(--bg-2); cursor: pointer; white-space: nowrap; font-size: 12.5px; }
.btn:hover:not(:disabled) { border-color: var(--accent); }
.btn:disabled { opacity: .45; cursor: default; }
.btn.small { padding: 4px 9px; }
.btn.primary { background: var(--accent-2); border-color: var(--accent-2); color: var(--on-accent); font-weight: 600; }
.btn.primary:hover:not(:disabled) { background: var(--accent-strong); border-color: var(--accent-strong); }
.btn.ghost { background: transparent; }
.btn.danger { color: var(--error); }
.icon { flex: none; width: 26px; height: 26px; display: inline-grid; place-items: center; border: 1px solid transparent; border-radius: 6px; background: none; cursor: pointer; color: var(--muted); font-size: 13px; }
.icon:hover { background: var(--bg-3); color: var(--text); }
.icon.on { color: var(--accent-text); }

.outline { list-style: none; }
.turn { padding: 3px 0; border-top: 1px solid var(--border); }
.turn:first-child { border-top: 0; }
.turn-row { display: flex; align-items: flex-start; gap: 4px; }
.who { flex: none; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; padding: 6px 0 0; width: 44px; color: var(--muted); }
.turn.assistant .who { color: var(--accent-text); }
.jump { flex: 1; min-width: 0; text-align: left; border: 0; background: none; cursor: pointer; padding: 4px 6px; border-radius: 6px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.jump:hover { background: var(--bg-2); }
.jump.small { font-size: 12px; color: var(--muted); -webkit-line-clamp: 1; }
.jump.small:hover { color: var(--text); }
.heads { list-style: none; margin: 0 0 2px 48px; padding: 0; }
.heads .lvl3 { padding-left: 12px; }
li.meta { list-style: none; padding: 2px 0 6px; }

.group h3 { margin: 10px 0 4px; font-size: 11.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.group:first-child h3 { margin-top: 0; }
.bm { padding: 4px 0 6px; border-top: 1px solid var(--border); }
.bm .who { width: auto; padding: 0; margin-right: 4px; }
.bm-row { display: flex; align-items: center; gap: 6px; padding-left: 6px; }
.note { padding: 3px 7px; font-size: 12px; background: transparent; border-color: transparent; }
.note:hover, .note:focus { border-color: var(--border); background: var(--bg-2); }
.when { flex: none; font-size: 11px; color: var(--muted); }

.prompt { padding: 6px 0 8px; border-top: 1px solid var(--border); }
.prompt:first-child { border-top: 0; }
.prompt-hdr { display: flex; align-items: center; gap: 6px; }
.prompt-body { margin: 3px 0 0; color: var(--muted); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.editor { display: flex; flex-direction: column; gap: 6px; }
.err { margin: 0; min-height: 1em; color: var(--error); font-size: 12px; }

.acts { display: flex; flex-direction: column; gap: 8px; }
.act { display: grid; grid-template-columns: 150px 1fr; align-items: center; gap: 10px; }
.act .btn { justify-content: center; }
.act span { font-size: 12px; color: var(--muted); min-width: 0; overflow-wrap: anywhere; }
.acts-h { margin: 10px 0 0; font-size: 11.5px; font-weight: 600; letter-spacing: .02em; text-transform: uppercase; color: var(--muted); }
.jump.passage { font-style: italic; -webkit-line-clamp: 3; border-left: 3px solid var(--accent); border-radius: 0 6px 6px 0; }
.jump.passage .who { font-style: normal; }

.toast { font: 12px/1.4 var(--sans); position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); max-width: 90%; padding: 6px 12px; border-radius: 8px; background: var(--text); color: var(--bg); font-size: 12px; box-shadow: var(--shadow); }
.toast.warn { background: var(--warn); color: var(--on-accent); }
.toast.float { position: fixed; top: auto; bottom: 120px; left: 50%; z-index: 2147483003; }
.toast .btn { margin-left: 6px; padding: 2px 8px; color: inherit; background: transparent; border-color: currentColor; }
/* Inside the panel the toast is a status strip under the content: it takes its own space instead of covering
   a tab, a chip or the last row of controls. */
.panel > .toast { position: static; transform: none; max-width: none; margin: 0 8px 8px; flex: none; }

/* interview kit */
.stack { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.problem { border-top: 1px solid var(--border); padding: 4px 0 6px; }
.pname { flex: 1; min-width: 0; font-weight: 600; }
.pfocus { margin: 0 0 0 22px; }
.lvl-chip { font-size: 10.5px; font-weight: 600; padding: 0 6px; border-radius: 999px; border: 1px solid var(--border); color: var(--muted); }
.lvl-chip.hard { color: var(--error); border-color: var(--error); } .lvl-chip.medium { color: var(--warn); border-color: var(--warn); }
.round { padding: 8px 10px; border-radius: 10px; border: 1px solid var(--accent); background: var(--bg-2); }
.phases { margin: 6px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 2px; }
.phase.past { opacity: .55; } .phase.now { color: var(--accent-text); } .phase.now strong::after { content: '  ← now'; font-weight: 600; }
.late { color: var(--error); font-weight: 700; }
.pat { margin: 0; font-size: 12.5px; }
pre.code { margin: 0; padding: 8px 10px; border-radius: 8px; background: var(--bg-3); font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre; overflow: auto; max-height: 260px; }
.est { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
.est label { display: flex; flex-direction: column; gap: 2px; font-size: 11.5px; color: var(--muted); }
.est input { padding: 5px 8px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg-2); font-size: 13px; }
.nums { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.nums td { padding: 4px 6px; border-top: 1px solid var(--border); } .nums td:last-child { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }

/* progress header */
.hud { padding: 8px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg-2); display: flex; flex-direction: column; gap: 6px; }
.hud-row { display: flex; gap: 10px; align-items: center; }
.ring { --p: 0; flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--accent) calc(var(--p) * 1%), var(--bg-3) 0); font-size: 11px; font-weight: 700; }
.ring > span { width: 34px; height: 34px; border-radius: 50%; background: var(--bg-2); display: grid; place-items: center; }
.hud-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.hud-title { font-weight: 700; }
.lvl { display: block; height: 6px; border-radius: 3px; background: var(--bg-3); overflow: hidden; }
.lvl > span { display: block; height: 100%; background: var(--accent); }
.due { align-self: flex-start; border-color: var(--warn); color: var(--warn); }
.badges { display: flex; gap: 4px; flex-wrap: wrap; font-size: 13px; }
.bdg { opacity: .35; cursor: default; } .bdg.on { opacity: 1; }

/* drills */
.drill code, .drill-ask code { font: 12px ui-monospace, Menlo, Consolas, monospace; padding: 0 4px; border-radius: 4px; background: var(--bg-3); }
.code-in { display: block; width: 100%; flex: none; resize: vertical; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-2); font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre; overflow: auto; tab-size: 4; }
.code-in[readonly] { opacity: .8; }
pre.blanks { white-space: pre-wrap; max-height: none; line-height: 2; }
.blank { font: 12px ui-monospace, Menlo, Consolas, monospace; padding: 1px 5px; border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 5px; background: var(--bg); }
.blank.good { border-color: var(--ok); } .blank.wrong { border-color: var(--error); }
.opt { display: flex; gap: 8px; align-items: flex-start; padding: 6px 8px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; }
.opt input { margin-top: 3px; flex: none; }
.drill-res { display: flex; flex-direction: column; gap: 6px; }
.drill-res .ok { margin: 0; color: var(--ok); font-weight: 600; } .drill-res .bad { margin: 0; color: var(--error); font-weight: 600; }
.drill-errs { margin: 0; padding-left: 18px; font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.drill-errs.plain { list-style: none; padding-left: 0; font-family: var(--sans); }
.drill-timer { font-variant-numeric: tabular-nums; font-weight: 600; }
.drill .stack { flex: none; }

/* concepts */
.focus { padding: 8px 10px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
.focus ol { margin: 0; padding-left: 18px; }
.focus .jump { display: inline; padding: 0; -webkit-line-clamp: unset; color: var(--text); font-weight: 600; }
.chips { gap: 4px; }
.chip { border: 1px solid var(--border); background: transparent; border-radius: 999px; padding: 2px 10px; min-height: 26px; font-size: 12px; cursor: pointer; color: var(--muted); }
.chip.on { border-color: var(--accent); color: var(--accent-text); background: var(--bg-2); font-weight: 600; }
.concept { border-top: 1px solid var(--border); padding: 2px 0; }
.concept-row { display: flex; align-items: center; gap: 6px; }
.st-icon { width: 16px; text-align: center; color: var(--muted); }
.st-learned .st-icon { color: var(--ok); } .st-revise .st-icon { color: var(--warn); } .st-learning .st-icon { color: var(--accent-text); }
.concept-name { -webkit-line-clamp: 1; }
.badge-rev { margin-left: 6px; font-size: 10.5px; padding: 0 6px; border-radius: 999px; background: var(--warn); color: #fff; }
.meter { flex: none; width: 54px; height: 6px; border-radius: 3px; background: var(--bg-3); overflow: hidden; }
.meter > span { display: block; height: 100%; background: var(--accent); }
.meter > span.weak { background: var(--error); } .meter > span.strong { background: var(--ok); }
.meter-na { flex: none; width: 54px; text-align: center; color: var(--muted); font-size: 11px; }
.status-sel { flex: none; max-width: 118px; min-height: 26px; font-size: 11.5px; padding: 2px 4px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-2); }
.concept-detail { padding: 2px 0 8px 22px; display: flex; flex-direction: column; gap: 6px; }
.evidence { list-style: none; margin: 0; padding: 0; font-size: 12px; color: var(--muted); }
.evidence li { padding: 1px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ev { font-weight: 600; } .ev-quiz-right { color: var(--ok); } .ev-quiz-wrong, .ev-mistake, .ev-compile, .ev-runtime { color: var(--error); } .ev-doubt { color: var(--warn); }
.toast.error { background: var(--error); color: var(--on-accent); }
/* Dark theme fills are light (warn #e7c46b, error #f19a9a): white text there is ~2:1, dark text ~8-10:1. */
:host([data-theme="dark"]) .toast.warn, :host([data-theme="dark"]) .toast.error, :host([data-theme="dark"]) .badge-rev { color: #1d1d1f; }

/* plan */
.plan .scroll > * { flex: none; }
.pl-path { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.pl-step { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: center; padding: 6px 8px; border: 1px solid var(--border); border-radius: 8px; }
.pl-step .jump { display: flex; align-items: center; gap: 8px; padding: 0; font-weight: 600; color: var(--text); }
.pl-step .meta { grid-column: 1; } .pl-step .lvl { grid-column: 1 / -1; }
.pl-step.cur { border-color: var(--accent); background: var(--bg-2); }
.pl-step.locked .jump, .pl-step.locked .meta { color: var(--muted); }
.pl-num { flex: none; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; border: 1px solid var(--border); }
.pl-step.cur .pl-num { border-color: var(--accent); color: var(--accent-text); }
.pl-q .pname { flex: 1 1 auto; min-width: 0; }
.pl-ladder { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; width: 100%; }
.pl-rung { font-size: 10.5px; text-align: center; padding: 2px 0; border-radius: 4px; background: var(--bg-3); color: var(--muted); }
.pl-rung.on { background: var(--accent); color: var(--bg); font-weight: 600; }
.pl-tablewrap { overflow-x: auto; }
.pl-table { border-collapse: collapse; font-size: 12px; width: 100%; }
.pl-table th, .pl-table td { text-align: left; padding: 3px 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
.pl-table code, .pl-syntax code { font: 11.5px/1.45 ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.pl-diffs, .pl-mistakes { margin: 0; padding-left: 18px; font-size: 12px; }
.pl-mistakes { list-style: none; padding-left: 0; }
.pl-syntax summary, .pl-record summary { cursor: pointer; font-weight: 600; font-size: 12.5px; }
.pl-syntax pre { margin: 6px 0; padding: 6px 8px; border-radius: 6px; background: var(--bg-2); overflow-x: auto; }
.pl-syntax dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; font-size: 12px; }
.pl-syntax dt { color: var(--muted); } .pl-syntax dd { margin: 0; }
.pl-record { width: 100%; box-sizing: border-box; }
.pl-fs { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; width: 100%; }
.pl-fs.pl-row { flex-direction: row; flex-wrap: wrap; gap: 10px; }
.pl-fs legend { padding: 0; font-size: 12px; color: var(--muted); margin-bottom: 2px; }
.pl-check { font-size: 12.5px; display: inline-flex; align-items: center; gap: 4px; }
.pl-ms .pname { flex: 1 1 auto; min-width: 0; }
.search.grow { flex: 1 1 160px; width: auto; }
.jump.inline { display: inline; padding: 0; }
.stack.fill { flex: 1 1 auto; min-height: 0; }
.pl-bar { grid-column: 1 / -1; width: 100%; height: 6px; border: 0; border-radius: 3px; background: var(--bg-3); overflow: hidden; appearance: none; }
.pl-bar::-webkit-progress-bar { background: var(--bg-3); }
.pl-bar::-webkit-progress-value { background: var(--accent); }
.pl-bar::-moz-progress-bar { background: var(--accent); }
.pl-counts { grid-column: 1 / -1; font-variant-numeric: tabular-nums; }
.pl-fs .err { flex: 1 0 100%; }
.pl-foot { justify-content: space-between; }
.pl-preview { flex: 1 1 160px; font-variant-numeric: tabular-nums; }

/* notes */
.n-head { flex-wrap: nowrap; }
.n-title { flex: 1; min-width: 0; padding: 6px 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-2); font-weight: 600; }
.status { display: inline-flex; align-items: center; padding: 1px 10px; border-radius: 999px; border: 1px solid var(--border); color: var(--muted); font-size: 11.5px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
.status.ok { color: var(--ok); border-color: var(--ok); } .status.bad { color: var(--error); border-color: var(--error); } .status.run { color: var(--accent-text); border-color: var(--accent); }
.n-status { flex: none; }
.n-stats { flex: none; font-size: 11.5px; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.n-fail, .n-banner { padding: 5px 8px; border-radius: 8px; font-size: 12px; flex: none; }
.n-fail { border: 1px solid var(--error); } .n-fail .err { flex: 1; min-height: 0; }
.n-banner { border: 1px solid var(--warn); color: var(--warn); }
.n-modes { display: inline-flex; }
.n-modes .btn { border-radius: 0; } .n-modes .btn:first-child { border-radius: 7px 0 0 7px; } .n-modes .btn:last-child { border-radius: 0 7px 7px 0; margin-left: -1px; }
.n-modes .btn[aria-pressed="true"] { background: var(--bg-3); border-color: var(--accent); font-weight: 600; position: relative; }
.n-picker { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 6px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-2); }
.n-list { list-style: none; max-height: 200px; flex: none; }
.n-item { display: flex; flex-direction: column; gap: 1px; width: 100%; }
.n-item[aria-current="true"] { background: var(--bg-3); box-shadow: inset 2px 0 0 var(--accent); }
.n-item-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.n-ta { flex: 1 1 auto; min-height: 160px; font: 13px/1.55 var(--sans); tab-size: 4; }
.n-read { flex: 1 1 auto; min-height: 160px; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; overflow-wrap: anywhere; }
.n-md > :first-child { margin-top: 0; }
.n-md p { margin: 0 0 8px; white-space: pre-wrap; }
.n-md h3, .n-md h4, .n-md h5 { margin: 12px 0 4px; line-height: 1.3; } .n-md h3 { font-size: 16px; } .n-md h4 { font-size: 14.5px; } .n-md h5 { font-size: 13px; }
.n-md ul, .n-md ol { margin: 0 0 8px; padding-left: 22px; }
.n-md blockquote { margin: 0 0 8px; padding: 2px 10px; border-left: 3px solid var(--accent); color: var(--muted); }
.n-md pre.code { max-height: none; margin: 0 0 8px; }
.n-md code { font: 12px ui-monospace, Menlo, Consolas, monospace; padding: 0 4px; border-radius: 4px; background: var(--bg-3); }
.n-md pre.code code { padding: 0; background: none; }
.n-md a { color: var(--accent-text); }
.n-md hr { border: 0; border-top: 1px solid var(--border); }
.n-img { display: block; max-width: 100%; height: auto; min-height: 24px; margin: 4px 0; border-radius: 6px; border: 1px solid var(--border); }
.n-strip { flex: none; display: flex; gap: 8px; overflow-x: auto; padding: 2px 0 4px; }
.n-thumb { margin: 0; flex: none; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
.n-thumb-img { width: 96px; height: 64px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-3); }
.n-foot { flex: none; }

.palette-wrap { position: fixed; inset: 0; z-index: 2147483001; background: rgba(20, 16, 8, .28); display: flex; justify-content: center; align-items: flex-start; padding: 14vh 16px 16px; }
.palette { width: min(620px, 100%); background: var(--bg); color: var(--text); font: 13px/1.45 var(--sans); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow); overflow: hidden; }
.pal-row { display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--border); }
.pal-row .keycap { flex: none; margin-right: 14px; }
.pal-input { flex: 1; min-width: 0; border: 0; padding: 16px 18px; font-size: 16px; background: transparent; outline: none; }
.keycap { display: inline-block; padding: 0 5px; border: 1px solid var(--border); border-radius: 4px; background: transparent; color: var(--muted); font: 11px/1.55 ui-monospace, Menlo, Consolas, monospace; white-space: nowrap; }
.btn .keycap { margin-left: 6px; }
.pal-input:focus-visible { box-shadow: inset 0 0 0 2px var(--focus); }
.pal-list { list-style: none; margin: 0; padding: 6px; max-height: 50vh; overflow: auto; }
.pal-item { display: flex; flex-direction: column; gap: 1px; padding: 7px 10px; border-radius: 8px; cursor: pointer; }
.pal-item span { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pal-item.sel, .pal-item:hover { background: var(--bg-2); }
.pal-item.sel { box-shadow: inset 2px 0 0 var(--accent); }
.pal-act span kbd { padding: 0 4px; border: 1px solid var(--border); border-radius: 4px; font: 11px ui-monospace, Menlo, Consolas, monospace; }
.pal-empty, .pal-preview { padding: 10px; color: var(--muted); white-space: pre-wrap; }
.pal-group { padding: 8px 10px 2px; font-size: 11px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
.pal-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; margin: 0; padding: 7px 14px; border-top: 1px solid var(--border); font-size: 11.5px; color: var(--muted); }
.pal-hint { display: inline-flex; align-items: center; gap: 4px; }
.pal-hint .keycap + .keycap { margin-left: -1px; }
.pal-short { margin-left: auto; }

@media (max-width: 520px) { .act { grid-template-columns: 1fr; gap: 2px; } .panel, .panel.wide { right: 8px; left: 8px; width: auto; max-width: calc(100vw - 16px); } .act > * { min-width: 0; overflow-wrap: anywhere; } .keycap { display: none; } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;

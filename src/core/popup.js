import { PALETTES, CODE_FONTS, READING_FONTS, READING_CLAMPS, LOOK_PRESETS, LOOK_DEFAULTS, CLAUDE_ACCENT, normalizeLook, WIDTH_STEPS, widthStep, widthPrefs } from "../tools/look.js";
import { widthNotice } from "../tools/width.js";
import { copyFor } from "../prep/browser-copy.js";
(() => {
  const c = "chatPrefs",
    h = "chatStatus",
    WS = "ccpWidthState",
    w = {
      "auto-contrast": { label: "High contrast, auto light/dark" },
      "light-contrast": { label: "Light, high contrast" },
      "dark-contrast": { label: "Dark, high contrast" },
      claude: { label: "Claude's own colours" },
    },
    f = READING_FONTS,
    l = {
      enabled: !0,
      theme: "auto-contrast",
      font: "sans",
      fontSize: 17,
      fullWidth: !0,
      lineWidth: 900,
      lineSpacing: 1.7,
      codeFontSize: 14,
      lineNumbers: !0,
      wrapCode: !1,
      focusMode: !1,
      quizzes: !0,
      quickReplies: !0,
      lineQuote: !0,
      tools: !0,
      ...LOOK_DEFAULTS,
    },
    L = READING_CLAMPS,
    I = { theme: Object.keys(w), font: Object.keys(f) },
    _ = [
      "enabled",
      "fullWidth",
      "lineNumbers",
      "wrapCode",
      "focusMode",
      "quizzes",
      "quickReplies",
      "lineQuote",
      "tools",
    ];
  function k(e) {
    const t = { ...l, ...(e && typeof e == "object" ? e : {}) };
    for (const [s, [r, b]] of Object.entries(L)) {
      const S = Number(t[s]);
      t[s] = Number.isFinite(S) ? Math.min(Math.max(S, r), b) : l[s];
    }
    for (const [s, r] of Object.entries(I)) r.includes(t[s]) || (t[s] = l[s]);
    for (const s of _) t[s] = !!t[s];
    return { ...t, ...normalizeLook(t) };
  }
  function C(e, t) {
    if (!e.enabled) return null;
    switch (e.theme) {
      case "auto-contrast":
        return t ? "dark-contrast" : "light-contrast";
      case "light-contrast":
        return t ? null : "light-contrast";
      case "dark-contrast":
        return t ? "dark-contrast" : null;
      default:
        return null;
    }
  }
  async function T() {
    try {
      const e = await chrome.storage.local.get(c);
      return k(e[c]);
    } catch (e) {
      return (
        console.warn("[Claude Chat Plus] Could not read chat preferences:", e),
        { ...l }
      );
    }
  }
  async function y(e) {
    try {
      return (await chrome.storage.local.set({ [c]: k(e) }), !0);
    } catch (t) {
      return (
        console.warn("[Claude Chat Plus] Could not save chat preferences:", t),
        !1
      );
    }
  }
  const v = [
      "enabled",
      "lineNumbers",
      "wrapCode",
      "focusMode",
      "quizzes",
      "quickReplies",
      "lineQuote",
      "tools",
    ],
    x = ["theme", "font", "palette", "codeFont"],
    O = {
      fontSize: (e) => `${e}px`,
      lineWidth: (e) => `${e}px`,
      lineSpacing: (e) => Number(e).toFixed(2),
      codeFontSize: (e) => `${e}px`,
    },
    // Spoken value for each slider (units spelled out); Line width says Full while Full width is on.
    VT = {
      fontSize: (e) => `${e} pixels`,
      lineWidth: (e) => `${e} pixels`,
      lineSpacing: (e) => `${Number(e).toFixed(2)} times the text size`,
      codeFontSize: (e) => `${e} pixels`,
    },
    // Popup controls are looked up by id; their concrete element types vary (input, select, button).
    a = /** @type {(id: string) => any} */ ((e) => document.getElementById(e));
  let n = { ...l },
    u = null,
    m = null;
  function E(e, t) {
    a(e).replaceChildren(
      ...Object.entries(t).map(([r, { label: b }]) => new Option(b, r)),
    );
  }
  function N() {
    const e = f[n.font]?.stack;
    ((a("fontPreview").style.fontFamily = e || ""),
      (a("fontPreview").style.fontStyle = e ? "" : "italic"));
  }
  function p() {
    (v.forEach((e) => {
      a(e).checked = n[e];
    }),
      x.forEach((e) => {
        a(e).value = n[e];
      }),
      Object.entries(O).forEach(([e, t]) => {
        ((a(e).value = n[e]), (a(`${e}Out`).textContent = t(n[e])));
        a(e).setAttribute("aria-valuetext", VT[e](n[e]));
      }),
      sliderFull(),
      document.body.classList.toggle("disabled", !n.enabled),
      N(),
      Z());
  }
  // Line width is a named step; the slider shows only for Custom (chosen here, or a saved width between steps).
  let customWidth = !1;
  const stepNow = () => (customWidth && !n.fullWidth ? "custom" : widthStep(n));
  function sliderFull() {
    a("lookOff").hidden = n.enabled;
    const ws = stepNow();
    document.querySelectorAll('input[name="width"]').forEach((r) => {
      /** @type {HTMLInputElement} */ (r).checked = /** @type {HTMLInputElement} */ (r).value === ws;
    });
    a("lineWidthRow").hidden = ws !== "custom";
  }
  function widthSteps() {
    a("widthSteps").replaceChildren(
      ...[...WIDTH_STEPS, { id: "custom", label: "Custom" }].map((s) => {
        const r = Object.assign(document.createElement("input"), { type: "radio", name: "width", value: s.id, id: `width-${s.id}` });
        r.addEventListener("change", () => {
          const prev = n;
          ((customWidth = s.id === "custom"), (n = { ...n, ...widthPrefs(s.id) }), p(), g(), d(), widthChanged(prev));
        });
        const l = document.createElement("label");
        l.append(r, Object.assign(document.createElement("span"), { textContent: s.label }));
        return l;
      }),
    );
  }
  // Two tabs: the settings used every day, and setup / troubleshooting.
  let tabChosen = !1;
  function showTab(id, byUser = !1) {
    byUser && (tabChosen = !0);
    for (const t of ["look", "setup"]) {
      const on = t === id;
      (a(`tab-${t}`).setAttribute("aria-selected", String(on)), (a(`tab-${t}`).tabIndex = on ? 0 : -1), (a(`panel-${t}`).hidden = !on));
    }
  }
  function tabs() {
    for (const t of ["look", "setup"]) {
      a(`tab-${t}`).addEventListener("click", () => showTab(t, !0));
      a(`tab-${t}`).addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const o = t === "look" ? "setup" : "look";
        (e.preventDefault(), showTab(o, !0), a(`tab-${o}`).focus());
      });
    }
  }
  // The tab the popup acts on. Tests open the popup in a tab and name the page with ?tab=<id>.
  let tabP = null;
  function activeTab() {
    tabP ||= (async () => {
      try {
        const id = Number(new URLSearchParams(location.search).get("tab"));
        if (id) return await chrome.tabs.get(id);
        return (await chrome.tabs.query({ active: !0, currentWindow: !0 }))[0] ?? null;
      } catch {
        return null;
      }
    })();
    return tabP;
  }
  // Ask the active tab whether Full width took: each tab answers for itself. Only a failure is shown.
  let widthSeq = 0,
    widthTimer = null;
  async function widthState() {
    const my = ++widthSeq;
    let st = null;
    if (n.enabled && n.fullWidth)
      try {
        const t = await activeTab();
        t?.id !== void 0 && (st = (await chrome.tabs.sendMessage(t.id, { type: "width-state" }))?.state ?? null);
      } catch {}
    if (my !== widthSeq) return;
    const msg = n.enabled ? widthNotice(st, n.fullWidth) : "";
    a("widthFail").textContent = msg;
    a("widthFail").hidden = !msg;
  }
  // Look or Full width changed: drop the line now and ask again once the page has applied the change.
  function widthChanged(prev) {
    if (prev.enabled === n.enabled && prev.fullWidth === n.fullWidth) return;
    (++widthSeq, (a("widthFail").hidden = !0), clearTimeout(widthTimer), (widthTimer = setTimeout(widthState, 400)));
  }
  // Status line for Quick looks and Reset, with Undo for 8 seconds.
  let undoTimer = null;
  function say(text, prev, focus) {
    clearTimeout(undoTimer);
    const el = a("lookStatus");
    el.replaceChildren(text);
    if (!prev) return;
    const b = document.createElement("button");
    ((b.type = "button"), (b.className = "link"), (b.id = "lookUndo"), (b.textContent = "Undo"));
    b.addEventListener("click", () => {
      const cur = n;
      ((customWidth = !1), (n = { ...prev }), p(), g(), d(), widthChanged(cur), say("Undone."));
    });
    el.append(" ", b);
    if (focus) b.focus();
    undoTimer = setTimeout(() => say(""), 8000);
  }
  // Accent: the palette's own unless the user picked one. Swatches preview the palette.
  function Z() {
    const e = PALETTES[n.palette]?.c,
      t = n.accent || e?.accent || CLAUDE_ACCENT;
    ((a("accent").value = t),
      (a("accentReset").hidden = !n.accent),
      (a("theme").disabled = n.palette !== "claude"),
      a("themeRow").classList.toggle("off", n.palette !== "claude"),
      a("swatches").replaceChildren(
        ...(e ? [e.bg0, e.bg1, e.text0, e.text2, t] : []).map((r) => {
          const b = document.createElement("span");
          return ((b.style.background = r), (b.title = r), b);
        }),
      ),
      (a("swatches").hidden = !e));
  }
  let P = "";
  function g(e = 0) {
    (clearTimeout(m),
      (m = setTimeout(() => {
        ((m = null), (P = JSON.stringify(n)), y(n));
      }, e)));
  }
  async function d() {
    try {
      const r = /** @type {any} */ ((await chrome.storage.local.get(h))[h]);
      u = r ? !!r.darkPage : null;
    } catch {
      u = null;
    }
    const e = a("themeNotice"),
      t =
        n.enabled &&
        (n.theme === "light-contrast" || n.theme === "dark-contrast");
    if (u === null || !t || C(n, u) !== null) {
      e.hidden = !0;
      return;
    }
    ((e.textContent = u
      ? "Claude is in dark mode, so the light theme is paused. Switch Claude's appearance to Light in its settings, or pick Dark or High contrast (follows Claude)."
      : "Claude is in light mode, so the dark theme is paused. Switch Claude's appearance to Dark in its settings, or pick Light or High contrast (follows Claude)."),
      (e.hidden = !1));
  }
  // Quick looks: each button merges one preset into the saved prefs and refreshes every control.
  function looks() {
    const row = a("looks");
    row.replaceChildren(
      ...LOOK_PRESETS.map((q) => {
        const b = document.createElement("button");
        return (
          (b.type = "button"),
          (b.textContent = q.label),
          (b.title = q.hint),
          (b.dataset.look = q.id),
          b.addEventListener("click", () => {
            const prev = { ...n };
            ((customWidth = !1), (n = { ...n, ...q.prefs }), p(), g(), d(), widthChanged(prev));
            const fn = (f[n.font]?.label ?? n.font).split(" (")[0];
            say(`${q.label}: ${n.palette}, ${fn}, ${n.fontSize}px, ${n.fullWidth ? "full width" : `${n.lineWidth}px wide`}`, prev);
          }),
          b
        );
      }),
    );
  }
  function H() {
    (v.forEach((e) => {
      a(e).addEventListener("change", () => {
        const prev = n;
        ((n = { ...n, [e]: a(e).checked }), p(), g(), d(), widthChanged(prev));
      });
    }),
      x.forEach((e) => {
        a(e).addEventListener("change", () => {
          ((n = { ...n, [e]: a(e).value }), N(), Z(), g(), d());
        });
      }),
      a("accent").addEventListener("input", () => {
        ((n = { ...n, accent: a("accent").value }), Z(), g(120));
      }),
      a("accentReset").addEventListener("click", () => {
        ((n = { ...n, accent: "" }), Z(), g());
      }),
      Object.entries(O).forEach(([e, t]) => {
        a(e).addEventListener("input", () => {
          ((n = { ...n, [e]: Number(a(e).value) }),
            (a(`${e}Out`).textContent = t(n[e])),
            a(e).setAttribute("aria-valuetext", VT[e](n[e])),
            g(120));
        });
      }),
      a("reset").addEventListener("click", () => {
        const prev = { ...n };
        ((customWidth = !1), (n = { ...l }), p(), g(), d(), widthChanged(prev));
        say("Look reset to defaults.", prev, true);
      }),
      chrome.storage.onChanged.addListener((e, t) => {
        if (t !== "local") return;
        const s = /** @type {any} */ (e[c]?.newValue);
        (s &&
          m === null &&
          JSON.stringify(s) !== P &&
          ((n = { ...n, ...s }), p()),
          e[h] && d(),
          e[WS] && widthState());
      }));
  }
  const R = "https://claude.ai/*",
    B = copyFor();
  // The setup steps in popup.html are Chrome's; the Firefox build swaps in its own (no native-host/ in the add-on).
  function setupSteps() {
    a("stepInstall").replaceChildren(
      ...B.installStep.map(([text, tag]) =>
        tag ? Object.assign(document.createElement(tag), { textContent: text }) : document.createTextNode(text),
      ),
    );
    a("stepRestart").textContent = B.restartStep;
  }
  function o(e, t = "") {
    ((a("pageStatus").textContent = e),
      (a("pageStatus").className = `runner-status ${t}`.trim()));
    // A problem on this tab (not running, site access missing) marks Setup and opens it, unless a tab was picked.
    a("setupDot").hidden = t !== "warn";
    t === "warn" && !tabChosen && showTab("setup");
  }
  async function F() {
    ((a("allowSite").hidden = !0), (a("reloadTab").hidden = !0));
    let e = !0;
    try {
      e = await chrome.permissions.contains({ origins: [R] });
    } catch {}
    if (!e) {
      (o(B.siteBlocked, "warn"),
        (a("allowSite").hidden = !1));
      return;
    }
    const t = await activeTab();
    const s = /^https:\/\/claude\.ai\//.test(t?.url ?? "");
    a("lookSiteNote").hidden = s;
    let r = null;
    try {
      t?.id !== void 0 &&
        (r = await chrome.tabs.sendMessage(t.id, { type: "ping" }));
    } catch {}
    if (!r?.ok && !s) {
      o("Open claude.ai in this tab to use the workspace.", "");
      return;
    }
    r?.ok
      ? (o(
          `Running (v${r.version}).${r.workspace ? "" : " The workspace failed to start: see the page console."}`,
          r.workspace ? "ok" : "warn",
        ),
        (a("checkPage").hidden = !1),
        (a("checkPage").onclick = () => checkPage(t.id)))
      : (o(
          "Not running on this tab yet. Refresh it (needed after installing or updating).",
          "warn",
        ),
        (a("reloadTab").hidden = !1),
        (a("reloadTab").onclick = async () => {
          (await chrome.tabs.reload(t.id),
            o("Refreshing\u2026 open this popup again in a few seconds.", ""),
            (a("reloadTab").hidden = !0));
        }));
  }
  // "Check this page": the content script tests its selectors and parsers on the live page.
  async function checkPage(tabId) {
    const list = a("checkResults");
    ((a("checkPage").disabled = !0), (list.hidden = !1), list.replaceChildren(Object.assign(document.createElement("li"), { textContent: "Checking\u2026" })));
    let res = null;
    try {
      res = await chrome.tabs.sendMessage(tabId, { type: "self-check" });
    } catch (err) {
      res = { ok: !1, error: err.message };
    }
    a("checkPage").disabled = !1;
    if (!res?.ok) {
      list.replaceChildren(Object.assign(document.createElement("li"), { className: "bad", textContent: `Check failed: ${res?.error ?? "no answer (refresh the tab)"}` }));
      return;
    }
    // Failed checks come first, in plain words, so what claude.ai changed is visible at once.
    const checks = res.report.checks;
    const failed = checks.filter((c) => c.ok === !1);
    const row = (c) => {
      const li = document.createElement("li");
      li.className = c.ok === !0 ? "good" : c.ok === !1 ? "bad" : "info";
      li.textContent = `${c.ok === !0 ? "\u2713" : c.ok === !1 ? "\u2717" : "\u2013"} ${c.name}${c.detail ? `: ${c.detail}` : ""}`;
      return li;
    };
    list.replaceChildren(
      Object.assign(document.createElement("li"), {
        className: failed.length ? "bad" : "good",
        textContent: failed.length ? `${failed.length} of ${checks.length} checks failed. claude.ai may have changed these parts of the page:` : `All ${checks.length} checks passed.`,
      }),
      ...failed.map(row),
      ...checks.filter((c) => c.ok !== !1).map(row),
      Object.assign(document.createElement("li"), { className: "info", textContent: "Report saved to Downloads as claude-chat-plus-check.json" }),
    );
    // Downloads can be off-limits to other apps (macOS privacy): offer the report on the clipboard too.
    const copy = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy report" });
    copy.addEventListener("click", async () => {
      try {
        (await navigator.clipboard.writeText(JSON.stringify(res.report, null, 2)), (copy.textContent = "Copied: paste it to Claude"));
      } catch {
        copy.textContent = "Copy failed";
      }
    });
    const li = document.createElement("li");
    (li.append(copy), list.append(li));
  }
  function $() {
    a("allowSite").addEventListener("click", async () => {
      let e;
      try {
        e = await chrome.permissions.request({ origins: [R] });
      } catch (t) {
        o(B.siteError(t.message), "warn");
        return;
      }
      if (!e) {
        o("Site access was not granted.", "warn");
        return;
      }
      a("allowSite").hidden = !0;
      // Content scripts only start in claude.ai tabs loaded after the grant: reload the one in view.
      let t = null;
      try {
        [t] = await chrome.tabs.query({ active: !0, currentWindow: !0 });
      } catch {}
      if (t?.id !== void 0 && /^https:\/\/claude\.ai\//.test(t.url ?? "")) {
        try {
          await chrome.tabs.reload(t.id);
          o("Allowed. Refreshing\u2026 open this popup again in a few seconds.", "ok");
          return;
        } catch {}
      }
      o("Allowed. Refresh your claude.ai tab.", "ok");
    });
  }
  async function M() {
    try {
      return await chrome.permissions.contains({
        permissions: ["nativeMessaging"],
      });
    } catch {
      return !1;
    }
  }
  function i(e, t = "") {
    ((a("runnerStatus").textContent = e),
      (a("runnerStatus").className = `runner-status ${t}`.trim()));
  }
  async function A() {
    const e = await M();
    if (((a("enableRunner").hidden = e), !e)) {
      i("Not enabled. Compile/Run/Test need it.", "warn");
      return;
    }
    i("Checking\u2026");
    let t;
    try {
      t = await chrome.runtime.sendMessage({
        type: "runner",
        request: { action: "ping" },
      });
    } catch (s) {
      t = { ok: !1, error: s.message };
    }
    t?.ok && t.javacAvailable
      ? i(`Ready: Java ${t.javaVersion} with compiler.`, "ok")
      : t?.ok
        ? i(
            `Runner found, but Java ${t.javaVersion} has no compiler. Install a JDK 17+.`,
            "warn",
          )
        : t?.state === "not-installed"
          ? i(
              B.runnerNotInstalled,
              "warn",
            )
          : t?.state === "restart-needed"
            ? i(B.runnerRestart, "warn")
            : i(`Not available: ${t?.error ?? "unknown error"}`, "warn");
  }
  function z() {
    (a("enableRunner").addEventListener("click", async () => {
      let e;
      try {
        e = await chrome.permissions.request({
          permissions: ["nativeMessaging"],
        });
      } catch (t) {
        i(`Could not enable: ${t.message}`, "warn");
        return;
      }
      (e
        ? i(
            B.runnerEnabled,
            "ok",
          )
        : i("Permission was not granted.", "warn"),
        (a("enableRunner").hidden = e));
    }),
      a("checkRunner").addEventListener("click", A));
  }
  async function W() {
    (setupSteps(),
      $(),
      F(),
      z(),
      A(),
      E("theme", w),
      E("font", f),
      E("palette", PALETTES),
      E("codeFont", CODE_FONTS),
      looks(),
      widthSteps(),
      tabs(),
      (n = await T()),
      p(),
      H(),
      d(),
      widthState());
  }
  W();
})();

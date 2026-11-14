import { PALETTES, CODE_FONTS, LOOK_DEFAULTS, CLAUDE_ACCENT, normalizeLook } from "../tools/look.js";
import { copyFor } from "../prep/browser-copy.js";
(() => {
  var c = "chatPrefs",
    h = "chatStatus",
    w = {
      "auto-contrast": { label: "High contrast, auto light/dark" },
      "light-contrast": { label: "Light, high contrast" },
      "dark-contrast": { label: "Dark, high contrast" },
      claude: { label: "Claude's own colours" },
    },
    f = {
      claude: { label: "Claude's own", stack: "" },
      sans: {
        label: "System sans (Segoe UI / SF Pro)",
        stack:
          'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      },
      modern: {
        label: "Modern sans (Inter / Aptos)",
        stack:
          'Inter, Aptos, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
      },
      verdana: {
        label: "Verdana (very legible)",
        stack: 'Verdana, "DejaVu Sans", Tahoma, Geneva, sans-serif',
      },
      hyperlegible: {
        label: "Atkinson Hyperlegible (if installed)",
        stack:
          '"Atkinson Hyperlegible Next", "Atkinson Hyperlegible", Verdana, Tahoma, sans-serif',
      },
      sitka: {
        label: "Sitka Text (Windows reading serif)",
        stack: '"Sitka Text", "Sitka Small", Charter, Georgia, Cambria, serif',
      },
      charter: {
        label: "Charter (book serif)",
        stack:
          'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
      },
      georgia: {
        label: "Georgia (classic screen serif)",
        stack: 'Georgia, "Sitka Text", Cambria, "Times New Roman", serif',
      },
      serif: {
        label: "Palatino / Iowan (elegant serif)",
        stack:
          '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
      },
    },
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
    L = {
      fontSize: [14, 24],
      lineWidth: [560, 1600],
      lineSpacing: [1.3, 2.2],
      codeFontSize: [12, 20],
    },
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
    let t = { ...l, ...(e && typeof e == "object" ? e : {}) };
    for (let [s, [r, b]] of Object.entries(L)) {
      let S = Number(t[s]);
      t[s] = Number.isFinite(S) ? Math.min(Math.max(S, r), b) : l[s];
    }
    for (let [s, r] of Object.entries(I)) r.includes(t[s]) || (t[s] = l[s]);
    for (let s of _) t[s] = !!t[s];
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
      let e = await chrome.storage.local.get(c);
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
  var v = [
      "enabled",
      "fullWidth",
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
    n = { ...l },
    u = null,
    m = null,
    a = (e) => document.getElementById(e);
  function E(e, t) {
    a(e).replaceChildren(
      ...Object.entries(t).map(([r, { label: b }]) => new Option(b, r)),
    );
  }
  function N() {
    let e = f[n.font]?.stack;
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
      }),
      document.body.classList.toggle("disabled", !n.enabled),
      N(),
      Z(),
      (a("lineWidth").disabled = n.fullWidth),
      a("lineWidthRow").classList.toggle("off", n.fullWidth));
  }
  // Accent: the palette's own unless the user picked one. Swatches preview the palette.
  function Z() {
    let e = PALETTES[n.palette]?.c,
      t = n.accent || e?.accent || CLAUDE_ACCENT;
    ((a("accent").value = t),
      (a("accentReset").hidden = !n.accent),
      (a("theme").disabled = n.palette !== "claude"),
      a("themeRow").classList.toggle("off", n.palette !== "claude"),
      a("swatches").replaceChildren(
        ...(e ? [e.bg0, e.bg1, e.text0, e.text2, t] : []).map((r) => {
          let b = document.createElement("span");
          return ((b.style.background = r), (b.title = r), b);
        }),
      ),
      (a("swatches").hidden = !e));
  }
  var P = "";
  function g(e = 0) {
    (clearTimeout(m),
      (m = setTimeout(() => {
        ((m = null), (P = JSON.stringify(n)), y(n));
      }, e)));
  }
  async function d() {
    try {
      let r = (await chrome.storage.local.get(h))[h];
      u = r ? !!r.darkPage : null;
    } catch {
      u = null;
    }
    let e = a("themeNotice"),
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
  function H() {
    (v.forEach((e) => {
      a(e).addEventListener("change", () => {
        ((n = { ...n, [e]: a(e).checked }), p(), g(), d());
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
            g(120));
        });
      }),
      a("reset").addEventListener("click", () => {
        ((n = { ...l }), p(), g(), d());
      }),
      chrome.storage.onChanged.addListener((e, t) => {
        if (t !== "local") return;
        let s = e[c]?.newValue;
        (s &&
          m === null &&
          JSON.stringify(s) !== P &&
          ((n = { ...n, ...s }), p()),
          e[h] && d());
      }));
  }
  var R = "https://claude.ai/*",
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
    let t = null;
    try {
      [t] = await chrome.tabs.query({ active: !0, currentWindow: !0 });
    } catch {}
    let s = /^https:\/\/claude\.ai\//.test(t?.url ?? ""),
      r = null;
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
    let list = a("checkResults");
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
    list.replaceChildren(
      ...res.report.checks.map((c) => {
        let li = document.createElement("li");
        li.className = c.ok === !0 ? "good" : c.ok === !1 ? "bad" : "info";
        li.textContent = `${c.ok === !0 ? "\u2713" : c.ok === !1 ? "\u2717" : "\u2013"} ${c.name}${c.detail ? `: ${c.detail}` : ""}`;
        return li;
      }),
      Object.assign(document.createElement("li"), { className: "info", textContent: "Report saved to Downloads as claude-chat-plus-check.json" }),
    );
    // Downloads can be off-limits to other apps (macOS privacy): offer the report on the clipboard too.
    let copy = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy report" });
    copy.addEventListener("click", async () => {
      try {
        (await navigator.clipboard.writeText(JSON.stringify(res.report, null, 2)), (copy.textContent = "Copied: paste it to Claude"));
      } catch {
        copy.textContent = "Copy failed";
      }
    });
    let li = document.createElement("li");
    (li.append(copy), list.append(li));
  }
  function $() {
    a("allowSite").addEventListener("click", async () => {
      let e = !1;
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
    let e = await M();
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
      let e = !1;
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
      (n = await T()),
      p(),
      H(),
      d());
  }
  W();
})();

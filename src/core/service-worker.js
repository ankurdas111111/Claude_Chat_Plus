// Background (de-bundled from v1.0.1): runner relay + keyboard command. Bundled with src/background.
import { startDoubts } from "../background/doubts.js";
import { startHelper } from "../background/helper.js";
import { classifyRunnerError } from "../prep/runner-errors.js";
import { copyFor } from "../prep/browser-copy.js";
import { startSqlEngine } from "../background/sql-engine.js";

startDoubts();
startHelper();
startSqlEngine();
  const t = "com.claudechatplus.javarunner";
  async function a() {
    try {
      return await chrome.permissions.contains({
        permissions: ["nativeMessaging"],
      });
    } catch {
      return !1;
    }
  }
  async function i(e) {
    if (!(await a()))
      return {
        ok: !1,
        state: "no-permission",
        error:
          'The local Java runner is not enabled. Open the extension popup and click "Enable local Java runner".',
      };
    if (!chrome.runtime.sendNativeMessage)
      return {
        ok: !1,
        state: "restart-needed",
        error: copyFor().restartNeeded,
      };
    try {
      const r = await chrome.runtime.sendNativeMessage(t, e);
      return r
        ? { ...r, state: "available" }
        : {
            ok: !1,
            state: "error",
            error: "The Java runner returned no answer.",
          };
    } catch (r) {
      const n = r?.message ?? String(r);
      return { ok: !1, state: classifyRunnerError(n), error: n };
    }
  }
  chrome.runtime.onMessage.addListener((e, r, n) =>
    e?.type !== "runner"
      ? !1
      : ((async () => n(await i(e.request ?? { action: "ping" })))(), !0),
  );
  chrome.commands?.onCommand.addListener(async (e) => {
    if (e === "toggle-workspace")
      try {
        const [r] = await chrome.tabs.query({ active: !0, currentWindow: !0 });
        r?.id !== void 0 &&
          (await chrome.tabs.sendMessage(r.id, { type: "toggle-workspace" }));
      } catch {}
  });

// Background (de-bundled from v1.0.1): runner relay + keyboard command. Bundled with src/background.
import { startDoubts } from "../background/doubts.js";
import { startHelper } from "../background/helper.js";

startDoubts();
startHelper();
  var t = "com.claudechatplus.javarunner";
  async function a() {
    try {
      return await chrome.permissions.contains({
        permissions: ["nativeMessaging"],
      });
    } catch {
      return !1;
    }
  }
  function s(e = "") {
    return /not found|Specified native messaging host/i.test(e)
      ? "not-installed"
      : /Access to the specified native messaging host is forbidden/i.test(e)
        ? "forbidden"
        : /exited|Error when communicating/i.test(e)
          ? "crashed"
          : "error";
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
        error: "Restart Chrome to finish enabling the local Java runner.",
      };
    try {
      let r = await chrome.runtime.sendNativeMessage(t, e);
      return r
        ? { ...r, state: "available" }
        : {
            ok: !1,
            state: "error",
            error: "The Java runner returned no answer.",
          };
    } catch (r) {
      let n = r?.message ?? String(r);
      return { ok: !1, state: s(n), error: n };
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
        let [r] = await chrome.tabs.query({ active: !0, currentWindow: !0 });
        r?.id !== void 0 &&
          (await chrome.tabs.sendMessage(r.id, { type: "toggle-workspace" }));
      } catch {}
  });

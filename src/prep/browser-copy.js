// Setup wording that differs between Chrome and Firefox (site access, runner install, restart). The
// Chrome strings are the ones the extension always showed; the Firefox build has no native-host/ folder
// (build.mjs removes it), so its install step points at the repo instead.

/* global __FIREFOX__ */
/**
 * Which build this is. build.mjs sets __FIREFOX__ at bundle time; unbundled (tests) it is detected: Firefox
 * exposes runtime.getBrowserInfo on browser.*, Chrome has neither, and content scripts lack it, so the UA decides there.
 */
export function isFirefox() {
  if (typeof __FIREFOX__ !== 'undefined') return __FIREFOX__;
  try {
    if (typeof browser !== 'undefined' && browser.runtime?.getBrowserInfo) return true;
  } catch {}
  return typeof navigator !== 'undefined' && /Firefox\//.test(navigator.userAgent ?? '');
}

/** The strings that differ only by the browser's name, and the site-access menu path. */
const common = (name, siteMenu) => ({
  siteError: (msg) => `Could not change site access: ${msg}. ${siteMenu}`,
  runnerNotInstalled: `Enabled, but the runner is not installed yet (or ${name} needs a restart).`,
  runnerRestart: `Enabled. Restart ${name} to finish.`,
  runnerEnabled: `Enabled. Now run the installer (see below) and restart ${name}.`,
  restartNeeded: `Restart ${name} to finish enabling the local Java runner.`,
  restartStep: `Restart ${name}.`,
});

const COPY = {
  chrome: {
    ...common('Chrome', 'Right-click the extension icon → "This can read and change site data" → "On claude.ai".'),
    siteBlocked: 'Chrome is blocking this extension on claude.ai (site access is off or "on click").',
    // Setup list: [text, tag] parts (a tag such as 'code' wraps its text in that element).
    installStep: [['Run '], ['native-host/install-windows.bat', 'code'], [' (Windows) or '], ['native-host/install.sh', 'code'], [' (macOS/Linux) from the extension folder you loaded.']],
    runSetup: 'Set it up from the extension popup: Enable local Java runner, run native-host/install.sh, restart Chrome.',
  },
  firefox: {
    ...common('Firefox', 'Open the Extensions menu → Claude Chat Plus → Always allow on claude.ai.'),
    siteBlocked: 'Firefox has not allowed this add-on on claude.ai. Press Allow, or open the Extensions menu → Claude Chat Plus → Always allow on claude.ai.',
    installStep: [['In a terminal, from your claude-chat-plus repo: '], ['bash native-host/install.sh', 'code']],
    runSetup: 'Set it up from the extension popup: Enable local Java runner, then in a terminal from your claude-chat-plus repo run bash native-host/install.sh, and restart Firefox.',
  },
};

export const copyFor = (firefox = isFirefox()) => (firefox ? COPY.firefox : COPY.chrome);

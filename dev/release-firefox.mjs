// Lay out a signed Firefox build as two ready-to-download folders, one per OS:
//   releases/firefox/mac/      the .xpi + the macOS Java-runner installer
//   releases/firefox/windows/  the .xpi + the Windows Java-runner installer
// The .xpi is the same file for both (Firefox add-ons do not differ by OS); only the local Java runner's
// installer does. Usage: node dev/release-firefox.mjs <signed.xpi>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const xpi = process.argv[2];
if (!xpi || !fs.existsSync(xpi)) {
  console.error('usage: node dev/release-firefox.mjs <signed.xpi>');
  process.exit(1);
}
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'static/manifest.json'), 'utf8'));
const name = `claude-chat-plus-firefox-${version}.xpi`;
const sha = crypto.createHash('sha256').update(fs.readFileSync(xpi)).digest('hex');

const OS = {
  mac: {
    runner: ['JavaRunnerHost.java', 'install.sh'],
    guide: `# Claude Chat Plus ${version} for Firefox on macOS

## 1. Install the add-on

1. Download \`${name}\` from this folder.
2. Drag it onto any Firefox window and click **Add**,
   or open \`about:addons\` → ⚙ → **Install Add-on From File…** → choose the file.
3. Refresh your claude.ai tab.

Installing a newer version over an older one keeps your saved code, plan and notes.

## 2. Optional: the local Java runner (▶ Run, Compile, Test)

Needs a JDK 17 or newer (\`brew install openjdk@21\`, or any JDK from adoptium.net).

1. Download the \`java-runner\` folder.
2. In Terminal: \`bash java-runner/install.sh\`
3. Quit and reopen Firefox.

Remove it again with \`bash java-runner/install.sh --uninstall\`.
`,
  },
  windows: {
    runner: ['JavaRunnerHost.java', 'install-windows.bat', 'install-windows.ps1', 'uninstall-windows.bat'],
    guide: `# Claude Chat Plus ${version} for Firefox on Windows

## 1. Install the add-on

1. Download \`${name}\` from this folder.
2. Drag it onto any Firefox window and click **Add**,
   or open \`about:addons\` → ⚙ → **Install Add-on From File…** → choose the file.
3. Refresh your claude.ai tab.

Installing a newer version over an older one keeps your saved code, plan and notes.

## 2. Optional: the local Java runner (▶ Run, Compile, Test)

Needs a JDK 17 or newer (for example Temurin from adoptium.net, with "Set JAVA_HOME" ticked).

1. Download the \`java-runner\` folder (keep the files together).
2. Double-click \`install-windows.bat\`.
3. Close every Firefox window and open Firefox again.

Remove it again with \`uninstall-windows.bat\`.
`,
  },
};

for (const [os, spec] of Object.entries(OS)) {
  const dir = path.join(root, 'releases/firefox', os);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'java-runner'), { recursive: true });
  fs.copyFileSync(xpi, path.join(dir, name));
  for (const f of spec.runner) fs.copyFileSync(path.join(root, 'native-host', f), path.join(dir, 'java-runner', f));
  if (os === 'mac') fs.chmodSync(path.join(dir, 'java-runner/install.sh'), 0o755);
  fs.writeFileSync(path.join(dir, 'INSTALL.md'), `${spec.guide}\nSHA-256 of \`${name}\`: \`${sha}\`\n`);
  console.log(`releases/firefox/${os}/  ${name}  sha256 ${sha}`);
}

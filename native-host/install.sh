#!/usr/bin/env bash
# Claude Chat Plus - installs the local Java runner for Chrome/Chromium/Edge and Firefox on macOS and Linux.
# Usage: ./install.sh            (installs for the current user)
#        ./install.sh --uninstall
set -euo pipefail
EXTENSION_ID="banepaheiakfaefehjmbnmjefnodnfmb"
GECKO_ID="claude-chat-plus@ankurdas"   # Firefox build (build.mjs --firefox)
HOST_NAME="com.claudechatplus.javarunner"
SOURCE_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ "$(uname)" == "Darwin" ]]; then
  DEST="$HOME/Library/Application Support/ClaudeChatPlus/JavaRunner"
  TARGETS=("$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
           "$HOME/Library/Application Support/Chromium/NativeMessagingHosts"
           "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts")
  FIREFOX_TARGET="$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
else
  DEST="$HOME/.local/share/claude-chat-plus/java-runner"
  TARGETS=("$HOME/.config/google-chrome/NativeMessagingHosts"
           "$HOME/.config/chromium/NativeMessagingHosts"
           "$HOME/.config/microsoft-edge/NativeMessagingHosts")
  FIREFOX_TARGET="$HOME/.mozilla/native-messaging-hosts"
fi
# Extra target (used by automated tests): CCP_EXTRA_HOST_DIR=/path/NativeMessagingHosts
if [[ -n "${CCP_EXTRA_HOST_DIR:-}" ]]; then TARGETS+=("$CCP_EXTRA_HOST_DIR"); fi

if [[ "${1:-}" == "--uninstall" ]]; then
  for t in "${TARGETS[@]}" "$FIREFOX_TARGET"; do rm -f "$t/$HOST_NAME.json"; done
  rm -rf "$DEST"
  echo "The local Java runner was removed."
  exit 0
fi

# Find a JDK: JAVA_HOME, then (macOS) /usr/libexec/java_home, then javac on PATH.
# macOS ships /usr/bin/javac and /usr/bin/java as stubs that only work when a JDK is
# registered, so the real JDK home is resolved and used directly.
JDK_HOME="${JAVA_HOME:-}"
if [[ -z "$JDK_HOME" && "$(uname)" == "Darwin" && -x /usr/libexec/java_home ]]; then
  JDK_HOME="$(/usr/libexec/java_home -v 17+ 2>/dev/null || true)"
fi
if [[ -n "$JDK_HOME" && -x "$JDK_HOME/bin/javac" ]]; then
  JAVAC="$JDK_HOME/bin/javac"
else
  JAVAC="$(command -v javac || true)"
fi
if [[ -z "$JAVAC" ]] || ! "$JAVAC" -version >/dev/null 2>&1; then
  echo "No working JDK found. Install a JDK 17 or newer (for example: brew install --cask temurin), then run this again." >&2
  exit 1
fi
JAVAC="$(readlink -f "$JAVAC" 2>/dev/null || echo "$JAVAC")"
# Ask the JDK for its real home (resolves stubs and symlinks), and use that java binary.
REAL_HOME="$("$(dirname "$JAVAC")/java" -XshowSettings:properties -version 2>&1 | sed -n 's/^ *java.home = //p' | head -1)"
if [[ -n "$REAL_HOME" && -x "$REAL_HOME/bin/java" ]]; then
  JAVA="$REAL_HOME/bin/java"
  JAVAC="$REAL_HOME/bin/javac"
else
  JAVA="$(dirname "$JAVAC")/java"
fi
# Homebrew: prefer the stable opt/<formula> link over the versioned Cellar path, so the runner
# survives `brew upgrade` (the Cellar folder of the old version is deleted on upgrade).
if [[ "$JAVA" =~ ^(.*)/Cellar/([^/]+)/[^/]+/(.*)$ ]]; then
  STABLE="${BASH_REMATCH[1]}/opt/${BASH_REMATCH[2]}/${BASH_REMATCH[3]}"
  if [[ -x "$STABLE" ]]; then JAVA="$STABLE"; fi
fi
VERSION="$("$JAVAC" -version 2>&1 | grep -oE '[0-9]+' | head -1)"
if [[ -n "$VERSION" && "$VERSION" -lt 17 ]]; then
  echo "Found JDK $VERSION at $JAVAC, but the runner needs JDK 17 or newer." >&2
  exit 1
fi
echo "Using JDK: $JAVA"

# Optional C++ compiler for C++ practice (Java works without it). The browser starts the runner with a
# short PATH, so the absolute path is recorded in the launcher.
CXX_BIN=""
for c in "${CXX:-}" c++ clang++ g++; do
  [[ -z "$c" ]] && continue
  p="$(command -v "$c" || true)"
  if [[ -n "$p" ]] && "$p" --version >/dev/null 2>&1; then CXX_BIN="$p"; break; fi
done
CXX_ARG=""
if [[ -n "$CXX_BIN" ]]; then
  CXX_ARG="\"-Dccp.cxx=$CXX_BIN\" "
  echo "Using C++ compiler: $CXX_BIN"
else
  echo "No C++ compiler found (optional, for C++ practice). macOS: xcode-select --install. Linux: install g++. Then run this again."
fi

mkdir -p "$DEST"
cp "$SOURCE_DIR/JavaRunnerHost.java" "$DEST/"
"$JAVAC" -encoding UTF-8 -d "$DEST" "$DEST/JavaRunnerHost.java"
cat > "$DEST/run-host.sh" <<LAUNCH
#!/usr/bin/env bash
exec "$JAVA" ${CXX_ARG}-cp "$DEST" JavaRunnerHost
LAUNCH
chmod +x "$DEST/run-host.sh"

for t in "${TARGETS[@]}"; do
  mkdir -p "$t"
  cat > "$t/$HOST_NAME.json" <<JSON
{
  "name": "$HOST_NAME",
  "description": "Claude Chat Plus local Java runner",
  "path": "$DEST/run-host.sh",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXTENSION_ID/"]
}
JSON
done
# Firefox authorises the add-on by its id (allowed_extensions), not by an origin.
mkdir -p "$FIREFOX_TARGET"
cat > "$FIREFOX_TARGET/$HOST_NAME.json" <<JSON
{
  "name": "$HOST_NAME",
  "description": "Claude Chat Plus local Java runner",
  "path": "$DEST/run-host.sh",
  "type": "stdio",
  "allowed_extensions": ["$GECKO_ID"]
}
JSON
echo "Done. Restart your browser, then click Compile in the workspace."
echo "Installed to: $DEST"

// What a piece of Java can do outside its own process: ▶ Run in the chat executes code Claude wrote (or code
// quoted from anywhere), with your user's permissions. Learning code almost never needs these APIs, so when a
// block uses one the run asks first. Pure (test/unit/run-safety.test.mjs).

/** @type {[string, RegExp][]} */
const RISKS = [
  ['start other programs', /\bProcessBuilder\b|\bRuntime\s*\.\s*getRuntime\s*\(\s*\)\s*\.\s*exec\s*\(|\bProcessHandle\b/],
  ['write, move or delete files', /\bFiles\s*\.\s*(?:write\w*|delete\w*|move|copy|createFile|createDirector\w*|newOutputStream|newBufferedWriter)\s*\(|\bnew\s+(?:FileOutputStream|FileWriter|PrintWriter\s*\(\s*(?:new\s+File|"[^"]*"))|\bRandomAccessFile\b|\.\s*(?:delete|deleteOnExit)\s*\(\s*\)|\.\s*(?:renameTo|setExecutable|setWritable)\s*\(/],
  ['use the network', /\bjava\.net\b|\bHttpClient\b|\bnew\s+(?:Socket|ServerSocket|DatagramSocket|URL)\s*\(|\bopenConnection\s*\(/],
  ['load native or external code', /\bSystem\s*\.\s*(?:load|loadLibrary)\s*\(|\bURLClassLoader\b|\bMethodHandles\b.*\bprivateLookupIn\b/],
];

// Comments and string contents do not run: strip them first, so `// never use ProcessBuilder` is not a risk.
// (A string is kept as "" so `new PrintWriter("out.txt")`-style file writes are still recognised by shape.)
function codeOnly(source) {
  return String(source ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\\n]|\\.)'/g, "' '");
}

/** Plain-language list of what this Java code can do outside the program (empty = nothing found). */
export function riskyApis(source) {
  const code = codeOnly(source);
  return RISKS.filter(([, re]) => re.test(code)).map(([label]) => label);
}

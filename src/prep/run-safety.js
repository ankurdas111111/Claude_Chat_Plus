// What a piece of Java can do outside its own process: ▶ Run in the chat executes code Claude wrote (or code
// quoted from anywhere), with your user's permissions. Learning code almost never needs these APIs, so when a
// block uses one the run asks first. Pure (test/unit/run-safety.test.mjs).

/** @type {[string, RegExp][]} */
const RISKS = [
  ['start other programs', /\bProcessBuilder\b|\bRuntime\b[\s\S]*\.exec\s*\(|\bProcessHandle\b/],
  ['write, move or delete files', /\bFiles\.(?:write\w*|delete\w*|move|copy|create\w*|newOutputStream|newBufferedWriter|setPosixFilePermissions)\s*\(|\b(?:FileOutputStream|FileWriter|RandomAccessFile|FileHandler|FileChannel)\b|\bnew\s+(?:java\.io\.)?PrintWriter\s*\(\s*(?:new\s+(?:java\.io\.)?File\b|"[^"]*")|\.(?:delete|deleteOnExit|createNewFile|mkdirs?)\s*\(\s*\)|\.(?:renameTo|setExecutable|setWritable|setReadable)\s*\(/],
  ['use the network', /\bjava\.net\b|\bHttpClient\b|\bnew\s+(?:java\.net\.)?(?:Socket|ServerSocket|DatagramSocket|URL)\s*\(|\bopenConnection\s*\(|\bURI\.create\b[\s\S]*\.toURL\s*\(/],
  ['load native or external code', /\bSystem\.(?:load|loadLibrary)\s*\(|\bURLClassLoader\b|\bMethodHandles\b|\bjava\.lang\.invoke\b/],
  ['reach other code by name (reflection)', /\bClass\.forName\s*\(|\bjava\.lang\.reflect\b|\.(?:getDeclared\w*|getConstructors?)\s*\(|\bsetAccessible\s*\(|\bnewInstance\s*\(/],
];

/** javac reads \uXXXX escapes before anything else, so `ProcessBuilder` is ProcessBuilder: decode them first. */
const decodeEscapes = (src) => src.replace(/\\u+([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

/**
 * Only the code that runs: comments removed, string and char contents blanked (a string stays "" so
 * `new PrintWriter("out.txt")`-style writes are still recognised by shape), and `java . io` spacing closed up.
 * One left-to-right pass, so a `//` inside a string does not hide the rest of the line, and a quote inside a
 * comment does not start a string.
 */
export function codeOnly(source) {
  const s = decodeEscapes(String(source ?? ''));
  let out = '';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    const two = s.slice(i, i + 2);
    if (two === '//') {
      const end = s.indexOf('\n', i);
      i = end < 0 ? s.length : end;
      out += ' ';
    } else if (two === '/*') {
      const end = s.indexOf('*/', i + 2);
      i = end < 0 ? s.length : end + 2;
      out += ' ';
    } else if (s.startsWith('"""', i)) {
      const end = s.indexOf('"""', i + 3);
      i = end < 0 ? s.length : end + 3;
      out += '""';
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < s.length && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1;
      i = j + 1;
      out += c === '"' ? '""' : "' '";
    } else {
      out += c;
      i += 1;
    }
  }
  return out.replace(/\s*\.\s*/g, '.');
}

/** Plain-language list of what this Java code can do outside the program (empty = nothing found). */
export function riskyApis(source) {
  const code = codeOnly(source);
  return RISKS.filter(([, re]) => re.test(code)).map(([label]) => label);
}

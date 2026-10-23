// Turning a Java code block from the chat into something the local runner can compile and run.
// Pure (unit-tested in test/unit/snippet.test.mjs).

const TYPE_DECL = /^[ \t]*(?:(?:public|protected|private|abstract|final|sealed|non-sealed|static|strictfp)\s+)*(?:class|interface|enum|record|@interface)\s+[A-Za-z_$]/m;
const MAIN = /\bstatic\s+(?:public\s+)?void\s+main\s*\(|\bpublic\s+static\s+void\s+main\s*\(/;
const IMPORTS = ['java.util.*', 'java.util.function.*', 'java.util.stream.*', 'java.io.*', 'java.math.*', 'java.time.*', 'java.util.concurrent.*', 'java.util.concurrent.atomic.*'];

export function looksLikeJava(text, lang = '') {
  if (/^(java)$/i.test(lang)) return true;
  if (lang && !/^(text|plaintext|)$/i.test(lang)) return false;
  return TYPE_DECL.test(text) || /\bSystem\.out\.print/.test(text);
}

/**
 * Plan how to run one block:
 *  - "program": has type declarations and a main method -> compile + run as is
 *  - "classes": type declarations, no main -> compile only
 *  - "snippet": loose statements/methods -> wrapped in `public class Main { main(...) { ... } }` with common imports;
 *    `lineOffset` maps compiler line numbers back to the block's own lines.
 */
export function planRun(text) {
  const code = text.replace(/\s+$/, '') + '\n';
  if (TYPE_DECL.test(code)) {
    // Chat examples often put several public types in one block, which javac rejects in one file.
    // Dropping `public` from top-level types (same line count) keeps it compiling.
    const publics = code.match(/^public\s+(?:(?:abstract|final|sealed|non-sealed|strictfp)\s+)*(?:class|interface|enum|record)\b/gm) ?? [];
    const source = publics.length > 1 ? code.replace(/^public\s+(?=(?:(?:abstract|final|sealed|non-sealed|strictfp)\s+)*(?:class|interface|enum|record)\b)/gm, '') : code;
    return { kind: MAIN.test(code) ? 'program' : 'classes', source, lineOffset: 0 };
  }
  const IMPORT = /^[ \t]*import\s+(?:static\s+)?[\w.*]+\s*;[ \t]*$/gm;
  const imports = [...code.matchAll(IMPORT)].map((m) => m[0].trim());
  const body = code.replace(IMPORT, ''); // blank, not removed: keeps the block's line numbers
  // Methods declared at top level ("static int f(...) { ... }") go in the class; the rest into main.
  const hasMethods = /^\s*(?:(?:public|private|protected|static|final)\s+)+[\w<>\[\], ?]+\s+\w+\s*\([^)]*\)\s*(?:throws [\w., ]+)?\s*\{/m.test(body);
  const header = [...new Set([...IMPORTS.map((i) => `import ${i};`), ...imports])];
  const lines = hasMethods
    ? [...header, 'public class Main {', body, '}']
    : [...header, 'public class Main {', 'public static void main(String[] args) throws Exception {', body, '}', '}'];
  const before = header.length + (hasMethods ? 1 : 2);
  return { kind: hasMethods ? (MAIN.test(body) ? 'program' : 'classes') : 'snippet', source: lines.join('\n') + '\n', lineOffset: before, wrapped: true };
}

/** File name for a single-file program: the public type's name, else the first type, else Main. */
export function fileNameFor(source) {
  const pub = source.match(/^[ \t]*public\s+(?:(?:abstract|final|sealed|non-sealed|static|strictfp)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/m);
  const any = source.match(/^[ \t]*(?:(?:abstract|final|sealed|non-sealed|static|strictfp)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/m);
  return `${pub?.[1] ?? any?.[1] ?? 'Main'}.java`;
}

/** Map runner diagnostics back to the block's own line numbers (drops lines inside the wrapper). */
export function mapDiagnostics(diagnostics, lineOffset, blockLines) {
  return (diagnostics ?? []).map((d) => {
    if (!lineOffset || d.line == null) return d;
    const line = d.line - lineOffset;
    return { ...d, line: line >= 1 && line <= blockLines ? line : null };
  });
}

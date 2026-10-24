// Design checks for the workspace code: what an LLD interviewer would point at. Hints, not rules.
// Pure (test/unit/design-checks.test.mjs). files: [{ name, content }] → [{ id, title, file, line, why, fix }]
import { splitTypes } from './collect.js';

const MAX_METHODS = 12;

/** Strip comments and string contents (keeps line numbers) so regexes see only code. */
function code(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/"(?:\\.|[^"\\\n])*"/g, (m) => `"${' '.repeat(Math.max(0, m.length - 2))}"`);
}
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function typesOf(files) {
  const out = [];
  for (const f of files.filter((x) => x.name.endsWith('.java'))) {
    for (const t of splitTypes(f.content)) {
      const src = code(t.source);
      const extendsM = src.match(new RegExp(`\\b${t.kind}\\s+${t.name}\\b[^{]*?\\bextends\\s+([\\w.<>, ]+?)(?:\\bimplements\\b|\\{)`));
      const implM = src.match(new RegExp(`\\b${t.kind}\\s+${t.name}\\b[^{]*?\\bimplements\\s+([\\w.<>, ]+?)\\{`));
      out.push({
        ...t,
        file: f.name,
        fileText: f.content,
        src,
        parents: [...(extendsM ? extendsM[1].split(',') : []), ...(implM ? implM[1].split(',') : [])].map((s) => s.replace(/<.*$/, '').trim()).filter(Boolean),
      });
    }
  }
  return out;
}

/** Line in the original file where a pattern in a type first matches. */
function at(t, re) {
  const m = re.exec(code(t.fileText));
  return m ? lineOf(t.fileText, m.index) : 1;
}

export function designChecks(files) {
  const types = typesOf(files);
  const names = new Set(types.map((t) => t.name));
  const interfaces = types.filter((t) => t.kind === 'interface');
  const classes = types.filter((t) => t.kind === 'class');
  const out = [];
  const add = (id, title, t, line, why, fix) => out.push({ id, title, file: t?.file ?? '', line, why, fix });

  for (const t of classes) {
    // Public, non-final fields: anyone can change the object's state behind its back.
    for (const m of t.src.matchAll(/^[ \t]*public\s+(?!static\s+final\b)(?!final\b)(?:static\s+)?[\w<>\[\], ?]+\s+(\w+)\s*(?:=[^;]*)?;/gm)) {
      add('public-field', `Public field \`${m[1]}\` in ${t.name}`, t, at(t, new RegExp(`public[^;\\n]*\\b${m[1]}\\s*(?:=|;)`)), 'Any caller can change it and skip your rules (validation, invariants).', `Make it private (final if it never changes) and expose a method that says what it means.`);
    }
    // Too many methods: the class probably has more than one reason to change.
    const methods = [...t.src.matchAll(/^[ \t]*(?:(?:public|protected|private|static|final|abstract|synchronized)\s+)*[\w<>\[\], ?]+\s+\w+\s*\([^)]*\)\s*(?:throws [\w., ]+)?\s*\{/gm)].filter((m) => !/\b(if|for|while|switch|catch|new)\b/.test(m[0]));
    if (methods.length > MAX_METHODS)
      add('god-class', `${t.name} does a lot (${methods.length} methods)`, t, at(t, new RegExp(`class\\s+${t.name}\\b`)), 'Single responsibility: a class with many jobs is hard to change and hard to explain in an interview.', 'Split out a collaborator per job (e.g. a pricing, an allocation or a notification class) and delegate.');
    // Field typed with a concrete class that implements one of your interfaces.
    // (fields only: Main and other composition roots are where implementations are chosen)
    for (const m of t.name === 'Main' ? [] : t.src.matchAll(/^[ \t]*(?:private|protected|public)\s+(?:final\s+)?([A-Z]\w*)\s+(\w+)\s*(?:=[^;]*)?;/gm)) {
      const impl = types.find((x) => x.name === m[1] && x.kind === 'class');
      const iface = impl?.parents.find((p) => interfaces.some((i) => i.name === p));
      if (iface) add('concrete-dependency', `${t.name} depends on ${m[1]}, not ${iface}`, t, at(t, new RegExp(`\\b${m[1]}\\s+${m[2]}\\b`)), `Swapping in another ${iface} would mean editing ${t.name} (open/closed).`, `Declare the field as ${iface} and pass the implementation in through the constructor.`);
    }
    // Implementation created inside the class instead of injected.
    for (const m of t.name === 'Main' ? [] : t.src.matchAll(/\bthis\.(\w+)\s*=\s*new\s+([A-Z]\w*)\s*\(/g)) {
      const impl = types.find((x) => x.name === m[2]);
      const iface = impl?.parents.find((p) => interfaces.some((i) => i.name === p));
      if (iface) add('new-inside', `${t.name} creates its own ${m[2]}`, t, at(t, new RegExp(`this\\.${m[1]}\\s*=\\s*new\\s+${m[2]}`)), 'The class picks its collaborator itself, so callers and tests cannot choose a different one.', `Take a ${iface} as a constructor parameter (dependency injection).`);
    }
    // Type checks instead of polymorphism.
    const inst = [...t.src.matchAll(/\binstanceof\s+([A-Z]\w*)/g)].filter((m) => names.has(m[1]));
    if (inst.length >= 2)
      add('instanceof-chain', `${t.name} branches on types (${inst.length}× instanceof)`, t, at(t, /\binstanceof\b/), 'Each new subtype means editing this code again.', 'Move the behaviour into the types (a method on the interface) and call it polymorphically.');
    // Status/state kept as a String.
    for (const m of t.src.matchAll(/\bString\s+(status|state|type|kind|level|role)\s*[;=]/gi))
      add('string-state', `${t.name}.${m[1]} is a String`, t, at(t, new RegExp(`String\\s+${m[1]}\\b`)), 'Any typo is a valid value; the compiler cannot help you.', `Use an enum for ${m[1]} (and a switch or methods on the enum for its transitions).`);
    // Getter that hands out the internal collection.
    for (const m of t.src.matchAll(/\b(?:List|Map|Set|Collection)<[^>]*>\s+(get\w*)\s*\(\s*\)\s*\{\s*return\s+(?:this\.)?(\w+)\s*;/g))
      add('leaky-collection', `${t.name}.${m[1]}() returns its own ${m[2]}`, t, at(t, new RegExp(`${m[1]}\\s*\\(`)), 'Callers can add or remove items and break the class from outside.', `Return an unmodifiable view or copy (e.g. List.copyOf(${m[2]})).`);
  }
  if (classes.length >= 4 && !interfaces.length)
    add('no-abstraction', 'No interfaces yet', classes[0], 1, 'Interviewers look for at least one seam where behaviour can vary (pricing, allocation, notification…).', 'Find the part most likely to change and put it behind an interface.');
  return out;
}

/** The interviewer-style review request sent to Claude. */
export function designReviewPrompt(diagramText, files, checks) {
  return [
    'Review my low-level design like an interviewer would. Here is the class diagram of my current code and the code itself.',
    'Comment on: responsibilities (SRP), how easily new behaviour fits (OCP, interfaces), relationships (composition vs inheritance), naming, and what an interviewer would ask next. Point at specific classes. Do not rewrite everything; give me the 3 most valuable changes.',
    '```text\n' + diagramText.trim() + '\n```',
    checks.length ? `Things I already flagged myself:\n${checks.map((c) => `- ${c.title} (${c.file}:${c.line})`).join('\n')}` : '',
    ...files.filter((f) => f.name.endsWith('.java')).map((f) => `**${f.name}**\n\`\`\`java\n${f.content.trim()}\n\`\`\``),
  ].filter(Boolean).join('\n\n');
}

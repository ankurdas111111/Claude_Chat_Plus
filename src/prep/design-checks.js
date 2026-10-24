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

// ---------- patterns you applied (positive evidence for the LLD sheet) ----------

/** Which design-check finding counts against which topic (LLD sheet, or Java for encapsulation). */
export const CHECK_CONCEPT = {
  'public-field': 'encapsulation',
  'god-class': 'srp',
  'concrete-dependency': 'dip',
  'new-inside': 'di',
  'instanceof-chain': 'ocp',
  'string-state': 'state-machine',
  'leaky-collection': 'encapsulation',
  'no-abstraction': 'dip',
};

/**
 * Patterns recognisable in the code, by structure (not by name alone).
 * Returns [{ id: 'pat-strategy' | …, where: 'TypeName', why }]
 */
export function detectPatterns(files) {
  const types = typesOf(files);
  const byName = new Map(types.map((t) => [t.name, t]));
  const ifaces = types.filter((t) => t.kind === 'interface' || /\babstract\s+class\b/.test(t.src));
  const implsOf = (name) => types.filter((t) => t.parents.includes(name));
  // A field of the given type (not a parameter or local): modifiers optional, ends with ; or =.
  const holds = (t, type) => new RegExp(`^[ \\t]*(?:(?:private|protected|public|final|static)\\s+)*${type}\\s+\\w+\\s*(?:=[^;]*)?;`, 'm').test(t.src);
  const out = [];
  const add = (id, where, why) => out.some((o) => o.id === id) || out.push({ id, where, why });
  for (const i of ifaces) {
    const impls = implsOf(i.name);
    const users = types.filter((t) => t !== i && !impls.includes(t) && holds(t, i.name));
    if (impls.length >= 2 && users.length) add('pat-strategy', i.name, `${users[0].name} holds a ${i.name}; ${impls.map((x) => x.name).join(', ')} are interchangeable`);
    // State: transitions return another implementation of the same interface.
    if (i.kind === 'interface' && impls.length >= 2 && new RegExp(`\\b${i.name}\\s+\\w+\\s*\\([^)]*\\)\\s*;`).test(i.src) && impls.some((c) => impls.some((o) => o !== c && new RegExp(`return\\s+new\\s+${o.name}\\s*\\(`).test(c.src))))
      add('pat-state', i.name, `${i.name}'s methods return the next ${i.name}`);
    if (/\b(execute|run)\s*\(\s*\)\s*;/.test(i.src) && /\bundo\s*\(\s*\)\s*;/.test(i.src)) add('pat-command', i.name, `${i.name} has execute and undo`);
    for (const c of impls) {
      if (new RegExp(`(?:List|Collection|Set)<${i.name}>`).test(c.src)) add('pat-composite', c.name, `${c.name} is a ${i.name} that holds ${i.name}s`);
      else if (holds(c, i.name)) add('pat-decorator', c.name, `${c.name} is a ${i.name} that wraps another ${i.name}`);
    }
  }
  for (const t of types) {
    if (/\bstatic\s+(?:final\s+)?class\s+Builder\b/.test(t.src) && /\bbuild\s*\(\s*\)/.test(t.src)) add('pat-builder', t.name, `${t.name} has a nested Builder`);
    // Singleton: private constructor and a static field holding the one instance (not just a static factory).
    if (new RegExp(`private\\s+${t.name}\\s*\\(`).test(t.src) && new RegExp(`static\\s+(?:final\\s+)?${t.name}\\s+\\w+\\s*[;=]`).test(t.src)) add('pat-singleton', t.name, `${t.name} has a private constructor and one shared instance`);
    if (/(?:List|Set|Collection)<\w*(?:Listener|Observer|Subscriber)\w*>/.test(t.src) || (/(?:List|Set)<(\w+)>\s+(listeners|observers|subscribers)/.test(t.src))) add('pat-observer', t.name, `${t.name} keeps subscribers and notifies them`);
    const fac = t.src.match(/static\s+(\w+)\s+\w+\s*\([^)]*\)\s*\{[\s\S]*?\n\s*\}/);
    if (fac && byName.has(fac[1]) && implsOf(fac[1]).filter((c) => new RegExp(`new\\s+${c.name}\\s*\\(`).test(fac[0])).length >= 2) add('pat-factory', t.name, `${t.name} chooses which ${fac[1]} to create`);
    // Chain: a handler that links to the next handler of its own abstraction (a plain linked-list node does not count).
    const sup = t.parents.find((p) => byName.has(p));
    const handlerType = /\babstract\s+class\b/.test(t.src) ? t.name : sup;
    if (handlerType && new RegExp(`\\b${handlerType}\\s+next\\b`).test(t.src) && /\bnext\s*(?:\.|!=|\))/.test(t.src)) add('pat-chain', t.name, `${t.name} passes requests to the next handler`);
    if (/\babstract\s+class\b/.test(t.src)) {
      const abstracts = [...t.src.matchAll(/\babstract\s+[\w<>\[\]]+\s+(\w+)\s*\(/g)].map((m) => m[1]);
      // Template method: a concrete method's body calls the abstract steps (declarations alone do not count).
      const concrete = t.src.replace(/^[ \t]*(?:(?:public|protected|private)\s+)?abstract\s+[^;{]*;/gm, '');
      if (abstracts.length >= 2 && new RegExp(`\\{[^}]*\\b(${abstracts.join('|')})\\s*\\([^}]*\\b(${abstracts.join('|')})\\s*\\(`).test(concrete.replace(/^[^{]*\{/, ''))) add('pat-template', t.name, `${t.name} fixes the steps; subclasses fill them in`);
    }
    if (/Adapter$/.test(t.name) && t.parents.length) add('pat-adapter', t.name, `${t.name} adapts another API to ${t.parents[0]}`);
  }
  return out;
}

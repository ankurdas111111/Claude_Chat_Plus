// SQL practice's Run: a real PostgreSQL (PGlite, WASM) in the extension's background, started on the first Run.
// Each run loads the task's tables into a fresh schema and runs your query in a transaction that is rolled back,
// so nothing you write changes the task's data. Files ship with the extension (no network).
import { PGlite } from '@electric-sql/pglite';

let ready = null;
const file = (f) => chrome.runtime.getURL(`pglite/${f}`);

async function wasm(name) {
  const res = await fetch(file(name));
  try {
    return await WebAssembly.compileStreaming(res.clone());
  } catch {
    // A server that does not label .wasm as application/wasm: compile from the bytes.
    return WebAssembly.compile(await res.arrayBuffer());
  }
}

function engine() {
  ready ??= (async () => {
    const [pgliteWasmModule, initdbWasmModule, fsBundle] = await Promise.all([wasm('pglite.wasm'), wasm('initdb.wasm'), fetch(file('pglite.data')).then((r) => r.blob())]);
    return PGlite.create({ pgliteWasmModule, initdbWasmModule, fsBundle });
  })().catch((e) => {
    ready = null; // let the next Run try again
    throw e;
  });
  return ready;
}

const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;

/** A value as the result grid shows it: dates as YYYY-MM-DD (time only when it has one), bigints as text. */
function show(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? String(v) : v.toISOString().replace(/T00:00:00\.000Z$/, '').replace('T', ' ').replace(/\.000Z$/, '');
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

/** { schema: [{ name, columns: ['id INT', …], rows }], query } -> { ok, columns, rows, total, ms } or { ok, error }. */
export async function runSql({ schema, query }) {
  const t0 = Date.now();
  let pg;
  try {
    pg = await engine();
  } catch (e) {
    return { ok: false, engine: true, error: `The SQL engine could not start: ${e?.message ?? e}` };
  }
  try {
    await pg.exec('DROP SCHEMA IF EXISTS practice CASCADE; CREATE SCHEMA practice; SET search_path TO practice;');
    for (const t of schema ?? []) {
      const cols = t.columns.map((c) => {
        const [name, ...type] = String(c).trim().split(/\s+/);
        return `${ident(name)} ${type.join(' ') || 'TEXT'}`;
      });
      await pg.exec(`CREATE TABLE ${ident(t.name)} (${cols.join(', ')})`);
      for (const r of t.rows ?? []) await pg.query(`INSERT INTO ${ident(t.name)} VALUES (${r.map((_, i) => `$${i + 1}`).join(', ')})`, r.map((v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)));
    }
  } catch (e) {
    return { ok: false, error: `Could not load the task's tables: ${e?.message ?? e}` };
  }
  try {
    await pg.exec('BEGIN');
    const results = await pg.exec(String(query ?? ''), { rowMode: 'array' });
    const last = [...results].reverse().find((r) => r.fields?.length) ?? results[results.length - 1];
    const columns = (last?.fields ?? []).map((f) => f.name);
    const rows = (last?.rows ?? []).slice(0, 500).map((r) => (Array.isArray(r) ? r : columns.map((c) => r[c])).map(show));
    return { ok: true, columns, rows, total: last?.rows?.length ?? 0, affected: last?.affectedRows ?? 0, ms: Date.now() - t0 };
  } catch (e) {
    // PostgreSQL's own words, e.g. column "total_captured" does not exist
    return { ok: true, error: e?.message ?? String(e), ms: Date.now() - t0 };
  } finally {
    try {
      await pg.exec('ROLLBACK');
    } catch {
      /* the query may have ended the transaction itself */
    }
  }
}

export function startSqlEngine() {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'sql:run') return false;
    runSql(msg).then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
}

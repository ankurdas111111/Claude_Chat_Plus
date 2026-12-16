// Stand-in for sql-engine.js in builds without SQL practice's PostgreSQL engine (build.mjs without --sql-engine):
// a Run request answers that the engine is not in this build. The SQL view hides Run there anyway.
export function startSqlEngine() {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'sql:run') return false;
    reply({ ok: false, error: 'This build has no SQL engine: Submit to Claude to have your query judged.' });
    return false;
  });
}

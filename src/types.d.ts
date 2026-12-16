// Ambient declarations for the type check (tsconfig.json). Nothing here is emitted.

/** Set by build.mjs (esbuild `define`): true in the Firefox build, false in Chrome; undefined in unit tests. */
declare const __FIREFOX__: boolean | undefined;

/** Set by build.mjs: true when the build ships SQL practice's PostgreSQL engine (--sql-engine); undefined in tests. */
declare const __SQL_ENGINE__: boolean | undefined;

/** Firefox's promise-based WebExtension namespace (only probed for, never required). */
declare const browser: { runtime?: { getBrowserInfo?: () => Promise<unknown> } } | undefined;

interface ShadowRoot {
  /** Chromium exposes the selection inside an open shadow root; Firefox does not (callers fall back to document). */
  getSelection?(): Selection | null;
  /** Inline ask is attached once per workspace shadow root; this is what attachInlineAsk returned. */
  __ccpInlineAsk?: { askAbout(what: any, q: { question: string, label?: string }, anchor?: Element): void };
}

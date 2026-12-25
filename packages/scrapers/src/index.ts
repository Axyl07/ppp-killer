export * from "./adapters/index.ts";
export {
  loadCuratedCatalog,
  loadEnabledRetailerIds,
  loadMatchOverrides,
  loadRetailerIdsByRunner,
  REPO_ROOT,
} from "./catalog-loader.ts";
export {
  formatDryRunSummary,
  type IngestOptions,
  ingestStoreRun,
  runAllAdapters,
} from "./ingest.ts";
export { evaluateGoldenMatches, type GoldenMatchRow, type MatchEvalReport } from "./match-eval.ts";
export { CatalogMatcher, normalizeMpn } from "./matcher.ts";
export {
  BOT_USER_AGENT,
  type HttpResponsePayload,
  PoliteHttp,
  type PoliteHttpOptions,
} from "./polite-http.ts";
export * from "./types.ts";

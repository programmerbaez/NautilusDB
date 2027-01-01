import type { QueryResult, SingleQueryResult } from '$lib/types/database';

export function resultsOf(result: QueryResult | null): SingleQueryResult[] {
  if (!result) return [];
  return result.type === 'multi' ? result.results : [result];
}

export function resultAt(result: QueryResult | null, index: number): SingleQueryResult | null {
  const results = resultsOf(result);
  if (!results.length) return null;
  return results[Math.min(Math.max(0, index), results.length - 1)] ?? null;
}

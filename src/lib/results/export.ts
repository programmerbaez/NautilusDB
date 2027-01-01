import type { QueryResult } from '$lib/types/database';

export function buildResultExport(result: QueryResult): Record<string, unknown> {
  if (result.type === 'multi') {
    return {
      format: 'nautilusdb-result',
      version: 1,
      type: 'multi',
      results: result.results.map((item) => buildResultExport(item))
    };
  }
  if (result.type === 'table') {
    return {
      format: 'nautilusdb-result',
      version: 1,
      type: 'table',
      columns: result.columns,
      rows: result.rows,
      affected: result.affected,
      hasMore: result.hasMore
    };
  }
  return {
    format: 'nautilusdb-result',
    version: 1,
    type: 'documents',
    documents: result.documents,
    hasMore: result.hasMore
  };
}

export function resultToJson(result: QueryResult): string {
  return `${JSON.stringify(buildResultExport(result), null, 2)}\n`;
}

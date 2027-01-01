import { expect, test } from '@playwright/test';
import { buildResultExport, resultToJson } from '../src/lib/results/export';
import { resultAt, resultsOf } from '../src/lib/results/result';
import type { QueryResult, SingleQueryResult } from '../src/lib/types/database';

const orders: SingleQueryResult = {
  type: 'table',
  columns: [{ name: 'id', typeName: 'bigint', kind: 'number' }],
  rows: [[{ kind: 'number', value: '1' }]],
  affected: 0,
  hasMore: false,
  edit: null
};

const customers: SingleQueryResult = {
  type: 'documents',
  documents: [{ id: 1, nombre: 'Ana' }],
  hasMore: false,
  edit: null
};

const multi: QueryResult = { type: 'multi', results: [orders, customers] };

test('los ayudantes de resultado exponen cada conjunto del script', () => {
  expect(resultsOf(null)).toEqual([]);
  expect(resultsOf(orders)).toEqual([orders]);
  expect(resultsOf(multi)).toEqual([orders, customers]);
  expect(resultAt(multi, 0)).toEqual(orders);
  expect(resultAt(multi, 1)).toEqual(customers);
  expect(resultAt(multi, 99)).toEqual(customers);
  expect(resultAt(multi, -3)).toEqual(orders);
  expect(resultAt(null, 0)).toBeNull();
});

test('la exportación de resultados conserva la estructura multi', () => {
  const exported = buildResultExport(multi);
  expect(exported).toEqual({
    format: 'nautilusdb-result',
    version: 1,
    type: 'multi',
    results: [
      {
        format: 'nautilusdb-result',
        version: 1,
        type: 'table',
        columns: orders.type === 'table' ? orders.columns : [],
        rows: orders.type === 'table' ? orders.rows : [],
        affected: 0,
        hasMore: false
      },
      {
        format: 'nautilusdb-result',
        version: 1,
        type: 'documents',
        documents: customers.type === 'documents' ? customers.documents : [],
        hasMore: false
      }
    ]
  });
  expect(JSON.parse(resultToJson(multi))).toEqual(exported);
  expect(resultToJson(orders)).toContain('"type": "table"');
});

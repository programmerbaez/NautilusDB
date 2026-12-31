import { expect, test } from '@playwright/test';
import {
  redisHashPairs,
  redisListValues,
  redisScalarString,
  redisSetMembers,
  redisStreamEntries,
  redisZsetRows
} from '../src/lib/edit/documents';
import {
  REDIS_HELP,
  redisBlockingCommand,
  redisWriteCommand,
  splitRedisCommand
} from '../src/lib/redis/commands';

test('parsers Redis interpretan listas, conjuntos, zsets, streams y escalares', () => {
  expect(redisListValues(['uno', 'dos', 3])).toEqual(['uno', 'dos', '3']);
  expect(redisListValues([['a', 'b']])).toEqual(['a', 'b']);
  expect(redisSetMembers(['web', 'movil'])).toEqual(['web', 'movil']);
  expect(redisSetMembers([['solo']])).toEqual(['solo']);

  expect(redisZsetRows(['ana', '10', 'luis', '20'])).toEqual([
    { member: 'ana', score: '10' },
    { member: 'luis', score: '20' }
  ]);
  expect(redisZsetRows([['ana', 10.5, 'luis', 20]])).toEqual([
    { member: 'ana', score: '10.5' },
    { member: 'luis', score: '20' }
  ]);
  expect(redisZsetRows(['ana', 'texto', 'luis'])).toEqual([
    { member: 'ana', score: null },
    { member: 'texto', score: null },
    { member: 'luis', score: null }
  ]);
  expect(redisZsetRows([])).toEqual([]);

  expect(
    redisStreamEntries([
      ['1-0', ['tipo', 'pedido', 'total', 10]],
      ['2-0', []]
    ])
  ).toEqual([
    {
      id: '1-0',
      fields: [
        { field: 'tipo', value: 'pedido' },
        { field: 'total', value: '10' }
      ]
    },
    { id: '2-0', fields: [] }
  ]);
  expect(
    redisStreamEntries([
      [
        ['1-0', ['campo', 'valor']]
      ]
    ])
  ).toEqual([{ id: '1-0', fields: [{ field: 'campo', value: 'valor' }] }]);
  expect(redisStreamEntries([['roto']])).toEqual([]);

  expect(redisScalarString(['hola "mundo"'])).toBe('hola "mundo"');
  expect(redisScalarString([[42]])).toBe('42');
  expect(redisScalarString([null])).toBe('');
  expect(redisScalarString([])).toBeNull();
  expect(redisScalarString([{ clave: true }])).toBeNull();
  expect(redisScalarString([1, 2])).toBeNull();

  expect(redisHashPairs(['campo', 'valor', 'n', 2])).toEqual([
    { field: 'campo', value: 'valor' },
    { field: 'n', value: '2' }
  ]);
});

test('comandos Redis detectan bloqueantes, escrituras y argumentos entre comillas', () => {
  expect(splitRedisCommand('HSET "mi hash" campo "valor con espacios"')).toEqual([
    'HSET',
    'mi hash',
    'campo',
    'valor con espacios'
  ]);
  expect(splitRedisCommand("SET 'clave' \"a \\\"b\\\"\"")).toEqual(['SET', 'clave', 'a "b"']);
  expect(splitRedisCommand('  GET   greeting  ')).toEqual(['GET', 'greeting']);
  expect(splitRedisCommand('')).toEqual([]);

  for (const command of [
    'SELECT 2',
    'select 2',
    'BLPOP queue 0',
    'BRPOP queue 0',
    'SUBSCRIBE eventos',
    'MONITOR',
    'WAIT 1 100',
    'XREAD BLOCK 0 STREAMS eventos $',
    'xreadgroup GROUP g c BLOCK 500 STREAMS eventos >'
  ]) {
    expect(redisBlockingCommand(command), command).not.toBeNull();
  }
  expect(redisBlockingCommand('XREAD STREAMS eventos 0-0')).toBeNull();
  expect(redisBlockingCommand('GET greeting')).toBeNull();
  expect(redisBlockingCommand('')).toBeNull();

  for (const command of [
    'SET greeting hola',
    'set greeting hola',
    'HSET profile:1 ciudad Lima',
    'DEL profile:1',
    'LPUSH queue tres',
    'ZADD ranking 10 ana',
    'XADD events * tipo pedido',
    'INCR contador',
    'EXPIRE greeting 60'
  ]) {
    expect(redisWriteCommand(command), command).not.toBeNull();
  }
  expect(redisWriteCommand('GET greeting')).toBeNull();
  expect(redisWriteCommand('HGETALL profile:1')).toBeNull();
  expect(redisWriteCommand('ZRANGE ranking 0 -1 WITHSCORES')).toBeNull();
  expect(redisWriteCommand('')).toBeNull();

  expect(REDIS_HELP.map((item) => item.example)).toContain('GET "clave"');
  expect(REDIS_HELP.map((item) => item.example)).toContain('XRANGE "eventos" - + COUNT 100');
  expect(new Set(REDIS_HELP.map((item) => item.example)).size).toBe(REDIS_HELP.length);
});

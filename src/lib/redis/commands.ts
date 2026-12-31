import type { MessageKey } from '$lib/i18n/catalog';

const BLOCKING = new Set([
  'SUBSCRIBE',
  'PSUBSCRIBE',
  'SSUBSCRIBE',
  'MONITOR',
  'BLPOP',
  'BRPOP',
  'BZPOPMIN',
  'BZPOPMAX',
  'BLMOVE',
  'BRPOPLPUSH',
  'BLMPOP',
  'BZMPOP',
  'WAIT',
  'WAITAOF',
  'SELECT'
]);

const WRITES = new Set([
  'SET',
  'MSET',
  'MSETNX',
  'SETEX',
  'PSETEX',
  'SETNX',
  'GETSET',
  'GETDEL',
  'GETEX',
  'APPEND',
  'INCR',
  'DECR',
  'INCRBY',
  'DECRBY',
  'INCRBYFLOAT',
  'HSET',
  'HMSET',
  'HSETNX',
  'HDEL',
  'HINCRBY',
  'HINCRBYFLOAT',
  'DEL',
  'UNLINK',
  'EXPIRE',
  'PEXPIRE',
  'EXPIREAT',
  'PEXPIREAT',
  'PERSIST',
  'RENAME',
  'RENAMENX',
  'MOVE',
  'COPY',
  'RESTORE',
  'LPUSH',
  'LPUSHX',
  'RPUSH',
  'RPUSHX',
  'LPOP',
  'RPOP',
  'LSET',
  'LREM',
  'LTRIM',
  'LINSERT',
  'LMOVE',
  'RPOPLPUSH',
  'SADD',
  'SREM',
  'SPOP',
  'SMOVE',
  'ZADD',
  'ZREM',
  'ZINCRBY',
  'ZREMRANGEBYRANK',
  'ZREMRANGEBYSCORE',
  'ZREMRANGEBYLEX',
  'ZPOPMIN',
  'ZPOPMAX',
  'ZUNIONSTORE',
  'ZINTERSTORE',
  'ZDIFFSTORE',
  'XADD',
  'XDEL',
  'XTRIM',
  'XGROUP',
  'XACK',
  'XCLAIM',
  'XAUTOCLAIM',
  'PFADD',
  'PFMERGE',
  'EVAL',
  'EVALSHA',
  'FCALL',
  'FLUSHDB',
  'FLUSHALL',
  'MULTI',
  'EXEC',
  'DISCARD',
  'WATCH',
  'CONFIG',
  'ACL',
  'SCRIPT'
]);

export interface RedisHelpExample {
  example: string;
  summaryKey: MessageKey;
}

export const REDIS_HELP: RedisHelpExample[] = [
  { example: 'GET "clave"', summaryKey: 'redis.cmd.get' },
  { example: 'SET "clave" "valor"', summaryKey: 'redis.cmd.set' },
  { example: 'HGETALL "hash"', summaryKey: 'redis.cmd.hgetall' },
  { example: 'HSET "hash" campo valor', summaryKey: 'redis.cmd.hset' },
  { example: 'LRANGE "lista" 0 -1', summaryKey: 'redis.cmd.lrange' },
  { example: 'LPUSH "lista" valor', summaryKey: 'redis.cmd.lpush' },
  { example: 'SMEMBERS "conjunto"', summaryKey: 'redis.cmd.smembers' },
  { example: 'SADD "conjunto" miembro', summaryKey: 'redis.cmd.sadd' },
  { example: 'ZRANGE "ranking" 0 -1 WITHSCORES', summaryKey: 'redis.cmd.zrange' },
  { example: 'ZADD "ranking" 10 miembro', summaryKey: 'redis.cmd.zadd' },
  { example: 'XRANGE "eventos" - + COUNT 100', summaryKey: 'redis.cmd.xrange' },
  { example: 'XADD "eventos" * campo valor', summaryKey: 'redis.cmd.xadd' },
  { example: 'DEL "clave"', summaryKey: 'redis.cmd.del' },
  { example: 'INCR "contador"', summaryKey: 'redis.cmd.incr' },
  { example: 'EXPIRE "clave" 60', summaryKey: 'redis.cmd.expire' },
  { example: 'TYPE "clave"', summaryKey: 'redis.cmd.type' },
  { example: 'SCAN 0 MATCH "sesion:*" COUNT 100', summaryKey: 'redis.cmd.scan' }
];

/** Divide el comando respetando comillas simples y dobles. */
export function splitRedisCommand(query: string): string[] {
  const args: string[] = [];
  let current: string | null = null;
  let quote: string | null = null;
  let escaped = false;
  for (const ch of query) {
    if (quote) {
      if (escaped) {
        current = (current ?? '') + ch;
        escaped = false;
      } else if (quote === '"' && ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      } else {
        current = (current ?? '') + ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current ??= '';
    } else if (/\s/.test(ch)) {
      if (current !== null) {
        args.push(current);
        current = null;
      }
    } else {
      current = (current ?? '') + ch;
    }
  }
  if (current !== null) args.push(current);
  return args;
}

function commandArgs(query: string): { name: string; args: string[] } | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  const args = splitRedisCommand(trimmed);
  if (!args.length) return null;
  return { name: args[0].toUpperCase(), args: args.slice(1) };
}

export function redisBlockingCommand(query: string): string | null {
  const parsed = commandArgs(query);
  if (!parsed) return null;
  if (BLOCKING.has(parsed.name)) return parsed.name;
  if (
    (parsed.name === 'XREAD' || parsed.name === 'XREADGROUP') &&
    parsed.args.some((arg) => arg.toUpperCase() === 'BLOCK')
  ) {
    return parsed.name;
  }
  return null;
}

export function redisWriteCommand(query: string): string | null {
  const parsed = commandArgs(query);
  if (!parsed) return null;
  return WRITES.has(parsed.name) ? parsed.name : null;
}

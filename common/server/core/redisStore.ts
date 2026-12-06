import { redis } from '@devvit/web/server';
import type { Store } from './store.ts';

export const redisStore: Store = {
  get: (key) => redis.get(key),
  set: async (key, value) => {
    await redis.set(key, value);
  },
  hGet: (key, field) => redis.hGet(key, field),
  hGetAll: (key) => redis.hGetAll(key),
  hKeys: (key) => redis.hKeys(key),
  hSet: async (key, fields) => {
    await redis.hSet(key, fields);
  },
  hSetIfAbsent: async (key, field, value) =>
    (await redis.hSetNX(key, field, value)) === 1,
  hMGet: async (key, fields) =>
    (await redis.hMGet(key, fields)).map((value) => value ?? undefined),
  del: async (keys) => {
    if (keys.length > 0) await redis.del(...keys);
  },
  zRem: async (key, members) => {
    await redis.zRem(key, members);
  },
  hDel: async (key, fields) => {
    await redis.hDel(key, fields);
  },
  zAdd: async (key, member, score) => {
    await redis.zAdd(key, { member, score });
  },
  zScore: (key, member) => redis.zScore(key, member),
  zRank: (key, member) => redis.zRank(key, member),
  zCard: (key) => redis.zCard(key),
  zLowest: (key, count) => redis.zRange(key, 0, count - 1, { by: 'rank' }),
  transact: async (watchKeys, build) => {
    const tx = await redis.watch(...watchKeys);
    let ops;
    try {
      ops = await build();
    } catch (error) {
      await tx.unwatch();
      throw error;
    }
    if (!ops) {
      await tx.unwatch();
      return false;
    }
    await tx.multi();
    for (const op of ops) {
      if (op.kind === 'set') await tx.set(op.key, op.value);
      else if (op.kind === 'hSet') await tx.hSet(op.key, op.fields);
      else if (op.kind === 'zAdd') {
        await tx.zAdd(op.key, { member: op.member, score: op.score });
      } else if (op.kind === 'zRem') await tx.zRem(op.key, [op.member]);
      else if (op.kind === 'hDel') await tx.hDel(op.key, [op.field]);
      else await tx.del(op.key);
    }
    // The result of EXEC after a lost WATCH is not documented for Devvit. A null or undefined
    // result, an empty array, or an array of only nulls is taken to mean "not committed", as
    // in Redis itself. If that guess is wrong the caller re-reads its data and carries on from
    // what is stored, so a misreport is harmless. A thrown error is also reported as false.
    try {
      const results: unknown = await tx.exec();
      return (
        Array.isArray(results) &&
        results.some((entry: unknown) => entry !== null && entry !== undefined)
      );
    } catch {
      return false;
    }
  },
};

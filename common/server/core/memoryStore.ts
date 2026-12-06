import type { ScoredMember, Store, StoreOp } from './store.ts';

export type MemoryStore = Store & {
  /** Runs after `build` finishes inside the next transact call. For testing races. */
  onBeforeCommit: (hook: (() => Promise<void>) | null) => void;
};

const compareScored = (a: ScoredMember, b: ScoredMember): number =>
  a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0);

export const createMemoryStore = (): MemoryStore => {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  const versions = new Map<string, number>();
  let beforeCommit: (() => Promise<void>) | null = null;

  const touch = (key: string): void => {
    versions.set(key, (versions.get(key) ?? 0) + 1);
  };
  const versionOf = (key: string): number => versions.get(key) ?? 0;

  const hashFor = (key: string): Map<string, string> => {
    const existing = hashes.get(key);
    if (existing) return existing;
    const created = new Map<string, string>();
    hashes.set(key, created);
    return created;
  };
  const zsetFor = (key: string): Map<string, number> => {
    const existing = zsets.get(key);
    if (existing) return existing;
    const created = new Map<string, number>();
    zsets.set(key, created);
    return created;
  };
  const sorted = (key: string): ScoredMember[] =>
    [...(zsets.get(key) ?? new Map<string, number>())]
      .map(([member, score]) => ({ member, score }))
      .sort(compareScored);

  const set = (key: string, value: string): void => {
    strings.set(key, value);
    touch(key);
  };
  const hSet = (key: string, fields: Record<string, string>): void => {
    const hash = hashFor(key);
    for (const [field, value] of Object.entries(fields)) hash.set(field, value);
    touch(key);
  };
  const zAdd = (key: string, member: string, score: number): void => {
    zsetFor(key).set(member, score);
    touch(key);
  };

  const apply = (op: StoreOp): void => {
    if (op.kind === 'set') set(op.key, op.value);
    else if (op.kind === 'hSet') hSet(op.key, op.fields);
    else if (op.kind === 'zAdd') zAdd(op.key, op.member, op.score);
    else if (op.kind === 'zRem') {
      zsets.get(op.key)?.delete(op.member);
      touch(op.key);
    } else if (op.kind === 'hDel') {
      hashes.get(op.key)?.delete(op.field);
      touch(op.key);
    } else {
      strings.delete(op.key);
      hashes.delete(op.key);
      zsets.delete(op.key);
      touch(op.key);
    }
  };

  return {
    onBeforeCommit: (hook) => {
      beforeCommit = hook;
    },
    get: (key) => Promise.resolve(strings.get(key)),
    set: (key, value) => {
      set(key, value);
      return Promise.resolve();
    },
    hGet: (key, field) => Promise.resolve(hashes.get(key)?.get(field)),
    hGetAll: (key) =>
      Promise.resolve(Object.fromEntries(hashes.get(key) ?? new Map())),
    hKeys: (key) => Promise.resolve([...(hashes.get(key)?.keys() ?? [])]),
    hSet: (key, fields) => {
      hSet(key, fields);
      return Promise.resolve();
    },
    hSetIfAbsent: (key, field, value) => {
      const hash = hashFor(key);
      if (hash.has(field)) return Promise.resolve(false);
      hash.set(field, value);
      touch(key);
      return Promise.resolve(true);
    },
    hMGet: (key, fields) =>
      Promise.resolve(fields.map((field) => hashes.get(key)?.get(field))),
    del: (keys) => {
      for (const key of keys) {
        strings.delete(key);
        hashes.delete(key);
        zsets.delete(key);
        touch(key);
      }
      return Promise.resolve();
    },
    zRem: (key, members) => {
      const zset = zsets.get(key);
      for (const member of members) zset?.delete(member);
      touch(key);
      return Promise.resolve();
    },
    hDel: (key, fields) => {
      const hash = hashes.get(key);
      for (const field of fields) hash?.delete(field);
      touch(key);
      return Promise.resolve();
    },
    zAdd: (key, member, score) => {
      zAdd(key, member, score);
      return Promise.resolve();
    },
    zScore: (key, member) => Promise.resolve(zsets.get(key)?.get(member)),
    zRank: (key, member) => {
      const index = sorted(key).findIndex((entry) => entry.member === member);
      return Promise.resolve(index === -1 ? undefined : index);
    },
    zCard: (key) => Promise.resolve(zsets.get(key)?.size ?? 0),
    zLowest: (key, count) => Promise.resolve(sorted(key).slice(0, count)),
    transact: async (watchKeys, build) => {
      const seen = watchKeys.map((key) => versionOf(key));
      const ops = await build();
      if (!ops) return false;
      const hook = beforeCommit;
      beforeCommit = null;
      if (hook) await hook();
      if (watchKeys.some((key, index) => versionOf(key) !== seen[index])) {
        return false;
      }
      for (const op of ops) apply(op);
      return true;
    },
  };
};

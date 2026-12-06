// The small key-value surface the game logic needs. Implemented by Redis in production
// (redisStore.ts) and by a Map in tests and local play (memoryStore.ts).

export type StoreOp =
  | { kind: 'set'; key: string; value: string }
  | { kind: 'hSet'; key: string; fields: Record<string, string> }
  | { kind: 'zAdd'; key: string; member: string; score: number }
  | { kind: 'zRem'; key: string; member: string }
  | { kind: 'hDel'; key: string; field: string }
  /** Deletes a whole key of any type. */
  | { kind: 'del'; key: string };

export type ScoredMember = { member: string; score: number };

export type Store = {
  get: (key: string) => Promise<string | undefined>;
  set: (key: string, value: string) => Promise<void>;
  hGet: (key: string, field: string) => Promise<string | undefined>;
  hGetAll: (key: string) => Promise<Record<string, string>>;
  /** The names of the hash's fields. */
  hKeys: (key: string) => Promise<string[]>;
  hSet: (key: string, fields: Record<string, string>) => Promise<void>;
  /** Sets the field only if it does not exist yet. Returns true if this call set it. */
  hSetIfAbsent: (key: string, field: string, value: string) => Promise<boolean>;
  /** Values for the given fields, in order; undefined for fields that do not exist. */
  hMGet: (key: string, fields: string[]) => Promise<(string | undefined)[]>;
  hDel: (key: string, fields: string[]) => Promise<void>;
  /** Deletes whole keys of any type. */
  del: (keys: string[]) => Promise<void>;
  zAdd: (key: string, member: string, score: number) => Promise<void>;
  zRem: (key: string, members: string[]) => Promise<void>;
  zScore: (key: string, member: string) => Promise<number | undefined>;
  /** 0-based position by ascending score. */
  zRank: (key: string, member: string) => Promise<number | undefined>;
  zCard: (key: string) => Promise<number>;
  /** The lowest-scoring members, in ascending order. */
  zLowest: (key: string, count: number) => Promise<ScoredMember[]>;
  /**
   * Optimistic transaction. Watches `watchKeys`, runs `build` (which may read through this
   * store), then applies the returned operations atomically. If any watched key changed
   * since the watch began, or `build` returns null, nothing is applied.
   * Returns true if the operations were applied. A false result means "not known to have been
   * applied": the Redis implementation cannot always tell a lost WATCH race from an applied
   * transaction, so callers re-read their data after a false result.
   */
  transact: (
    watchKeys: string[],
    build: () => Promise<StoreOp[] | null>
  ) => Promise<boolean>;
};

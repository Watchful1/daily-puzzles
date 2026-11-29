import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GuessResponse, TernIds } from '../../shared/api.ts';
import type { QueueStatus } from './guessQueue.ts';
import {
  MAX_INTERNAL_FAILURES,
  createGuessQueue,
  defaultBackoffMs,
} from './guessQueue.ts';

const T1: TernIds = [1, 2, 3];
const T2: TernIds = [4, 5, 6];
const T3: TernIds = [7, 8, 9];

const response = (found: TernIds[]): GuessResponse => ({
  results: found.map(() => 'found'),
  found,
  foundAtMs: found.map((_, i) => (i + 1) * 1000),
  completed: null,
});

/** Lets queued promise callbacks run. */
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

/** A promise that resolves when `release` is called. */
const gate = () => {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};

const NETWORK = new Error('network');
const INTERNAL = new Error('internal');
const REJECTED = new Error('rejected');

type Plan = Error | null;

/** A queue over a fake server. `plan` gives the outcome of each request in turn. */
const setup = (plan: Plan[] = []) => {
  const batches: TernIds[][] = [];
  const responses: GuessResponse[] = [];
  const dropped: TernIds[][] = [];
  const sleeps: number[] = [];
  const statuses: QueueStatus[] = [];
  const server: TernIds[] = [];
  const queue = createGuessQueue({
    send: async (terns) => {
      batches.push(terns);
      const planned = plan.shift();
      if (planned) throw planned;
      server.push(...terns);
      return response([...server]);
    },
    onResponse: (r) => responses.push(r),
    isRetryable: (error) => error === NETWORK || error === INTERNAL,
    isInternal: (error) => error === INTERNAL,
    onDropped: (terns) => dropped.push(terns),
    onStatus: (status) => statuses.push(status),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { queue, batches, responses, dropped, sleeps, statuses };
};

void test('the first tern goes straight out and later ones wait for it', async () => {
  const { queue, batches, responses } = setup();
  queue.push(T1, 0);
  queue.push(T2, 0);
  queue.push(T3, 0);
  await settle();
  assert.deepEqual(batches, [[T1], [T2, T3]]);
  assert.equal(responses.length, 2);
  assert.deepEqual(queue.pending(), []);
  assert.equal(queue.status(), 'idle');
});

void test('terns found while a request is in flight go in the next request, oldest first', async () => {
  const slow = gate();
  const batches: TernIds[][] = [];
  const queue = createGuessQueue({
    send: async (terns) => {
      batches.push(terns);
      if (batches.length === 1) await slow.promise;
      return response(terns);
    },
    onResponse: () => {},
    isRetryable: () => false,
    onDropped: () => {},
    sleep: async () => {},
  });
  queue.push(T1, 0);
  await settle();
  queue.push(T2, 0);
  queue.push(T3, 0);
  await settle();
  assert.deepEqual(batches, [[T1]]);
  assert.deepEqual(queue.pending(), [T1, T2, T3]);
  slow.release();
  await settle();
  assert.deepEqual(batches, [[T1], [T2, T3]]);
  assert.deepEqual(queue.pending(), []);
});

void test('a retry carries every tern unconfirmed at that moment', async () => {
  const wait = gate();
  const batches: TernIds[][] = [];
  let calls = 0;
  const queue = createGuessQueue({
    send: async (terns) => {
      batches.push(terns);
      calls += 1;
      if (calls === 1) throw NETWORK;
      return response(terns);
    },
    onResponse: () => {},
    isRetryable: () => true,
    onDropped: () => {},
    sleep: () => wait.promise,
  });
  queue.push(T1, 0);
  await settle();
  assert.equal(queue.status(), 'retrying');
  queue.push(T2, 0);
  queue.push(T3, 0);
  wait.release();
  await settle();
  assert.deepEqual(batches, [[T1], [T1, T2, T3]]);
  assert.deepEqual(queue.pending(), []);
});

void test('backs off 250 ms, 500 ms, 1 s, 2 s, then 4 s', async () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 9].map(defaultBackoffMs),
    [250, 500, 1000, 2000, 4000, 4000, 4000]
  );
  const { queue, batches, sleeps } = setup([
    NETWORK,
    NETWORK,
    NETWORK,
    NETWORK,
    NETWORK,
    NETWORK,
  ]);
  queue.push(T1, 0);
  await settle();
  assert.equal(batches.length, 7);
  assert.deepEqual(sleeps, [250, 500, 1000, 2000, 4000, 4000]);
  assert.equal(queue.status(), 'idle');
});

void test('stops after six internal errors in a row and restarts on request', async () => {
  const plan: Plan[] = Array.from(
    { length: MAX_INTERNAL_FAILURES },
    () => INTERNAL
  );
  const { queue, batches, sleeps, statuses } = setup(plan);
  queue.push(T1, 0);
  await settle();
  assert.equal(batches.length, MAX_INTERNAL_FAILURES);
  assert.equal(sleeps.length, MAX_INTERNAL_FAILURES - 1);
  assert.equal(queue.status(), 'failed');
  assert.deepEqual(queue.pending(), [T1]);

  // A tern found while failed waits for the restart.
  queue.push(T2, 0);
  await settle();
  assert.equal(batches.length, MAX_INTERNAL_FAILURES);
  assert.deepEqual(queue.pending(), [T1, T2]);

  queue.restart();
  await settle();
  assert.deepEqual(batches[MAX_INTERNAL_FAILURES], [T1, T2]);
  assert.equal(queue.status(), 'idle');
  assert.deepEqual(queue.pending(), []);
  assert.equal(statuses.at(-2), 'sending');
  assert.equal(statuses.at(-1), 'idle');
});

void test('internal errors broken up by other failures do not reach the cap', async () => {
  const plan: Plan[] = [
    INTERNAL,
    INTERNAL,
    INTERNAL,
    NETWORK,
    INTERNAL,
    INTERNAL,
    INTERNAL,
  ];
  const { queue, batches } = setup(plan);
  queue.push(T1, 0);
  await settle();
  assert.equal(batches.length, 8);
  assert.equal(queue.status(), 'idle');
  assert.deepEqual(queue.pending(), []);
});

void test('restart does nothing unless the queue has failed', async () => {
  const { queue, batches } = setup();
  queue.restart();
  queue.push(T1, 0);
  await settle();
  queue.restart();
  await settle();
  assert.deepEqual(batches, [[T1]]);
});

void test('a final error drops that batch and the next terns still go out', async () => {
  const { queue, batches, dropped, responses } = setup([REJECTED]);
  queue.push(T1, 0);
  queue.push(T2, 0);
  await settle();
  assert.deepEqual(batches, [[T1], [T2]]);
  assert.deepEqual(dropped, [[T1]]);
  assert.equal(responses.length, 1);
  assert.deepEqual(queue.pending(), []);
});

void test('ignores a duplicate of a tern already queued', async () => {
  const { queue, batches } = setup();
  queue.push(T1, 0);
  queue.push([...T1], 0);
  await settle();
  assert.deepEqual(batches, [[T1]]);
});

void test('can be pushed to again after going idle', async () => {
  const { queue, batches } = setup();
  queue.push(T1, 0);
  await settle();
  queue.push(T2, 0);
  await settle();
  assert.deepEqual(batches, [[T1], [T2]]);
});

void test('stop halts processing, keeps queued items pending and ignores later pushes', async () => {
  const slow = gate();
  const batches: TernIds[][] = [];
  const responses: GuessResponse[] = [];
  const queue = createGuessQueue({
    send: async (terns) => {
      batches.push(terns);
      await slow.promise;
      return response(terns);
    },
    onResponse: (r) => responses.push(r),
    isRetryable: () => false,
    onDropped: () => {},
    sleep: async () => {},
  });
  queue.push(T1, 0);
  queue.push(T2, 0);
  await settle();
  assert.deepEqual(batches, [[T1]]);

  queue.stop();
  slow.release();
  await settle();
  queue.push(T3, 0);
  await settle();

  assert.deepEqual(batches, [[T1]]);
  assert.deepEqual(responses, []);
  assert.deepEqual(queue.pending(), [T1, T2]);
});

void test('status goes sending, retrying, idle across a retried batch', async () => {
  const { queue, statuses } = setup([NETWORK]);
  assert.equal(queue.status(), 'idle');
  queue.push(T1, 0);
  await settle();
  assert.deepEqual(statuses, ['sending', 'retrying', 'idle']);
});

void test('status returns to idle after a batch is dropped', async () => {
  const { queue, statuses } = setup([REJECTED]);
  queue.push(T1, 0);
  await settle();
  assert.deepEqual(statuses, ['sending', 'idle']);
});

void test('each batch carries the stopwatch reading of every tern, in the same order', async () => {
  const slow = gate();
  const sent: { terns: TernIds[]; atMs: number[] }[] = [];
  const queue = createGuessQueue({
    send: async (terns, atMs) => {
      sent.push({ terns, atMs });
      if (sent.length === 1) await slow.promise;
      return response(terns);
    },
    onResponse: () => {},
    isRetryable: () => false,
    onDropped: () => {},
    sleep: async () => {},
  });
  queue.push(T1, 1200);
  await settle();
  queue.push(T2, 3400);
  queue.push(T3, 5600);
  // A tern already queued keeps its first reading.
  queue.push(T2, 9999);
  slow.release();
  await settle();
  assert.deepEqual(sent, [
    { terns: [T1], atMs: [1200] },
    { terns: [T2, T3], atMs: [3400, 5600] },
  ]);
});

void test('a retry resends the same readings', async () => {
  const sent: number[][] = [];
  let calls = 0;
  const queue = createGuessQueue({
    send: async (terns, atMs) => {
      sent.push(atMs);
      calls += 1;
      if (calls === 1) throw NETWORK;
      return response(terns);
    },
    onResponse: () => {},
    isRetryable: () => true,
    onDropped: () => {},
    sleep: async () => {},
  });
  queue.push(T1, 700);
  queue.push(T2, 1500);
  await settle();
  assert.deepEqual(sent, [[700], [700, 1500]]);
});

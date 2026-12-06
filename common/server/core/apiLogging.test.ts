import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TERN } from '../../shared/apps.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { DATE, setupApi } from './apiHarness.ts';

/** Runs `run` and gives back the lines it sent to console.log and console.error. */
const captured = async (run: () => Promise<void>) => {
  const logs: string[] = [];
  const errors: string[] = [];
  const original = { log: console.log, error: console.error };
  console.log = (...args: unknown[]) => void logs.push(args.join(' '));
  console.error = (...args: unknown[]) => void errors.push(args.join(' '));
  try {
    await run();
  } finally {
    console.log = original.log;
    console.error = original.error;
  }
  return { logs, errors };
};

void test('a game leaves a line for the start, each guess and the finish', async () => {
  const { send, clock } = await setupApi();
  const terns = findTerns(generateBoard(TERN, DATE));
  const { logs, errors } = await captured(async () => {
    await send('POST', '/start', { user: 'alice', body: {} });
    clock.now += 30_000;
    await send('POST', '/guess', {
      user: 'alice',
      body: { terns, atMs: terns.map((_, index) => (index + 1) * 1000) },
    });
  });
  assert.deepEqual(errors, []);
  const who = 'user=t2_alice name=alice puzzle=1 post=t3_test';
  assert.deepEqual(logs, [
    `[start] path=/start ${who} startedAt=${clock.now - 30_000}`,
    `[guess] path=/guess ${who} results=found,found,found,found,found,found found=6`,
    `[finish] path=/guess ${who} timeMs=30000 hints=0 rank=1 players=1 streak=1`,
  ]);
});

void test('a refused request leaves a line with its status, code and message', async () => {
  const { send } = await setupApi();
  const { logs, errors } = await captured(async () => {
    await send('POST', '/guess', { user: 'alice', body: { terns: 'no' } });
    await send('POST', '/share', {
      body: { message: null, preview: 'x' },
    });
  });
  assert.deepEqual(errors, []);
  assert.equal(logs.length, 2);
  assert.match(
    logs[0] ?? '',
    /^\[api_fail\] path=\/guess user=t2_alice name=alice puzzle=1 post=t3_test status=400 code=bad_request message="Send /
  );
  assert.equal(
    logs[1],
    '[api_fail] path=/share puzzle=1 post=t3_test status=401 code=unauthorized message="Log in to share your time"'
  );
});

void test('a problem reported by the browser is logged as an error, logged in or not', async () => {
  const { send } = await setupApi();
  const { logs, errors } = await captured(async () => {
    const sent = await send('POST', '/client-error', {
      user: 'alice',
      body: {
        where: 'render',
        message: 'TypeError: x is null',
        stack: `at Board\n${'x'.repeat(3000)}`,
      },
    });
    assert.deepEqual(sent, { status: 200, json: { status: 'ok' } });
    const junk = await send('POST', '/client-error', { raw: 'not json' });
    assert.equal(junk.status, 200);
  });
  assert.deepEqual(logs, []);
  assert.equal(errors.length, 2);
  assert.match(
    errors[0] ?? '',
    /^\[client_error\] user=t2_alice name=alice post=t3_test where=render message="TypeError: x is null" stack="at Board\\nx+"$/
  );
  assert.ok((errors[0] ?? '').length < 1400);
  assert.equal(errors[1], '[client_error] post=t3_test');
});

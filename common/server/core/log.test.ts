import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorText, logLine } from './log.ts';

void test('a log line is the event, then key=value for each field that has a value', () => {
  assert.equal(logLine('start'), '[start]');
  assert.equal(
    logLine('finish', {
      user: 't2_abc',
      name: 'some-one',
      puzzle: 4,
      timeMs: 43_000,
      ranked: true,
      rank: null,
      note: undefined,
    }),
    '[finish] user=t2_abc name=some-one puzzle=4 timeMs=43000 ranked=true'
  );
});

void test('values with spaces, quotes or nothing in them are written as JSON strings', () => {
  assert.equal(
    logLine('api_fail', {
      message: 'Log in to play',
      code: '',
      path: '/api/guess',
    }),
    '[api_fail] message="Log in to play" code="" path=/api/guess'
  );
  assert.equal(logLine('x', { text: 'a "b"\nc' }), '[x] text="a \\"b\\"\\nc"');
});

void test('the text of an error is one line and not too long', () => {
  assert.equal(
    errorText(new TypeError('bad\n  thing')),
    'TypeError: bad thing'
  );
  assert.equal(errorText('plain'), 'plain');
  assert.equal(errorText(new Error('x'.repeat(900))).length, 500);
});

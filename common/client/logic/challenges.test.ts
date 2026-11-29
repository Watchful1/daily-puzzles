import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChallengeInfo } from '../../shared/api.ts';
import {
  checkChallengeName,
  fastestFirst,
  incomingReadyLine,
  incomingResult,
  incomingSummary,
  outgoingLine,
  outgoingSummary,
} from './challenges.ts';

const sent = (
  result: ChallengeInfo['result'],
  theirTimeMs: number | null,
  username = 'friend'
): ChallengeInfo => ({
  username,
  result,
  theirTimeMs,
  avatarUrl: null,
});

// Challenges the player sent

void test('a pending challenge is waiting', () => {
  assert.equal(
    outgoingLine(sent('pending', null), 83_400),
    'u/friend: waiting'
  );
});

void test('a won challenge shows both times', () => {
  assert.equal(
    outgoingLine(sent('won', 100_000), 83_400),
    'u/friend: you won, 1:23.4 vs 1:40.0'
  );
});

void test('a lost challenge shows both times', () => {
  assert.equal(
    outgoingLine(sent('lost', 70_000), 83_400),
    'u/friend: you lost, 1:23.4 vs 1:10.0'
  );
});

void test('a tied challenge shows the shared time', () => {
  assert.equal(
    outgoingLine(sent('tied', 83_450), 83_400),
    'u/friend: tied at 1:23.4'
  );
});

void test('a finished challenge with no recorded time still reads', () => {
  assert.equal(outgoingLine(sent('won', null), 83_400), 'u/friend: you won');
});

void test('summary of the challenges sent: none, one, several', () => {
  assert.equal(outgoingSummary([], 1000), null);
  assert.equal(
    outgoingSummary([sent('pending', null)], 1000),
    'u/friend: waiting'
  );
  assert.equal(
    outgoingSummary(
      [
        sent('won', 9000, 'a'),
        sent('pending', null, 'b'),
        sent('lost', 500, 'c'),
      ],
      1000
    ),
    '3 challenges: 1 won, 1 lost, 1 waiting'
  );
  assert.equal(
    outgoingSummary([sent('tied', 1000, 'a'), sent('tied', 1000, 'b')], 1000),
    '2 challenges: 2 tied'
  );
});

// Challenges the player got

void test('the fastest challenger comes first', () => {
  const list = [
    { username: 'b', timeMs: 50_000, avatarUrl: null },
    { username: 'a', timeMs: 38_400, avatarUrl: null },
    { username: 'c', timeMs: 41_000, avatarUrl: null },
  ];
  assert.deepEqual(
    fastestFirst(list).map((c) => c.username),
    ['a', 'c', 'b']
  );
  assert.equal(list[0]?.username, 'b', 'the input is not reordered');
});

void test('ready line: none, one and several challengers', () => {
  assert.equal(incomingReadyLine([]), null);
  assert.equal(
    incomingReadyLine([
      { username: 'quickfox', timeMs: 38_400, avatarUrl: null },
    ]),
    'u/quickfox challenged you: beat 0:38.4'
  );
  assert.equal(
    incomingReadyLine([
      { username: 'slow', timeMs: 90_000, avatarUrl: null },
      { username: 'quickfox', timeMs: 38_400, avatarUrl: null },
      { username: 'mid', timeMs: 60_000, avatarUrl: null },
    ]),
    'u/quickfox challenged you: beat 0:38.4 (and 2 more)'
  );
});

void test('beating a challenger says by how much', () => {
  const result = incomingResult(
    { username: 'quickfox', timeMs: 38_400, avatarUrl: null },
    35_200
  );
  assert.equal(result.beat, true);
  assert.equal(result.line, 'You beat u/quickfox by 3.2 s');
});

void test('a gap of a minute or more reads as a time', () => {
  assert.equal(
    incomingResult({ username: 'q', timeMs: 130_000, avatarUrl: null }, 60_000)
      .line,
    'You beat u/q by 1:10.0'
  );
});

void test('the gap is measured in displayed tenths', () => {
  // 38.45 s shows as 0:38.4 and 38.40 shows as 0:38.4: a tie, not a win.
  assert.equal(
    incomingResult({ username: 'q', timeMs: 38_450, avatarUrl: null }, 38_400)
      .line,
    'You tied u/q at 0:38.4'
  );
  assert.equal(
    incomingResult({ username: 'q', timeMs: 38_500, avatarUrl: null }, 38_599)
      .line,
    'You tied u/q at 0:38.5'
  );
  assert.equal(
    incomingResult({ username: 'q', timeMs: 38_500, avatarUrl: null }, 38_300)
      .line,
    'You beat u/q by 0.2 s'
  );
});

void test("a faster challenger's time stands", () => {
  const result = incomingResult(
    { username: 'quickfox', timeMs: 38_400, avatarUrl: null },
    50_000
  );
  assert.equal(result.beat, false);
  assert.equal(result.line, "u/quickfox's 0:38.4 stands");
});

void test('incoming summary: one challenger gives the line, several give a count', () => {
  assert.equal(incomingSummary([], 1000), null);
  assert.equal(
    incomingSummary(
      [{ username: 'q', timeMs: 38_400, avatarUrl: null }],
      50_000
    ),
    "u/q's 0:38.4 stands"
  );
  const three = [
    { username: 'a', timeMs: 40_000, avatarUrl: null },
    { username: 'b', timeMs: 60_000, avatarUrl: null },
    { username: 'c', timeMs: 20_000, avatarUrl: null },
  ];
  assert.equal(incomingSummary(three, 30_000), 'You beat 2 of 3 challengers');
  assert.equal(incomingSummary(three, 10_000), 'You beat all 3 challengers');
  assert.equal(incomingSummary(three, 99_000), 'You beat 0 of 3 challengers');
});

// Username validation

void test('an empty field is neither valid nor an error', () => {
  assert.deepEqual(checkChallengeName('', 'me_user', []), { status: 'empty' });
  assert.deepEqual(checkChallengeName('   ', 'me_user', []), {
    status: 'empty',
  });
});

void test('name, u/name and /u/name are accepted', () => {
  for (const raw of ['quickfox', 'u/quickfox', '/u/quickfox', ' U/quickfox ']) {
    assert.deepEqual(checkChallengeName(raw, 'me_user', []), {
      status: 'ok',
      name: 'quickfox',
    });
  }
});

void test('names that are too short, too long or have bad characters are invalid', () => {
  for (const raw of [
    'ab',
    'a'.repeat(21),
    'has space',
    'bad!name',
    'u/',
    '/u/ab',
  ]) {
    assert.equal(checkChallengeName(raw, 'me_user', []).status, 'invalid', raw);
  }
  assert.equal(checkChallengeName('a'.repeat(20), 'me_user', []).status, 'ok');
  assert.equal(checkChallengeName('abc', 'me_user', []).status, 'ok');
  assert.equal(checkChallengeName('a-b_c', 'me_user', []).status, 'ok');
});

void test("the player's own name is refused whatever the case or prefix", () => {
  for (const raw of ['Me_User', 'u/me_user', '/u/ME_USER']) {
    assert.equal(checkChallengeName(raw, 'me_user', []).status, 'self', raw);
  }
});

void test('a user already challenged on this puzzle is refused', () => {
  const check = checkChallengeName('PETE_the_cat', 'me_user', ['pete_the_cat']);
  assert.equal(check.status, 'repeat');
  assert.equal(
    checkChallengeName('someone', 'me_user', ['pete_the_cat']).status,
    'ok'
  );
});

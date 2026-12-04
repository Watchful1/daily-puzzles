import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_MESSAGE_LENGTH } from '../../shared/constants.ts';
import {
  challengeCommentText,
  cleanMessage,
  shareCommentText,
} from '../../shared/format.ts';
import type { ErrorCode } from '../../shared/api.ts';
import {
  canPost,
  challengeFailure,
  limitMessage,
  messageForRequest,
  messageLength,
  postButtonLabel,
  postFlowReduce,
  postFlowStart,
  previewParagraphs,
  shareFailure,
} from './postFlow.ts';
import { TERN } from '../../shared/apps.ts';

// The share_changed flow as a state machine

void test('the flow starts editing with no notice and may post', () => {
  assert.equal(postFlowStart.phase, 'editing');
  assert.equal(canPost(postFlowStart, true), true);
  assert.equal(canPost(postFlowStart, false), false);
});

void test('submit moves to posting, and a second submit changes nothing (one post per tap)', () => {
  const posting = postFlowReduce(postFlowStart, { type: 'submit' });
  assert.equal(posting.phase, 'posting');
  assert.equal(canPost(posting, true), false);
  assert.equal(postFlowReduce(posting, { type: 'submit' }), posting);
  assert.equal(postButtonLabel(posting, 'Post'), 'Posting…');
  assert.equal(postButtonLabel(postFlowStart, 'Post'), 'Post');
});

void test('share_changed swaps in the server text, asks again and does not post by itself', () => {
  const posting = postFlowReduce(postFlowStart, { type: 'submit' });
  const changed = postFlowReduce(posting, {
    type: 'changed',
    text: 'new text',
  });
  assert.equal(changed.phase, 'editing');
  assert.equal(changed.serverText, 'new text');
  assert.deepEqual(changed.notice, { kind: 'changed' });
  assert.equal(canPost(changed, true), true);
  // Confirming again posts the new text.
  assert.equal(postFlowReduce(changed, { type: 'submit' }).phase, 'posting');
});

void test('editing after a change goes back to the locally built preview', () => {
  const changed = postFlowReduce(postFlowStart, { type: 'changed', text: 'x' });
  assert.deepEqual(postFlowReduce(changed, { type: 'edit' }), postFlowStart);
});

void test('an edit while posting is ignored, and an edit with nothing to clear changes nothing', () => {
  const posting = postFlowReduce(postFlowStart, { type: 'submit' });
  assert.equal(postFlowReduce(posting, { type: 'edit' }), posting);
  assert.equal(postFlowReduce(postFlowStart, { type: 'edit' }), postFlowStart);
});

void test('a failure returns to editing with its message, which an edit clears', () => {
  const posting = postFlowReduce(postFlowStart, { type: 'submit' });
  const failed = postFlowReduce(posting, {
    type: 'failed',
    message: 'Try again',
  });
  assert.equal(failed.phase, 'editing');
  assert.deepEqual(failed.notice, { kind: 'error', message: 'Try again' });
  assert.equal(postFlowReduce(failed, { type: 'edit' }).notice, null);
  assert.equal(postFlowReduce(failed, { type: 'submit' }).notice, null);
});

// Mapping server errors

const input = (code: ErrorCode | null, detail: string | null = null) => ({
  code,
  detail,
  message: 'server words',
});

void test('share errors map to the dialog behaviour', () => {
  assert.deepEqual(shareFailure(input('share_changed', 'T')), {
    kind: 'changed',
    text: 'T',
  });
  assert.deepEqual(shareFailure(input('already_shared')), {
    kind: 'already_shared',
  });
  assert.deepEqual(shareFailure(input('share_unavailable')), {
    kind: 'unavailable',
  });
  assert.deepEqual(shareFailure(input('retry')), {
    kind: 'message',
    message: 'Try again',
  });
  assert.deepEqual(shareFailure(input('internal')), {
    kind: 'message',
    message: 'server words',
  });
  assert.deepEqual(shareFailure(input(null)), {
    kind: 'message',
    message: 'server words',
  });
});

void test('share_changed without a detail is shown as a plain error', () => {
  assert.deepEqual(shareFailure(input('share_changed', null)), {
    kind: 'message',
    message: 'server words',
  });
});

void test('every challenge error code has a clear message', () => {
  const message = (code: ErrorCode | null) => {
    const failure = challengeFailure(input(code), 'pete', 30_000);
    assert.equal(failure.kind, 'message', String(code));
    return failure.kind === 'message' ? failure.message : '';
  };
  assert.equal(message('unknown_user'), 'No Reddit user with that name');
  assert.equal(
    message('already_challenged'),
    'You already challenged u/pete on this puzzle'
  );
  assert.equal(
    message('challenge_limit'),
    'You have used all your challenges for this puzzle'
  );
  assert.match(message('share_unavailable'), /Reddit did not accept/);
  assert.equal(message('retry'), 'Try again');
  assert.match(message('bad_request'), /not a name you can challenge/);
  assert.match(message('not_started'), /Finish the puzzle/);
  assert.match(message('unauthorized'), /Log in/);
  assert.equal(message('internal'), 'server words');
  assert.equal(message(null), 'server words');
});

void test('a challenge share_changed updates the preview', () => {
  assert.deepEqual(
    challengeFailure(input('share_changed', 'new'), 'pete', 30_000),
    {
      kind: 'changed',
      text: 'new',
    }
  );
});

void test('a challenge to someone who already finished asks before posting', () => {
  const warning = (detail: string | null) =>
    challengeFailure(input('already_finished', detail), 'pete', 30_000);
  assert.deepEqual(warning('20000'), {
    kind: 'finished',
    message:
      'u/pete already finished in 0:20.0, and beat your time. The result will be posted as a reply straight away.',
  });
  assert.match(JSON.stringify(warning('40000')), /0:40.0, slower than you/);
  assert.match(JSON.stringify(warning('30000')), /the same as you/);
  assert.match(
    JSON.stringify(warning(null)),
    /has already finished this puzzle/
  );

  const asked = postFlowReduce(
    postFlowReduce(postFlowStart, { type: 'submit' }),
    { type: 'finished', message: 'warning' }
  );
  assert.equal(asked.phase, 'editing');
  assert.equal(postButtonLabel(asked, 'Post'), 'Post anyway');
  // Changing the name or the message starts again.
  assert.deepEqual(postFlowReduce(asked, { type: 'edit' }), postFlowStart);
});

// The message field mirrors the builders

void test('limitMessage cuts at 200 characters, not UTF-16 units', () => {
  assert.equal(
    messageLength(limitMessage('a'.repeat(300))),
    MAX_MESSAGE_LENGTH
  );
  const emoji = '😀'.repeat(250);
  assert.equal(Array.from(limitMessage(emoji)).length, MAX_MESSAGE_LENGTH);
  assert.equal(limitMessage('short'), 'short');
});

void test('an empty field is sent as null, anything else as typed', () => {
  assert.equal(messageForRequest(''), null);
  assert.equal(messageForRequest('hi'), 'hi');
  assert.equal(messageForRequest('  '), '  ');
});

void test('the preview and the request clean the message the same way (the builders do both)', () => {
  const raw = '  great [puzzle]\n<b>u/someone</b>  ';
  const base = {
    puzzleNumber: 12,
    timeMs: 83_400,
    rank: 14,
    totalPlayers: 132,
    percentile: 89,
    splits: [5000, 15_000, 30_000, 60_000, 70_000, 83_400],
  };
  const preview = shareCommentText(TERN, {
    ...base,
    message: messageForRequest(raw),
  });
  assert.ok(preview.endsWith(`\n\n${cleanMessage(raw)}`));

  // A message that cleans to nothing leaves the preview without a message line.
  const empty = shareCommentText(TERN, {
    ...base,
    message: messageForRequest('   '),
  });
  assert.equal(empty, shareCommentText(TERN, { ...base, message: null }));
  const challenge = challengeCommentText(TERN, {
    friend: 'pete',
    puzzleNumber: 12,
    timeMs: 83_400,
    message: raw,
  });
  assert.ok(challenge.startsWith('u/pete, I found all six terns in 1:23.4'));
  assert.ok(challenge.endsWith(cleanMessage(raw) ?? ''));
});

void test('previewParagraphs splits the comment into the lines Reddit shows', () => {
  assert.deepEqual(previewParagraphs('a\n\nb\n\nc'), ['a', 'b', 'c']);
  assert.deepEqual(previewParagraphs('only'), ['only']);
});

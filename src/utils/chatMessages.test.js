import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeChannelId,
  hasChannelView,
  appendChannelMessage,
  mergeChannelHistory,
  getChatMessageKey,
  buildChatViewChannelIds,
} from './chatMessages.js';

function makeMsg(msgId, text, uid = 10, ts = 1700000000) {
  return ['Alice', text, 'tr', uid, ts, msgId, true, null, []];
}

test('normalizeChannelId converts numeric strings and preserves numbers', () => {
  assert.equal(normalizeChannelId('42'), 42);
  assert.equal(normalizeChannelId(42), 42);
  assert.equal(hasChannelView({ 42: 1 }, '42'), true);
  assert.equal(hasChannelView({ 42: 1 }, 42), true);
  assert.equal(hasChannelView({ 42: 0 }, 42), false);
});

test('appendChannelMessage initializes missing channel array and never mutates input', () => {
  const ownMsg = makeMsg(501, 'selam');
  const first = appendChannelMessage(undefined, ownMsg, 100);
  assert.equal(first.length, 1);
  assert.equal(first[0][1], 'selam');

  const secondMsg = makeMsg(502, 'nasilsin');
  const second = appendChannelMessage(first, secondMsg, 100);
  assert.equal(first.length, 1);
  assert.equal(second.length, 2);
  assert.notEqual(first, second);
});

test('appendChannelMessage deduplicates positive msgId and keeps multiple msgId=0 local notices', () => {
  const msgA = makeMsg(600, 'first');
  const msgAUpdated = makeMsg(600, 'first-updated');
  const info1 = makeMsg(0, 'warn 1', 0, 1700000001);
  const info2 = makeMsg(0, 'warn 2', 0, 1700000002);

  let list = appendChannelMessage([], msgA, 100);
  list = appendChannelMessage(list, msgAUpdated, 100);
  assert.equal(list.length, 1);
  assert.equal(list[0][1], 'first-updated');

  list = appendChannelMessage(list, info1, 100);
  list = appendChannelMessage(list, info2, 100);
  assert.equal(list.length, 3);
});

test('mergeChannelHistory preserves live own messages received while history was in flight', () => {
  const liveOwn = [makeMsg(105, 'my own message')];
  const history = [
    makeMsg(102, 'older 1'),
    makeMsg(103, 'older 2'),
    makeMsg(104, 'older 3'),
  ];

  const merged = mergeChannelHistory(liveOwn, history, 100);
  assert.deepEqual(
    merged.map((m) => m[5]),
    [102, 103, 104, 105],
  );
});

test('mergeChannelHistory deduplicates overlap between history and live messages and respects maxMessages', () => {
  const live = [makeMsg(104, 'overlap'), makeMsg(105, 'newest')];
  const history = [makeMsg(102, 'old'), makeMsg(103, 'mid'), makeMsg(104, 'overlap')];

  const merged = mergeChannelHistory(live, history, 3);
  assert.deepEqual(
    merged.map((m) => m[5]),
    [103, 104, 105],
  );
});

test('getChatMessageKey returns unique keys for both positive msgIds and msgId=0 info notices', () => {
  const msg = makeMsg(777, 'hello');
  assert.equal(getChatMessageKey(msg, 0), 'm-777');

  const infoA = makeMsg(0, 'rate limited', 0, 1700000010);
  const infoB = makeMsg(0, 'rate limited', 0, 1700000010);
  assert.notEqual(getChatMessageKey(infoA, 0), getChatMessageKey(infoB, 1));
});

test('buildChatViewChannelIds merges active channelViews with extra channelId without duplicates', () => {
  const ids = buildChatViewChannelIds({ 1: 1, 5: 2, 9: 0 }, '5');
  assert.deepEqual(ids.sort((a, b) => a - b), [1, 5]);

  const withExtra = buildChatViewChannelIds({ 1: 1 }, 12);
  assert.deepEqual(withExtra.sort((a, b) => a - b), [1, 12]);
});

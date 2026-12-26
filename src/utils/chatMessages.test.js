import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeChannelId,
  hasChannelView,
  appendChannelMessage,
  mergeChannelHistory,
  getChatMessageKey,
  buildChatViewChannelIds,
  orderTopBarChannels,
  formatReplyPreviewText,
  encodeReplyMessage,
  parseReplyMessage,
  getReplyInputMaxLength,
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

test('orderTopBarChannels enforces en -> int -> art -> language -> faction order and sorts DMs separately', () => {
  const channels = {
    0: [
      [4, 'tr', 100, null, true, null],
      [3, 'art', 100, null, true, null],
      [2, 'int', 100, null, true, null],
      [1, 'en', 100, null, true, null],
    ],
    1: [
      [20, 'OlderDM', 1000, 900, false, null],
      [21, 'NewestDM', 2500, 1000, false, null],
    ],
    2: [
      [30, 'SquadAlpha', 1800, 1800, false, null],
    ],
    3: [
      [10, 'Golden Horde', 2200, 2000, false, null],
      [11, 'Allied Command', 1900, 1900, false, null],
    ],
  };

  const { barChannels, dmChannels, groupChannels } = orderTopBarChannels(channels);
  assert.deepEqual(
    barChannels.map((c) => c.name),
    ['en', 'int', 'art', 'tr', 'Golden Horde', 'Allied Command'],
  );
  assert.deepEqual(
    dmChannels.map((c) => c.name),
    ['NewestDM', 'OlderDM'],
  );
  assert.deepEqual(
    groupChannels.map((c) => c.name),
    ['SquadAlpha'],
  );
  // Original DM array must not be mutated in place
  assert.equal(channels[1][0][1], 'OlderDM');
});

test('encodeReplyMessage and parseReplyMessage round-trip cleanly within 200 chars and strip nested quotes', () => {
  const encoded = encodeReplyMessage(
    { msgId: 404, author: 'Aurelia', msg: 'Hold the (-120, 480) fort!' },
    'On my way right now!',
  );
  assert.ok(encoded.length <= 200);
  const parsed = parseReplyMessage(encoded);
  assert.deepEqual(parsed.reply, {
    msgId: 404,
    author: 'Aurelia',
    snippet: 'Hold the (-120, 480) fort!',
  });
  assert.equal(parsed.body, 'On my way right now!');

  // Replying to a reply strips the nested prefix instead of stacking prefixes
  const nestedPreview = formatReplyPreviewText(encoded);
  assert.equal(nestedPreview, 'On my way right now!');

  // Normal messages and greentext are untouched
  const normal = parseReplyMessage('>greentext stays greentext');
  assert.equal(normal.reply, null);
  assert.equal(normal.body, '>greentext stays greentext');

  // Remaining input length budget accounts for prefix length
  const budget = getReplyInputMaxLength({
    msgId: 999999,
    author: 'Commander_LongName_Test',
    msg: 'A very long original message that should be truncated cleanly inside the quote',
  });
  assert.ok(budget >= 20 && budget < 200);
});


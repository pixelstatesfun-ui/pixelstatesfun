import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeFactionDescription,
  normalizeFactionListItem,
  resolveFactionDirectoryAction,
} from './factionDirectory.js';

test('normalizeFactionListItem strips empty tags and normalizes whitespace', () => {
  const item = normalizeFactionListItem({
    id: 12,
    name: '  Islamic State  ',
    tag: '   ',
    rankTitle: ' Princedom ',
    description: 'discord: test\n\ntelegram:   foo  ',
    members: 27,
    isPrivate: 0,
    openJoin: 1,
    flag: '/m/grwybm/avatar.png',
  });

  assert.equal(item.id, 12);
  assert.equal(item.name, 'Islamic State');
  assert.equal(item.tag, '');
  assert.equal(item.rankTitle, 'Princedom');
  assert.equal(item.description, 'discord: test telegram: foo');
  assert.equal(item.members, 27);
  assert.equal(item.isPrivate, false);
  assert.equal(item.openJoin, true);
});

test('normalizeFactionListItem hides description for private factions', () => {
  const item = normalizeFactionListItem({
    id: 5,
    name: 'Secret Order',
    tag: 'SEC',
    description: 'Top secret info',
    members: 4,
    isPrivate: 1,
    openJoin: 1,
  });

  assert.equal(item.isPrivate, true);
  assert.equal(item.openJoin, false);
  assert.equal(item.description, '');
  assert.equal(normalizeFactionDescription('hello', true), '');
});

test('resolveFactionDirectoryAction never leaks falsy numeric state when logged out', () => {
  const publicOpen = { id: 1, isPrivate: false, openJoin: true };
  const publicClosed = { id: 2, isPrivate: false, openJoin: false };
  const priv = { id: 3, isPrivate: true, openJoin: false };

  // Logged out (userId === 0)
  assert.deepEqual(
    resolveFactionDirectoryAction(publicOpen, { userId: 0, myFaction: null }),
    { kind: 'view', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(priv, { userId: 0, myFaction: null }),
    { kind: 'private', disabled: true },
  );

  // Logged in without a faction
  assert.deepEqual(
    resolveFactionDirectoryAction(publicOpen, { userId: 42, myFaction: null }),
    { kind: 'join', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(publicClosed, { userId: 42, myFaction: null }),
    { kind: 'apply', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(publicClosed, {
      userId: 42,
      myFaction: null,
      submittedApplications: { 2: true },
    }),
    { kind: 'applied', disabled: true },
  );

  // Logged in and already member of faction 1
  assert.deepEqual(
    resolveFactionDirectoryAction(publicOpen, { userId: 42, myFaction: { id: 1 } }),
    { kind: 'member', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(publicClosed, { userId: 42, myFaction: { id: 1 } }),
    { kind: 'view', disabled: false },
  );
});

test('resolveFactionDirectoryAction allows monthly VIP (maxFactions=2) to join or apply to a 2nd faction', () => {
  const factionA = { id: 10, isPrivate: false, openJoin: true };
  const factionB = { id: 20, isPrivate: false, openJoin: true };
  const factionC = { id: 30, isPrivate: false, openJoin: false };

  // Already in 1 faction with maxFactions=2 -> member on factionA, join on factionB, apply on factionC
  assert.deepEqual(
    resolveFactionDirectoryAction(factionA, {
      userId: 7,
      myFactions: [{ id: 10 }],
      maxFactions: 2,
    }),
    { kind: 'member', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(factionB, {
      userId: 7,
      myFactions: [{ id: 10 }],
      maxFactions: 2,
    }),
    { kind: 'join', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(factionC, {
      userId: 7,
      myFactions: [{ id: 10 }],
      maxFactions: 2,
    }),
    { kind: 'apply', disabled: false },
  );

  // Already in 2 factions with maxFactions=2 -> member on A & B, view on C
  assert.deepEqual(
    resolveFactionDirectoryAction(factionB, {
      userId: 7,
      myFactions: [{ id: 10 }, { id: 20 }],
      maxFactions: 2,
    }),
    { kind: 'member', disabled: false },
  );
  assert.deepEqual(
    resolveFactionDirectoryAction(factionC, {
      userId: 7,
      myFactions: [{ id: 10 }, { id: 20 }],
      maxFactions: 2,
    }),
    { kind: 'view', disabled: false },
  );
});


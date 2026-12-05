import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateFactionKick,
  resolveFactionPermissions,
} from './factionKickRules.js';

test('Faction owner (founder) can kick any non-owner role including leader, deputy, officer, and member', () => {
  for (const targetRole of ['member', 'officer', 'deputy', 'leader']) {
    const res = evaluateFactionKick({
      actorUserId: 10,
      targetUserId: 20,
      factionOwnerId: 10,
      actorRole: 'owner',
      actorPermissions: null,
      targetRole,
    });
    assert.equal(res.ok, true, `Owner should be able to kick ${targetRole}`);
  }
});

test('Faction owner can still kick even if stale custom permissions have manageMembers: false or stale role string', () => {
  const perms = resolveFactionPermissions('owner', JSON.stringify({ manageMembers: false }));
  assert.equal(perms.manageMembers, true);

  const res = evaluateFactionKick({
    actorUserId: 10,
    targetUserId: 25,
    factionOwnerId: 10,
    actorRole: 'member', // stale role string in UserFactions while ownerId === 10
    actorPermissions: JSON.stringify({ manageMembers: false }),
    targetRole: 'leader',
  });
  assert.equal(res.ok, true);
});

test('Nobody can kick the faction owner, even a leader with all permissions', () => {
  const res = evaluateFactionKick({
    actorUserId: 11,
    targetUserId: 10,
    factionOwnerId: 10,
    actorRole: 'leader',
    actorPermissions: { manageMembers: true },
    targetRole: 'owner',
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 403);

  // Even if targetRole in UserFactions is stale, factionOwnerId protects them
  const resByOwnerId = evaluateFactionKick({
    actorUserId: 11,
    targetUserId: 10,
    factionOwnerId: 10,
    actorRole: 'leader',
    actorPermissions: { manageMembers: true },
    targetRole: 'member',
  });
  assert.equal(resByOwnerId.ok, false);
  assert.equal(resByOwnerId.status, 403);
});

test('Self-kick is always rejected with 400 (including for owner)', () => {
  const res = evaluateFactionKick({
    actorUserId: 10,
    targetUserId: 10,
    factionOwnerId: 10,
    actorRole: 'owner',
    targetRole: 'owner',
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 400);
});

test('Role hierarchy is enforced for leaders, deputies, officers, and members', () => {
  // Leader can kick deputy/officer/member, cannot kick another leader
  assert.equal(evaluateFactionKick({
    actorUserId: 2, targetUserId: 3, factionOwnerId: 1, actorRole: 'leader', targetRole: 'deputy',
  }).ok, true);
  assert.equal(evaluateFactionKick({
    actorUserId: 2, targetUserId: 3, factionOwnerId: 1, actorRole: 'leader', targetRole: 'leader',
  }).ok, false);

  // Deputy has manageMembers by default: can kick officer/member, cannot kick deputy/leader
  assert.equal(evaluateFactionKick({
    actorUserId: 3, targetUserId: 4, factionOwnerId: 1, actorRole: 'deputy', targetRole: 'officer',
  }).ok, true);
  assert.equal(evaluateFactionKick({
    actorUserId: 3, targetUserId: 4, factionOwnerId: 1, actorRole: 'deputy', targetRole: 'deputy',
  }).ok, false);

  // Deputy with manageMembers explicitly revoked cannot kick anyone
  assert.equal(evaluateFactionKick({
    actorUserId: 3,
    targetUserId: 5,
    factionOwnerId: 1,
    actorRole: 'deputy',
    actorPermissions: { manageMembers: false },
    targetRole: 'member',
  }).ok, false);

  // Officer granted custom manageMembers can kick member, not another officer
  assert.equal(evaluateFactionKick({
    actorUserId: 4,
    targetUserId: 5,
    factionOwnerId: 1,
    actorRole: 'officer',
    actorPermissions: { manageMembers: true },
    targetRole: 'member',
  }).ok, true);
  assert.equal(evaluateFactionKick({
    actorUserId: 4,
    targetUserId: 6,
    factionOwnerId: 1,
    actorRole: 'officer',
    actorPermissions: { manageMembers: true },
    targetRole: 'officer',
  }).ok, false);

  // Regular member cannot kick
  assert.equal(evaluateFactionKick({
    actorUserId: 5, targetUserId: 6, factionOwnerId: 1, actorRole: 'member', targetRole: 'member',
  }).ok, false);
});

test('Numeric string/BigInt IDs compare accurately', () => {
  const res = evaluateFactionKick({
    actorUserId: '100',
    targetUserId: 200,
    factionOwnerId: 100n,
    actorRole: 'owner',
    targetRole: 'member',
  });
  assert.equal(res.ok, true);

  const selfKick = evaluateFactionKick({
    actorUserId: '100',
    targetUserId: 100,
    factionOwnerId: 100,
    actorRole: 'owner',
    targetRole: 'owner',
  });
  assert.equal(selfKick.ok, false);
  assert.equal(selfKick.status, 400);
});

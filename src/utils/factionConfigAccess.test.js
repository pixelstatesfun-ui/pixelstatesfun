import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveFactionManagementAccess,
  resolveEffectiveFactionSubTab,
} from './factionConfigAccess.js';

test('owner gets full faction management access regardless of explicit permission flags', () => {
  const access = resolveFactionManagementAccess({
    id: 4,
    ownerId: 42,
    role: 'owner',
    permissions: {},
  }, 42);

  assert.equal(access.isOwner, true);
  assert.equal(access.isLeader, true);
  assert.equal(access.canManageFaction, true);
  assert.equal(access.canManageConfigs, true);
  assert.equal(access.canEditBasicSettings, true);
  assert.equal(access.canEditTaxPolicy, true);
  assert.equal(access.canAccessConfigTab, true);
});

test('member with manageFaction permission can access Config and edit basic settings', () => {
  const access = resolveFactionManagementAccess({
    id: 4,
    ownerId: 1,
    role: 'deputy',
    permissions: { manageFaction: true },
  }, 99);

  assert.equal(access.isOwner, false);
  assert.equal(access.canManageFaction, true);
  assert.equal(access.canManageConfigs, false);
  assert.equal(access.canEditBasicSettings, true);
  assert.equal(access.canEditTaxPolicy, false);
  assert.equal(access.canAccessConfigTab, true);
});

test('member with manageConfigs permission can access Config, basic settings, and tax policy', () => {
  const access = resolveFactionManagementAccess({
    id: 4,
    ownerId: 1,
    role: 'officer',
    permissions: { manageConfigs: true },
  }, 99);

  assert.equal(access.canManageConfigs, true);
  assert.equal(access.canEditBasicSettings, true);
  assert.equal(access.canEditTaxPolicy, true);
  assert.equal(access.canAccessConfigTab, true);
});

test('co-leader can access Config and tax policy even with empty custom permissions', () => {
  const access = resolveFactionManagementAccess({
    id: 4,
    ownerId: 1,
    role: 'leader',
    permissions: {},
  }, 77);

  assert.equal(access.isOwner, false);
  assert.equal(access.isLeader, true);
  assert.equal(access.canEditTaxPolicy, true);
  assert.equal(access.canAccessConfigTab, true);
});

test('regular member without management permissions cannot access Config or Notifications subtabs', () => {
  const access = resolveFactionManagementAccess({
    id: 4,
    ownerId: 1,
    role: 'member',
    permissions: {},
  }, 88);

  assert.equal(access.canAccessConfigTab, false);
  assert.equal(access.canManageApplications, false);
  assert.equal(resolveEffectiveFactionSubTab('config', access), 'home');
  assert.equal(resolveEffectiveFactionSubTab('notifications', access), 'home');
  assert.equal(resolveEffectiveFactionSubTab('templates', access), 'templates');
  assert.equal(resolveEffectiveFactionSubTab('unknown-tab', access), 'home');
});

test('handles null/missing faction details safely without throwing', () => {
  const access = resolveFactionManagementAccess(null, null);
  assert.equal(access.isOwner, false);
  assert.equal(access.canAccessConfigTab, false);
  assert.equal(resolveEffectiveFactionSubTab('config', access), 'home');
});

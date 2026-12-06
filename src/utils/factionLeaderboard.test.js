import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveFactionProfileTarget,
  normalizeFactionLeaderboard,
  buildLeaderboardView,
} from './factionLeaderboard.js';

test('resolveFactionProfileTarget returns canonical id and name for factions and rejects alliances', () => {
  assert.deepEqual(
    resolveFactionProfileTarget({ id: 10, type: 'faction', name: 'Anadolu' }),
    { factionId: 10, factionName: 'Anadolu' },
  );
  assert.deepEqual(
    resolveFactionProfileTarget({ id: '14', title: 'Bozkır Kurtları' }),
    { factionId: 14, factionName: 'Bozkır Kurtları' },
  );
  assert.deepEqual(
    resolveFactionProfileTarget({ name: 'LegacyFaction' }),
    { factionId: null, factionName: 'LegacyFaction' },
  );
  assert.equal(
    resolveFactionProfileTarget({ id: 501, type: 'alliance', name: 'Avrasya Birliği' }),
    null,
  );
  assert.equal(
    resolveFactionProfileTarget({ id: 501, type: 'union', name: 'Avrasya Birliği' }),
    null,
  );
  assert.equal(resolveFactionProfileTarget(null), null);
});

test('normalizeFactionLeaderboard handles /api/factions/rankings entities and Redux table fallback', () => {
  const fromApi = normalizeFactionLeaderboard([
    {
      id: 501,
      type: 'alliance',
      allianceType: 'union',
      name: 'Avrasya Birliği',
      displayName: 'Avrasya Birliği',
      title: 'Union',
      memberCount: 105,
      totalPixels: 4760900,
      todayPixels: 70900,
      r: 1,
      dr: 1,
      members: [{ id: 10, tag: 'AND', name: 'anadolu', displayName: 'Anadolu İmparatorluğu' }],
    },
    {
      id: 14,
      type: 'faction',
      tag: 'BZK',
      name: 'bozkir',
      displayName: 'Bozkır Kurtları',
      title: 'Kingdom',
      memberCount: 28,
      totalPixels: 1210300,
      todayPixels: 19400,
      r: 2,
      dr: 2,
    },
  ]);

  assert.equal(fromApi.length, 2);
  assert.equal(fromApi[0].type, 'alliance');
  assert.equal(fromApi[0].members[0].id, 10);
  assert.equal(fromApi[1].id, 14);
  assert.equal(fromApi[1].tag, 'BZK');

  const fromRedux = normalizeFactionLeaderboard([], {
    columnIds: ['rank', 'avatar', 'name', 'pixel', 'today_rank', 'today_pixel', 'faction_label'],
    rows: [
      [1, 'abc:webp', 'Empire,anadolu', 2940500, 1, 42800, {
        factionId: 10,
        tag: 'AND',
        displayName: 'Anadolu İmparatorluğu',
        title: 'Empire',
        type: 'faction',
        memberCount: 64,
      }],
    ],
  });

  assert.equal(fromRedux.length, 1);
  assert.equal(fromRedux[0].id, 10);
  assert.equal(fromRedux[0].displayName, 'Anadolu İmparatorluğu');
  assert.equal(fromRedux[0].totalPixels, 2940500);
  assert.equal(fromRedux[0].todayPixels, 42800);
});

test('buildLeaderboardView sorts by mode, computes podium/bars, and filters by search & kind', () => {
  const entries = normalizeFactionLeaderboard([
    { id: 10, type: 'faction', tag: 'AND', displayName: 'Anadolu', totalPixels: 1000, todayPixels: 200 },
    { id: 11, type: 'faction', tag: 'AKD', displayName: 'Akdeniz', totalPixels: 500, todayPixels: 400 },
    {
      id: 501,
      type: 'alliance',
      allianceType: 'union',
      displayName: 'Avrasya Birliği',
      totalPixels: 2000,
      todayPixels: 150,
      members: [{ id: 12, tag: 'TRK', displayName: 'Turkuaz' }],
    },
    { id: 14, type: 'faction', tag: 'BZK', displayName: 'Bozkır', totalPixels: 250, todayPixels: 50 },
  ]);

  const overall = buildLeaderboardView(entries, { mode: 'overall' });
  assert.equal(overall.podium.length, 3);
  assert.equal(overall.rest.length, 1);
  assert.equal(overall.podium[0].id, 501);
  assert.equal(overall.podium[0].barPercent, 100);
  assert.equal(overall.podium[1].barPercent, 50);
  assert.equal(overall.totalCombinedPixels, 3750);

  const daily = buildLeaderboardView(entries, { mode: 'daily' });
  assert.equal(daily.podium[0].id, 11);
  assert.equal(daily.podium[0].activePixels, 400);

  const searchedMember = buildLeaderboardView(entries, { mode: 'overall', query: 'turkuaz' });
  assert.equal(searchedMember.isFiltered, true);
  assert.equal(searchedMember.podium.length, 0);
  assert.equal(searchedMember.rest.length, 1);
  assert.equal(searchedMember.rest[0].id, 501);

  const onlyFactions = buildLeaderboardView(entries, { mode: 'overall', kindFilter: 'faction' });
  assert.equal(onlyFactions.items.every((item) => item.type === 'faction'), true);
  assert.equal(onlyFactions.items.length, 3);
});

test('normalizeFactionLeaderboard trims blank or whitespace-only tags to null/empty', () => {
  const entries = normalizeFactionLeaderboard([
    {
      id: 10,
      type: 'alliance',
      allianceType: 'union',
      name: 'Crusaders',
      displayName: 'Crusaders',
      tag: '   ',
      totalPixels: 6868718,
      todayPixels: 512556,
      members: [{ id: 45, tag: '  ', name: 'pixelarmenia', displayName: 'Pixel Armenia' }],
    },
    {
      id: 79,
      type: 'faction',
      name: 'zivon',
      displayName: 'Zivon',
      tag: ' ZVN ',
      totalPixels: 3727702,
      todayPixels: 89196,
    },
  ]);

  assert.equal(entries[0].tag, null);
  assert.equal(entries[0].members[0].tag, '');
  assert.equal(entries[1].tag, 'ZVN');
});


/*
 * Seasonal / holiday themes.
 * Pure date logic, so it can be used on the server and on the client.
 */

// Month is 1-12. A season may wrap around the new year (from > to).
// The winter decorations run from 19 December until the end of February.
export const SEASONS = Object.freeze([
  {
    id: 'newyear',
    from: [12, 19],
    to: [2, 29],
    garland: true,
    snow: true,
  },
]);

function dayKey(month, day) {
  return month * 100 + day;
}

function isInSeason(season, month, day) {
  const now = dayKey(month, day);
  const from = dayKey(...season.from);
  const to = dayKey(...season.to);
  return from <= to ? (now >= from && now <= to) : (now >= from || now <= to);
}

/**
 * @param date Date to check, defaults to now
 * @return season object or null if it's a regular day
 */
export function getSeason(date = new Date()) {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return SEASONS.find((season) => isInSeason(season, month, day)) || null;
}

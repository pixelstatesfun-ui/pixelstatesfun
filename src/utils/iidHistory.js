/*
 * IID history of an account: every change of the address (IID) per device,
 * built from the sessions of the account. Pure functions, no database.
 */

/**
 * @param sessions [{ did, iid, country, createdAt (ms), device }], any order
 * @return entries newest first:
 *   { did, iid, country, device, from, to, changedAfter, repeat }
 *   from/to: first and last time the IID was seen on this device (ms)
 *   changedAfter: ms since the previous IID of the device was last seen,
 *     null for the first IID of a device
 *   repeat: the IID was already used by this device before
 */
export function buildIIDHistory(sessions) {
  const byDevice = new Map();
  sessions.forEach((session) => {
    if (!session.iid) return;
    const key = session.did ?? 'none';
    if (!byDevice.has(key)) byDevice.set(key, []);
    byDevice.get(key).push(session);
  });

  const entries = [];
  byDevice.forEach((list, did) => {
    list.sort((a, b) => a.createdAt - b.createdAt);
    const seen = new Set();
    let current = null;
    list.forEach((session) => {
      if (current && current.iid === session.iid) {
        current.to = session.createdAt;
        return;
      }
      const previous = current;
      current = {
        did,
        iid: session.iid,
        country: session.country || 'xx',
        device: session.device || '',
        from: session.createdAt,
        to: session.createdAt,
        changedAfter: previous ? session.createdAt - previous.to : null,
        repeat: seen.has(session.iid),
      };
      seen.add(session.iid);
      entries.push(current);
    });
  });

  return entries.sort((a, b) => b.from - a.from || b.to - a.to);
}

/* "3h 53min", "2d 18h", "<1 min" */
export function formatSpan(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return '<1min';
  if (minutes < 60) return `${minutes}min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}min` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${days}d ${restHours}h` : `${days}d`;
}

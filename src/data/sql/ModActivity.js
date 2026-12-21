/*
 * Queries behind the modtools: what moderators did and the sessions of an
 * account (for the IID history).
 */
import pool from './mariadb.js';

const num = (value) => (value === null || value === undefined
  ? null : Number(value));

/**
 * sessions of an account with the IID of their IP and the device
 * @return [{ did, iid, country, createdAt (ms), device }]
 */
export async function getSessionsOfUser(userId) {
  try {
    const rows = await pool.query(
      `SELECT s.did, BIN_TO_UUID(i.uuid) AS iid, s.country,
ROUND(UNIX_TIMESTAMP(s.createdAt) * 1000) AS createdAtTs,
d.device, d.browser, d.os
FROM Sessions s
  LEFT JOIN IPs i ON i.ip = s.ip
  LEFT JOIN Devices d ON d.id = s.did
WHERE s.uid = ?
ORDER BY s.createdAt DESC
LIMIT 2000`,
      [userId],
    );
    return rows.map((row) => ({
      did: num(row.did),
      iid: row.iid,
      country: row.country,
      createdAt: Number(row.createdAtTs),
      device: [row.device, row.browser, row.os].filter(Boolean).join(' '),
    }));
  } catch (error) {
    console.error(`SQL Error on getSessionsOfUser: ${error.message}`);
  }
  return [];
}

/**
 * bans made by moderators, newest first. A ban of several accounts is one
 * entry.
 * @return [{ id, buuid, reason, createdAt, expires, mod: {id, name, lvl},
 *   targets: [{ id, name }] }]
 */
export async function getRecentBans(hours) {
  try {
    const rows = await pool.query(
      `SELECT b.id, BIN_TO_UUID(b.uuid) AS buuid, b.reason,
ROUND(UNIX_TIMESTAMP(b.createdAt) * 1000) AS createdAtTs,
ROUND(UNIX_TIMESTAMP(b.expires) * 1000) AS expiresTs,
b.muid, mu.name AS muName, mu.userlvl AS muLvl,
ub.uid AS tuid, tu.name AS tname
FROM (
    SELECT * FROM Bans
    WHERE muid IS NOT NULL AND createdAt > NOW() - INTERVAL ? HOUR
    ORDER BY id DESC LIMIT 300
  ) b
  LEFT JOIN Users mu ON mu.id = b.muid
  LEFT JOIN UserBans ub ON ub.bid = b.id
  LEFT JOIN Users tu ON tu.id = ub.uid
ORDER BY b.id DESC`,
      [hours],
    );
    const bans = new Map();
    rows.forEach((row) => {
      let ban = bans.get(row.id);
      if (!ban) {
        ban = {
          id: Number(row.id),
          buuid: row.buuid,
          reason: row.reason || '',
          createdAt: Number(row.createdAtTs),
          expires: row.expiresTs ? Number(row.expiresTs) : null,
          mod: { id: num(row.muid), name: row.muName, lvl: num(row.muLvl) },
          targets: [],
        };
        bans.set(row.id, ban);
      }
      if (row.tuid) ban.targets.push({ id: Number(row.tuid), name: row.tname });
    });
    return Array.from(bans.values());
  } catch (error) {
    console.error(`SQL Error on getRecentBans: ${error.message}`);
  }
  return [];
}

/* one ban by its id, null if it does not exist (anymore) */
export async function getBan(id) {
  try {
    const rows = await pool.query(
      `SELECT b.id, BIN_TO_UUID(b.uuid) AS buuid, b.reason,
ROUND(UNIX_TIMESTAMP(b.createdAt) * 1000) AS createdAtTs,
ROUND(UNIX_TIMESTAMP(b.expires) * 1000) AS expiresTs,
b.muid, mu.userlvl AS muLvl, ub.uid AS tuid
FROM Bans b
  LEFT JOIN Users mu ON mu.id = b.muid
  LEFT JOIN UserBans ub ON ub.bid = b.id
WHERE b.id = ?`,
      [id],
    );
    if (!rows.length) return null;
    const [first] = rows;
    return {
      id: Number(first.id),
      buuid: first.buuid,
      reason: first.reason || '',
      createdAt: Number(first.createdAtTs),
      expires: first.expiresTs ? Number(first.expiresTs) : null,
      mod: { id: num(first.muid), lvl: num(first.muLvl) },
      targets: rows.filter((r) => r.tuid).map((r) => ({ id: Number(r.tuid) })),
    };
  } catch (error) {
    console.error(`SQL Error on getBan: ${error.message}`);
  }
  return null;
}

const CANVAS_LOG_SELECT = `SELECT ml.id, ml.type, ml.params, ml.canvasIdent,
ml.x, ml.y, ml.width, ml.height, ml.muid, mu.name AS muName,
mu.userlvl AS muLvl,
ROUND(UNIX_TIMESTAMP(ml.createdAt) * 1000) AS createdAtTs
FROM CanvasModLogs ml
  LEFT JOIN Users mu ON mu.id = ml.muid`;

function parseCanvasLog(row) {
  return {
    id: Number(row.id),
    type: Number(row.type),
    params: JSON.parse(row.params),
    canvasIdent: row.canvasIdent,
    x: Number(row.x),
    y: Number(row.y),
    width: Number(row.width),
    height: Number(row.height),
    createdAt: Number(row.createdAtTs),
    mod: { id: num(row.muid), name: row.muName, lvl: num(row.muLvl) },
  };
}

/**
 * canvas actions of moderators, newest first
 * @param accessUserlvl logs that need a higher level stay hidden
 */
export async function getRecentCanvasLogs(hours, accessUserlvl) {
  try {
    const rows = await pool.query(
      `${CANVAS_LOG_SELECT}
WHERE ml.createdAt > NOW() - INTERVAL ? HOUR AND ml.accessUserlvl <= ?
ORDER BY ml.id DESC LIMIT 300`,
      [hours, accessUserlvl],
    );
    return rows.map(parseCanvasLog);
  } catch (error) {
    console.error(`SQL Error on getRecentCanvasLogs: ${error.message}`);
  }
  return [];
}

export async function getCanvasLog(id) {
  try {
    const rows = await pool.query(`${CANVAS_LOG_SELECT} WHERE ml.id = ?`, [id]);
    return rows.length ? parseCanvasLog(rows[0]) : null;
  } catch (error) {
    console.error(`SQL Error on getCanvasLog: ${error.message}`);
  }
  return null;
}

/**
 * what every moderator did in the last days
 * @return [{ id, name, actions, lastTs }] most active first
 */
export async function getStaffActivity(days) {
  try {
    const rows = await pool.query(
      `SELECT a.muid AS id, u.name, COUNT(*) AS actions,
ROUND(UNIX_TIMESTAMP(MAX(a.ts)) * 1000) AS lastTs
FROM (
    SELECT muid, createdAt AS ts FROM ModLogs
      WHERE muid IS NOT NULL AND createdAt > NOW() - INTERVAL ? DAY
    UNION ALL
    SELECT muid, createdAt FROM CanvasModLogs
      WHERE muid IS NOT NULL AND createdAt > NOW() - INTERVAL ? DAY
    UNION ALL
    SELECT muid, createdAt FROM Bans
      WHERE muid IS NOT NULL AND createdAt > NOW() - INTERVAL ? DAY
  ) a
  INNER JOIN Users u ON u.id = a.muid
GROUP BY a.muid, u.name
ORDER BY actions DESC
LIMIT 50`,
      [days, days, days],
    );
    return rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      actions: Number(row.actions),
      lastTs: Number(row.lastTs),
    }));
  } catch (error) {
    console.error(`SQL Error on getStaffActivity: ${error.message}`);
  }
  return [];
}

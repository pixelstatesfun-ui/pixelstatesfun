/*
 * Cache for active template boundaries and NAP lifecycle notifications.
 * Automatic pixel blocking for NAP zones is disabled so faction members are
 * never blocked on their own territory; moderators handle NAP violations.
 */
import path from 'path';
import { readFile } from 'fs/promises';
import sharp from 'sharp';

import pool from '../data/sql/mariadb.js';
import redis from '../data/redis/client.js';
import socketEvents from '../socket/socketEvents.js';
import { FACTION_TEMPLATES_DIR } from '../utils/factionFiles.js';

const territoryKey = (factionId) => `faction:territory:${factionId}`;
const allActiveNapsKey = 'faction:naps:active:all:v2';
const userFactionKey = (userId) => `faction:users:${userId}`;

export async function invalidateUserFactionCache(userId) {
  if (!userId) return;
  await redis.del(userFactionKey(userId)).catch(() => {});
  await redis.del(`faction:user:${userId}`).catch(() => {});
  // Refresh pixel attribution for already connected members.
  socketEvents.reloadUser(Number(userId), true);
}

function computeCanvasBBox(width, height, originX, originY) {
  // In template system, origin is top-left (originX, originY) and Y grows downward
  return {
    x1: originX,
    y1: originY,
    x2: originX + width - 1,
    y2: originY + height - 1,
  };
}

export async function updateFactionTerritory(factionId, connection = pool) {
  const rows = await connection.query(
    'SELECT ft.id, ft.fileName, ft.canvasId, ft.x, ft.y FROM FactionTemplates ft '
    + 'INNER JOIN FactionConfigs fc ON fc.factionId = ft.factionId AND fc.isActive = 1 '
    + 'AND fc.templateUrl = CONCAT(\'/api/factions/templates/image?factionId=\', '
    + 'ft.factionId, \'&templateId=\', ft.id) '
    + 'WHERE ft.factionId = ? AND ft.isActive = 1 ORDER BY ft.id DESC LIMIT 1',
    [factionId],
  );
  if (!rows.length) {
    await redis.del(territoryKey(factionId)).catch(() => {});
    return null;
  }

  const template = rows[0];
  const imagePath = path.join(FACTION_TEMPLATES_DIR, path.basename(template.fileName));
  const metadata = await sharp(await readFile(imagePath)).metadata();
  if (!metadata.width || !metadata.height) {
    await redis.del(territoryKey(factionId)).catch(() => {});
    return null;
  }
  const territory = {
    templateId: Number(template.id),
    canvasId: Number(template.canvasId),
    ...computeCanvasBBox(
      metadata.width,
      metadata.height,
      Number(template.x),
      Number(template.y),
    ),
  };
  await redis.set(territoryKey(factionId), JSON.stringify(territory)).catch(() => {});
  return territory;
}

export async function getFactionTerritory(factionId) {
  try {
    const cached = await redis.get(territoryKey(factionId));
    if (cached) return JSON.parse(cached);
  } catch {
    // On Redis failure, recalculate boundary from active template.
  }
  return updateFactionTerritory(factionId);
}

export async function invalidateFactionNapCache() {
  await redis.del(allActiveNapsKey).catch(() => {});
}

async function sendNapNotice(nap, message) {
  const members = await pool.query(
    'SELECT uid FROM UserFactions WHERE fid IN (?, ?)',
    [nap.factionA, nap.factionB],
  );
  const userIds = [...new Set(members.map((row) => Number(row.uid)))];
  if (!userIds.length) return;
  socketEvents.broadcastFactionNotice(userIds, {
    factionA: Number(nap.factionA),
    factionB: Number(nap.factionB),
    message,
  });
}

export async function notifyFactionNapUpdate(factionA, factionB, message) {
  await invalidateFactionNapCache(factionA, factionB);
  try {
    const members = await pool.query(
      'SELECT uid FROM UserFactions WHERE fid IN (?, ?)',
      [factionA, factionB],
    );
    const userIds = [...new Set(members.map((row) => Number(row.uid)))];
    if (!userIds.length) return;
    socketEvents.broadcastFactionNotice(userIds, {
      factionA: Number(factionA),
      factionB: Number(factionB),
      message,
    });
  } catch (error) {
    console.error(`Could not broadcast NAP update: ${error.message}`);
  }
}

export async function notifyNapBroken(nap, reason = 'manual') {
  await invalidateFactionNapCache(nap.factionA, nap.factionB);
  const detail = reason === 'attack'
    ? `NAP between [${nap.tagA}] and [${nap.tagB}] was broken due to attack!`
    : `NAP between [${nap.tagA}] and [${nap.tagB}] was broken manually.`;
  try {
    await sendNapNotice(nap, detail);
  } catch (error) {
    console.error(`Could not broadcast broken NAP ${nap.id}: ${error.message}`);
  }
}

export async function breakNap(nap, reason = 'manual') {
  const result = await pool.query(
    'UPDATE FactionNaps SET status = \'broken\', decidedAt = NOW() '
    + 'WHERE id = ? AND status = \'active\'',
    [nap.id],
  );
  if (!result.affectedRows) return false;
  await notifyNapBroken(nap, reason);
  return true;
}

/*
 * Automatic NAP territory pixel blocking is disabled; violations of
 * map-selected NAP zones are enforced by moderators instead.
 */
export async function checkFactionNapProtection() {
  return false;
}

/*
 * redis script for cooldown calculation
 * this does not set any pixels itself, see lua/placePixel.lua
 */
import client from './client.js';
import {
  RANKED_KEY,
  DAILY_RANKED_KEY,
  FRANKED_KEY,
  DAILY_FRANKED_KEY,
  DAILY_CRANKED_KEY,
  PREV_DAY_TOP_KEY,
} from './ranks.js';
import { reconcileVipCooldownState } from '../../utils/vipCooldownDebt.js';

const PREFIX = 'cd';
const DEBT_PREFIX = 'cddebt';

/**
 * checks how many of the given pixels can be set,
 * sets user cooldown, increments pixelcount
 * and returns the number of pixels to set
 * @param ip ip of request
 * @param id userId
 * @param activeFactionId | null id of faction user places for
 * @param ranked boolean if increasing rank (should only be true if logged in)
 * @param clrIgnore, bcd, pcd cooldown information about canvas
 * @param canvasId id of the canvas we are placing on
 * @param canvasCdId id of the canvas we take the cooldown from
 * @param i, j chunk coordinates
 * @param pxls Array with offsets of pixels
 * @return see lua/placePixel.lua
 */
export default function allowPlace(
  ipString,
  id,
  activeFactionId,
  country,
  ranked,
  canvasId,
  canvasCdId,
  i, j,
  clrIgnore,
  blankColorIndex,
  canSkipBlankCooldown,
  canSkipPixelCooldown,
  req,
  bcd,
  pcd,
  dontIncreaseCounters,
  cds,
  cdIfNull,
  pxls,
) {
  const ipCdKey = `${PREFIX}:${canvasCdId}:ip:${ipString}`;
  let idCdKey;
  if (id) {
    idCdKey = `${PREFIX}:${canvasCdId}:id:${id}`;
  } else {
    idCdKey = 'nope';
  }
  if (!req && req !== 0) {
    req = 'nope';
  }
  const chunkKey = `ch:${canvasId}:${i}:${j}`;
  const cc = country || 'xx';
  const dailyset = (ranked) ? DAILY_RANKED_KEY : 'nope';
  /* eslint-disable max-len */
  return client.placePixel(
    ipCdKey, idCdKey, chunkKey, RANKED_KEY, dailyset, FRANKED_KEY, DAILY_FRANKED_KEY, DAILY_CRANKED_KEY, PREV_DAY_TOP_KEY,
    clrIgnore, blankColorIndex,
    canSkipBlankCooldown ? 1 : 0,
    canSkipPixelCooldown ? 1 : 0,
    bcd, pcd,
    id, activeFactionId, cc, req, dontIncreaseCounters ? 1 : 0,
    cds, cdIfNull,
    ...pxls,
  );
  /* eslint-enable max-len */
}

export function allowPlaceBrush(
  ipString,
  id,
  activeFactionId,
  country,
  ranked,
  canvasId,
  canvasCdId,
  i, j,
  clrIgnore,
  blankColorIndex,
  canSkipBlankCooldown,
  canSkipPixelCooldown,
  req,
  bcd,
  pcd,
  dontIncreaseCounters,
  cds,
  cdIfNull,
  pixelPoints,
  equivColorLookup = null,
) {
  const ipCdKey = `${PREFIX}:${canvasCdId}:ip:${ipString}`;
  const idCdKey = id ? `${PREFIX}:${canvasCdId}:id:${id}` : 'nope';
  const dailyset = ranked ? DAILY_RANKED_KEY : 'nope';
  const chunks = pixelPoints.map(([pixelI, pixelJ]) => (
    `ch:${canvasId}:${pixelI}:${pixelJ}`
  ));
  while (chunks.length < 100) {
    chunks.push('nope');
  }
  const pixelArgs = pixelPoints.flatMap(
    ([, , offset, color, stampIndex], index) => [
      index + 9,
      offset,
      color,
      stampIndex ?? 0,
      equivColorLookup?.[color] ?? -1,
    ],
  );
  const cc = country || 'xx';
  const requirement = (!req && req !== 0) ? 'nope' : req;

  return client.placePixelBrush(
    ipCdKey,
    idCdKey,
    RANKED_KEY,
    dailyset,
    FRANKED_KEY,
    DAILY_FRANKED_KEY,
    DAILY_CRANKED_KEY,
    PREV_DAY_TOP_KEY,
    ...chunks,
    clrIgnore,
    blankColorIndex,
    canSkipBlankCooldown ? 1 : 0,
    canSkipPixelCooldown ? 1 : 0,
    bcd,
    pcd,
    id,
    activeFactionId,
    cc,
    requirement,
    dontIncreaseCounters ? 1 : 0,
    pixelPoints.length,
    cds,
    cdIfNull,
    ...pixelArgs,
  );
}

/**
 * get cooldown of specific user
 * @param ip ip of request
 * @param id userId
 * @param canvasId
 * @return cooldown
 */
export async function getCoolDown(
  ip,
  id,
  canvasId,
) {
  let ttl = await client.pTTL(`${PREFIX}:${canvasId}:ip:${ip}`);
  if (id) {
    const ttlid = await client.pTTL(`${PREFIX}:${canvasId}:id:${id}`);
    ttl = Math.max(ttl, ttlid);
  /*
   * cooldown by subnet should be more restrictive
   *
  } else if (ip.includes('.')) {
    const ips = ip.slice(0, ip.lastIndexOf('.'));
    const ttlid = await client.pTTL(`${PREFIX}:${canvasId}:ips:${ips}`);
    ttl = Math.max(ttl, ttlid);
  */
  }
  const cooldown = ttl < 0 ? 0 : ttl;
  return cooldown;
}

/**
 * set cooldown of specific user
 * @param ip ip of request
 * @param id userId
 * @param canvasId
 * @param cooldown (in ms)
 * @return cooldown
 */
export async function setCoolDown(
  ip,
  id,
  canvasId,
  cooldown,
) {
  // PX is milliseconds expire
  await client.set(`${PREFIX}:${canvasId}:ip:${ip}`, '', {
    PX: cooldown,
  });
  if (id) {
    await client.set(`${PREFIX}:${canvasId}:id:${id}`, '', {
      PX: cooldown,
    });
  }
  return true;
}

/**
 * Reconcile a user's active cooldown keys and background VIP debt key for one
 * cooldown bucket (`canvasCdId`):
 * - If active cooldown exceeds `targetCdsMs` (e.g., VIP expired/downgraded),
 *   trims active cooldown to `targetCdsMs` and parks the excess in
 *   `cddebt:<canvasCdId>:id:<userId>` so it ticks down in real time.
 * - If the user has active VIP (`vipTier > 0`) and parked background debt
 *   still remains, restores the remaining debt onto active cooldown (capped at
 *   `targetCdsMs`, leaving any remainder parked).
 */
export async function reconcileUserVipCooldown(
  ipString,
  userId,
  canvasCdId,
  vipTier,
  targetCdsMs,
) {
  const uid = Number(userId) || 0;
  const targetCds = Math.floor(Number(targetCdsMs) || 0);
  if (uid <= 0 || targetCds <= 0) {
    return {
      action: 'noop',
      changed: false,
      nextCdMs: 0,
      nextDebtMs: 0,
      deltaMs: 0,
    };
  }

  const idCdKey = `${PREFIX}:${canvasCdId}:id:${uid}`;
  const ipCdKey = ipString ? `${PREFIX}:${canvasCdId}:ip:${ipString}` : null;
  const debtKey = `${DEBT_PREFIX}:${canvasCdId}:id:${uid}`;

  const [rawIdTtl, rawIpTtl, rawDebtTtl] = await Promise.all([
    client.pTTL(idCdKey),
    ipCdKey ? client.pTTL(ipCdKey) : Promise.resolve(-2),
    client.pTTL(debtKey),
  ]);

  const idCdMs = rawIdTtl > 0 ? rawIdTtl : 0;
  const ipCdMs = rawIpTtl > 0 ? rawIpTtl : 0;
  const existingDebtMs = rawDebtTtl > 0 ? rawDebtTtl : 0;

  const result = reconcileVipCooldownState({
    vipTier: Number(vipTier) || 0,
    idCdMs,
    ipCdMs,
    existingDebtMs,
    targetCdsMs: targetCds,
  });

  if (!result.changed) {
    return result;
  }

  const ops = [];
  if (result.updateId) {
    if (result.nextCdMs > 0) {
      ops.push(client.set(idCdKey, '', { PX: result.nextCdMs }));
    } else {
      ops.push(client.del(idCdKey));
    }
  }
  if (result.updateIp && ipCdKey) {
    const shouldWriteIp = (result.action === 'park' && ipCdMs > result.nextCdMs)
      || (result.action === 'restore' && result.nextCdMs > ipCdMs);
    if (shouldWriteIp) {
      if (result.nextCdMs > 0) {
        ops.push(client.set(ipCdKey, '', { PX: result.nextCdMs }));
      } else {
        ops.push(client.del(ipCdKey));
      }
    }
  }
  if (result.nextDebtMs > 0) {
    ops.push(client.set(debtKey, '1', { PX: result.nextDebtMs }));
  } else if (existingDebtMs > 0) {
    ops.push(client.del(debtKey));
  }

  if (ops.length > 0) {
    await Promise.all(ops);
  }
  return result;
}

/**
 * Reconcile VIP cooldown state across a list of `{ canvasCdId, targetCdsMs }`
 * cooldown buckets (deduplicated by `canvasCdId`).
 */
export async function reconcileUserVipCooldownForCanvases(
  ipString,
  userId,
  vipTier,
  canvasSpecs,
) {
  if (!Number(userId) || !Array.isArray(canvasSpecs) || !canvasSpecs.length) {
    return [];
  }
  const seen = new Set();
  const uniqueSpecs = [];
  for (const spec of canvasSpecs) {
    const key = String(spec.canvasCdId);
    if (!seen.has(key)) {
      seen.add(key);
      uniqueSpecs.push(spec);
    }
  }
  return Promise.all(
    uniqueSpecs.map(({ canvasCdId, targetCdsMs }) => (
      reconcileUserVipCooldown(ipString, userId, canvasCdId, vipTier, targetCdsMs)
    )),
  );
}

/**
 * delete user from ranks
 * @param id user id
 */
export function deleteUserFromRanks(id) {
  return Promise.all([
    client.zRem(RANKED_KEY, String(id)),
    client.zRem(DAILY_CRANKED_KEY, String(id)),
  ]);
}

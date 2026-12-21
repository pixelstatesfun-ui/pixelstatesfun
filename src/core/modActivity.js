/*
 * What moderators did and how to take it back: the list for the logs tab,
 * undo / repeat of single entries, staff activity and the IID history.
 *
 * Entry ids are "b<id>" for bans and "c<id>" for canvas actions.
 */
import { USERLVL } from './constants.js';
import canvases from './canvases.js';
import { ModtoolsLogger } from './logger.js';
import { ban, unban } from './ban.js';
import { executeProtAction } from './adminfunctions.js';
import { hasSnapshot, restoreSnapshot } from './modUndo.js';
import { buildIIDHistory } from '../utils/iidHistory.js';
import {
  getBan, getCanvasLog, getRecentBans, getRecentCanvasLogs,
  getSessionsOfUser, getStaffActivity,
} from '../data/sql/ModActivity.js';

export const LOG_HOURS = 48;
export const ACTIVITY_DAYS = 7;
export const HISTORY_TIMEZONE = 'Europe/Warsaw';

const CANVAS_LOG_TYPE = {
  1: 'rollback', 2: 'protect', 3: 'unprotect', 4: 'clean', 5: 'image',
};
const SNAPSHOT_TYPES = ['fill', 'replace', 'image', 'rollback'];

/* image uploads are logged with a text that tells what was done */
function canvasActionType(log) {
  const type = CANVAS_LOG_TYPE[log.type] || 'other';
  if (type !== 'image') return type;
  const text = String(log.params[0] || '');
  if (text.startsWith('set color')) return 'fill';
  if (text.startsWith('replace palette')) return 'replace';
  if (text.startsWith('undo')) return 'undo';
  return 'image';
}

const canvasIdOf = (ident) => Object.keys(canvases)
  .find((id) => canvases[id].ident === ident);

/* mods may undo their own work and that of lower levels, admins all */
function mayUndo(user, mod) {
  if (user.userlvl >= USERLVL.ADMIN || mod.id === user.id) return true;
  return user.userlvl > (mod.lvl || 0);
}

function banEntry(user, banInfo) {
  const [target] = banInfo.targets;
  const seconds = banInfo.expires
    ? Math.round((banInfo.expires - banInfo.createdAt) / 1000) : null;
  return {
    id: `b${banInfo.id}`,
    kind: 'ban',
    type: 'ban',
    ts: banInfo.createdAt,
    mod: banInfo.mod,
    targets: banInfo.targets,
    reason: banInfo.reason,
    expires: banInfo.expires,
    duration: seconds,
    canUndo: user.userlvl >= USERLVL.TRIALMOD
      && mayUndo(user, banInfo.mod),
    canRepeat: user.userlvl >= USERLVL.TRIALMOD && !!target,
  };
}

async function canvasEntry(user, log) {
  const type = canvasActionType(log);
  let canUndo = false;
  if (user.userlvl >= USERLVL.JANNY && mayUndo(user, log.mod)) {
    if (type === 'protect' || type === 'unprotect') canUndo = true;
    else if (SNAPSHOT_TYPES.includes(type)) canUndo = await hasSnapshot(log.id);
  }
  return {
    id: `c${log.id}`,
    kind: 'canvas',
    type,
    ts: log.createdAt,
    mod: log.mod,
    canvas: log.canvasIdent,
    area: {
      x: log.x, y: log.y, width: log.width, height: log.height,
    },
    pixels: Number(log.params[log.params.length - 1]) || 0,
    canUndo,
    canRepeat: false,
  };
}

/**
 * entries of the last LOG_HOURS hours, newest first
 */
export async function listModActions(user) {
  const [bans, canvasLogs] = await Promise.all([
    getRecentBans(LOG_HOURS),
    getRecentCanvasLogs(LOG_HOURS, user.userlvl),
  ]);
  const entries = bans.map((banInfo) => banEntry(user, banInfo));
  entries.push(...await Promise.all(
    canvasLogs.map((log) => canvasEntry(user, log)),
  ));
  return entries.sort((a, b) => b.ts - a.ts).slice(0, 300);
}

export async function getStaffActivityList() {
  return getStaffActivity(ACTIVITY_DAYS);
}

/* ban: lift exactly this ban */
async function undoBan(user, id) {
  const banInfo = await getBan(id);
  if (!banInfo) return { error: 'This ban does not exist anymore.' };
  if (user.userlvl < USERLVL.TRIALMOD || !mayUndo(user, banInfo.mod)) {
    return { error: 'You can not undo the action of a higher role.' };
  }
  const [, userIds] = await unban(
    null, null, null, [banInfo.buuid], true, true, user.id,
  );
  return { ok: true, message: `Unbanned ${userIds.length} accounts.` };
}

/* ban: the same ban again for the same accounts */
async function repeatBan(user, id) {
  const banInfo = await getBan(id);
  if (!banInfo) return { error: 'This ban does not exist anymore.' };
  if (user.userlvl < USERLVL.TRIALMOD || !banInfo.targets.length) {
    return { error: 'This ban can not be repeated.' };
  }
  const seconds = banInfo.expires
    ? Math.max(60, Math.round((banInfo.expires - banInfo.createdAt) / 1000))
    : null;
  const result = await ban(
    null, banInfo.targets.map(({ id: uid }) => uid), null, false, true,
    banInfo.reason || 'repeated', seconds, user.id,
  );
  if (!result || !result[1].length) return { error: 'Could not ban.' };
  return { ok: true, message: `Banned ${result[1].length} accounts.` };
}

async function undoCanvasAction(user, id) {
  const log = await getCanvasLog(id);
  if (!log) return { error: 'This entry does not exist anymore.' };
  if (user.userlvl < USERLVL.JANNY || !mayUndo(user, log.mod)) {
    return { error: 'You can not undo the action of a higher role.' };
  }
  const type = canvasActionType(log);
  const canvasId = canvasIdOf(log.canvasIdent);
  if (!canvasId) return { error: 'The canvas does not exist anymore.' };

  if (type === 'protect' || type === 'unprotect') {
    const [status, message] = await executeProtAction(
      type === 'protect' ? 'unprotect' : 'protect',
      `${log.x}_${log.y}`,
      `${log.x + log.width - 1}_${log.y + log.height - 1}`,
      canvasId,
      user,
    );
    return status === 200 ? { ok: true, message } : { error: message };
  }
  if (!SNAPSHOT_TYPES.includes(type)) {
    return { error: 'This action can not be undone.' };
  }
  const restored = await restoreSnapshot(id);
  if (restored === null) {
    return { error: 'The old pixels are gone, undo is not possible anymore.' };
  }
  await ModtoolsLogger.uploadImage(
    user, log.canvasIdent, log.x, log.y, log.width, log.height,
    `undo of #c${id} (${type})`, restored,
  );
  return { ok: true, message: `Restored ${restored} pixels.` };
}

/**
 * @param user the moderator
 * @param entryId "b<id>" or "c<id>"
 * @param mode 'undo' or 'repeat'
 * @return { ok, message } or { error }
 */
export async function runModUndo(user, entryId, mode) {
  const match = /^([bc])(\d{1,12})$/.exec(String(entryId));
  if (!match) return { error: 'Invalid entry.' };
  const id = Number(match[2]);
  if (match[1] === 'b') {
    if (mode === 'repeat') return repeatBan(user, id);
    return undoBan(user, id);
  }
  if (mode === 'repeat') return { error: 'This action can not be repeated.' };
  return undoCanvasAction(user, id);
}

/**
 * every change of the IID per device of an account
 * @return { entries, timezone }
 */
export async function getIIDHistory(userId) {
  const sessions = await getSessionsOfUser(userId);
  return {
    timezone: HISTORY_TIMEZONE,
    entries: buildIIDHistory(sessions),
  };
}

/*
 * Everything the players tab can do, as data. To add an action, add an
 * object to ACTIONS:
 *   id        the iidaction the server knows
 *   group     one of GROUPS
 *   label()   name of the button
 *   fields    inputs to show, see FIELDS
 *   output    'text' (default), 'json' (tables) or 'online'
 *   raw       the request is sent as it is, without iidaction
 *   minLvl    minimal user level, default trial mod
 *   noTrial   hidden from trial mods
 *   confirm() asks to tap twice, returns the text for the second tap
 *   prepare   (values) => the request fields, throws Error if invalid
 */
import { t } from 'ttag';
import { parseInterval } from '../../../core/utils.js';
import { USERLVL } from '../../../core/constants.js';

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const UID = /^[1-9]\d*$/;
const DISCORD_ID = /^\d{17,20}$/;

export const GROUPS = [
  ['lookup', () => t`Lookup`],
  ['moderate', () => t`Moderate`],
  ['discord', () => t`Discord`],
];

/* the inputs; `key` is where the value is kept, labels may be overridden */
export const FIELDS = {
  target: { key: 'target', trim: true, label: () => t`IID, UserID or Name` },
  iid: {
    key: 'iid',
    trim: true,
    label: () => 'IID',
    placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
  },
  bid: {
    key: 'bid',
    trim: true,
    label: () => 'BID',
    placeholder: 'xxxx-xxxxx-xxxx',
  },
  reason: { key: 'reason', label: () => t`Reason`, maxLength: 200 },
  duration: {
    key: 'duration',
    trim: true,
    label: () => t`Duration`,
    hint: () => t`(0 = infinite)`,
  },
  username: { key: 'username', label: () => t`Username`, maxLength: 200 },
  discordId: {
    key: 'discordId',
    trim: true,
    label: () => t`Discord ID`,
    placeholder: '123456789012345678',
    inputMode: 'numeric',
  },
  message: {
    key: 'message',
    label: () => t`Notification message`,
    kind: 'area',
    rows: 4,
    maxLength: 500,
  },
  identifiers: {
    key: 'identifiers',
    label: () => t`Identifiers`,
    kind: 'area',
    rows: 6,
  },
};

const field = (name, overrides) => ({ ...FIELDS[name], ...overrides });

function fail(message) {
  throw new Error(message);
}

/* 0 is allowed on purpose (infinite), anything unreadable is not */
function duration(text) {
  const value = text.trim();
  if (value === '0') return 0;
  return parseInterval(value)
    || fail(t`Duration is invalid, use 30m, 12h or 3d`);
}

const need = (value, message) => value || fail(message);

export const ACTIONS = [
  {
    id: 'status',
    group: 'lookup',
    label: () => t`Status`,
    fields: [field('target', { label: () => t`IID, UserID or Name` })],
    prepare: (v) => ({
      iidoruser: need(v.target, t`You must enter an IID or UserId`),
    }),
  },
  {
    id: 'checkFlag',
    group: 'lookup',
    label: () => t`Check flag`,
    output: 'json',
    fields: [field('target')],
    prepare: (v) => ({
      iidoruser: need(v.target, t`You must enter an IID or UserId`),
    }),
  },
  {
    id: 'checktwink',
    group: 'lookup',
    label: () => t`Linked accounts`,
    output: 'json',
    fields: [field('target', { label: () => 'IID' })],
    prepare: (v) => ({
      iidoruser: UUID.test(v.target)
        ? v.target : fail(t`You must enter a valid IID`),
    }),
  },
  {
    id: 'checkIID',
    group: 'lookup',
    label: () => t`Check IID`,
    output: 'json',
    fields: [field('target', { label: () => t`User ID` })],
    prepare: (v) => ({
      iidoruser: UID.test(v.target)
        && Number.isSafeInteger(Number(v.target))
        ? v.target : fail(t`You must enter a valid User ID`),
    }),
  },
  {
    id: 'iidhistory',
    group: 'lookup',
    label: () => t`IID history`,
    output: 'json',
    /* has an endpoint of its own instead of an iidaction */
    raw: true,
    fields: [field('target', { label: () => t`User ID, IID or Name` })],
    prepare: (v) => ({
      iidhistory: v.target || fail(t`You must enter a User ID, IID or Name`),
    }),
  },
  {
    id: 'checkproxy',
    group: 'lookup',
    label: () => t`Check proxy`,
    output: 'json',
    fields: [field('target', { label: () => t`IID or User ID` })],
    prepare: (v) => {
      const isUserId = UID.test(v.target)
        && Number.isSafeInteger(Number(v.target));
      if (!UUID.test(v.target) && !isUserId) {
        fail(t`Enter a valid IID or numeric User ID`);
      }
      return { iidoruser: v.target };
    },
  },
  {
    id: 'searchalts',
    group: 'lookup',
    label: () => t`Alt accounts`,
    output: 'json',
    fields: [field('target'), field('duration')],
    prepare: (v) => ({
      iidoruser: need(v.target, t`You must enter an IID or UserId`),
      time: duration(v.duration),
    }),
  },
  {
    id: 'baninfo',
    group: 'lookup',
    label: () => t`Ban info`,
    fields: [field('bid')],
    prepare: (v) => ({ bid: need(v.bid, t`You must enter an BID`) }),
  },
  {
    id: 'listonline',
    group: 'lookup',
    label: () => t`Online users`,
    output: 'online',
    fields: [],
    prepare: () => ({}),
  },

  {
    id: 'banid',
    group: 'moderate',
    label: () => t`Ban by ID`,
    confirm: () => t`Tap again to ban`,
    fields: [
      field('identifiers', {
        label: () => t`Account ID (UID), one per line`,
        placeholder: '12345',
      }),
      field('reason'),
      field('duration'),
    ],
    prepare: (v) => ({
      reason: need(v.reason, t`You must enter a reason`),
      time: duration(v.duration),
      identifiers: need(
        v.identifiers.trim(), t`You must enter at least one identifier`,
      ),
    }),
  },
  {
    id: 'baniid',
    group: 'moderate',
    label: () => t`Ban by IID`,
    noTrial: true,
    confirm: () => t`Tap again to ban`,
    fields: [
      field('identifiers', {
        label: () => t`IID, one per line`,
        placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
      }),
      field('reason'),
      field('duration'),
    ],
    prepare: (v) => ({
      reason: need(v.reason, t`You must enter a reason`),
      time: duration(v.duration),
      identifiers: need(
        v.identifiers.trim(), t`You must enter at least one identifier`,
      ),
    }),
  },
  {
    id: 'unban',
    group: 'moderate',
    label: () => t`Unban`,
    confirm: () => t`Tap again to unban`,
    fields: [
      field('identifiers', { label: () => t`IID, UID or BID, one per line` }),
    ],
    prepare: (v) => ({
      identifiers: need(
        v.identifiers.trim(),
        t`You must enter at least one IID, User Id or BID`,
      ),
    }),
  },
  {
    id: 'whitelist',
    group: 'moderate',
    label: () => t`Whitelist`,
    fields: [field('iid')],
    prepare: (v) => ({ iid: need(v.iid, t`You must enter an IID`) }),
  },
  {
    id: 'unwhitelist',
    group: 'moderate',
    label: () => t`Unwhitelist`,
    fields: [field('iid')],
    prepare: (v) => ({ iid: need(v.iid, t`You must enter an IID`) }),
  },
  {
    id: 'givecaptcha',
    group: 'moderate',
    label: () => t`Give CAPTCHA`,
    noTrial: true,
    fields: [field('iid')],
    prepare: (v) => ({ iid: need(v.iid, t`You must enter an IID`) }),
  },
  {
    id: 'giveNotif',
    group: 'moderate',
    label: () => t`Notify`,
    fields: [
      field('target', { label: () => t`IID, ID, or nickname` }),
      field('message'),
    ],
    prepare: (v) => {
      need(v.target, t`Enter an IID, User ID, or nickname`);
      need(v.message.trim(), t`Enter a notification message`);
      if (v.message.length > 500) {
        fail(t`Notification messages must be 500 characters or less`);
      }
      return { iidoruser: v.target, reason: v.message };
    },
  },
  {
    id: 'changeusername',
    group: 'moderate',
    label: () => t`Rename`,
    noTrial: true,
    confirm: () => t`Tap again to rename`,
    fields: [
      field('target', { label: () => t`UserID or Name` }),
      field('username'),
    ],
    prepare: (v) => ({
      iidoruser: need(v.target, t`You must enter a UserId`),
      username: need(v.username, t`You must enter a username`),
    }),
  },

  {
    id: 'linkdiscord',
    group: 'discord',
    label: () => t`Link Discord`,
    minLvl: USERLVL.MOD,
    fields: [
      field('target', { label: () => t`User ID / IID / Nickname` }),
      field('discordId'),
    ],
    prepare: (v) => {
      need(v.target, t`Enter a User ID, IID, or nickname`);
      if (!DISCORD_ID.test(v.discordId)) fail(t`Enter a valid Discord ID`);
      return { iidoruser: v.target, discordid: v.discordId };
    },
  },
  {
    id: 'unlinkdiscord',
    group: 'discord',
    label: () => t`Unlink Discord`,
    minLvl: USERLVL.MOD,
    confirm: () => t`Tap again to unlink`,
    fields: [
      field('target', { label: () => t`User ID / IID / Nickname` }),
      field('discordId', { label: () => t`Or Discord ID` }),
    ],
    prepare: (v) => {
      if (!v.target && !v.discordId) {
        fail(t`Enter either a User ID, IID, nickname, or Discord ID`);
      }
      if (!v.discordId) return { iidoruser: v.target };
      if (!DISCORD_ID.test(v.discordId)) fail(t`Enter a valid Discord ID`);
      return { discordid: v.discordId };
    },
  },
];

export function visibleActions(userlvl) {
  return ACTIONS.filter((action) => (
    userlvl >= (action.minLvl ?? USERLVL.TRIALMOD)
    && !(action.noTrial && userlvl === USERLVL.TRIALMOD)
  ));
}

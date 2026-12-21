/*
 * Descriptive Discord webhook logs.
 *
 * Every category has its own webhook URL in .env, leave it empty to disable:
 *   CHAT_EN_LOG_WEBHOOK_URL    public chat "en"
 *   CHAT_INT_LOG_WEBHOOK_URL   public chat "int"
 *   CHAT_ART_LOG_WEBHOOK_URL   public chat "art"
 *   MOD_AUDIT_WEBHOOK_URL      moderator actions (bans, mutes, rollbacks, ...)
 *   ADMIN_LOG_WEBHOOK_URL      admin-only actions
 *   ROLE_LOG_WEBHOOK_URL       staff role assignments / removals
 *   VIP_LOG_WEBHOOK_URL        VIP grants / revokes
 *   ANNOUNCE_LOG_WEBHOOK_URL   game announcements (create / edit / delete)
 *   FACTION_LOG_WEBHOOK_URL    factions (create, transfer, kick, wars, ...)
 *   USER_AUDIT_WEBHOOK_URL     everything users do ("all logs", DiscordAudit.js)
 */
import {
  CHAT_EN_LOG_WEBHOOK_URL,
  CHAT_INT_LOG_WEBHOOK_URL,
  CHAT_ART_LOG_WEBHOOK_URL,
  MOD_AUDIT_WEBHOOK_URL,
  ADMIN_LOG_WEBHOOK_URL,
  ROLE_LOG_WEBHOOK_URL,
  VIP_LOG_WEBHOOK_URL,
  ANNOUNCE_LOG_WEBHOOK_URL,
  FACTION_LOG_WEBHOOK_URL,
} from './config.js';
import { USERLVL } from './constants.js';
import { VIP_TIER } from './vip.js';
import {
  getNamesToIds, findUserByIdOrName, findUserByVipTarget,
} from '../data/sql/User.js';

const CATEGORIES = {
  chat_en: { url: CHAT_EN_LOG_WEBHOOK_URL, footer: 'Chat log · en' },
  chat_int: { url: CHAT_INT_LOG_WEBHOOK_URL, footer: 'Chat log · int' },
  chat_art: { url: CHAT_ART_LOG_WEBHOOK_URL, footer: 'Chat log · art' },
  mod: { url: MOD_AUDIT_WEBHOOK_URL, footer: 'Moderator log' },
  admin: { url: ADMIN_LOG_WEBHOOK_URL, footer: 'Admin log' },
  role: { url: ROLE_LOG_WEBHOOK_URL, footer: 'Role log' },
  vip: { url: VIP_LOG_WEBHOOK_URL, footer: 'VIP log' },
  announce: { url: ANNOUNCE_LOG_WEBHOOK_URL, footer: 'Announcement log' },
  faction: { url: FACTION_LOG_WEBHOOK_URL, footer: 'Faction log' },
};

const COLORS = {
  green: 0x2ECC71,
  red: 0xE74C3C,
  orange: 0xE67E22,
  blue: 0x3498DB,
  purple: 0x9B59B6,
  gold: 0xF1C40F,
  grey: 0x95A5A6,
  staff: 0xD83C3E,
};

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

export function getSafeWebhookUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  try {
    const webhook = new URL(value.trim());
    if (webhook.protocol !== 'https:'
      || !['discord.com', 'discordapp.com'].includes(webhook.hostname)
      || webhook.port
      || webhook.username
      || webhook.password
      || webhook.search
      || webhook.hash
      || !/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(webhook.pathname)
    ) {
      return null;
    }
    return webhook.href;
  } catch {
    return null;
  }
}

export function clip(value, max) {
  const str = (value === null || value === undefined) ? '' : String(value);
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

const LEVEL_NAMES = new Map([
  [USERLVL.ANONYM, 'Anonymous'],
  [USERLVL.REGISTERED, 'Registered'],
  [USERLVL.VERIFIED, 'Verified'],
  [USERLVL.CHATMOD, 'Chat moderator'],
  [USERLVL.CLEANER, 'Cleaner'],
  [USERLVL.JANNY, 'Janny'],
  [USERLVL.TRIALMOD, 'Trial moderator'],
  [USERLVL.MOD, 'Moderator'],
  [USERLVL.ADMIN, 'Admin'],
]);

export function levelName(lvl) {
  const num = Number(lvl);
  if (LEVEL_NAMES.has(num)) {
    return LEVEL_NAMES.get(num);
  }
  return Number.isFinite(num) ? `Level ${num}` : 'Unknown';
}

function userLabel(user) {
  if (!user) {
    return 'Unknown';
  }
  const name = user.name || user.username || 'Unknown';
  return user.id ? `${name} [${user.id}]` : String(name);
}

function actorLabel(actor) {
  if (!actor) {
    return 'Unknown';
  }
  return `${userLabel(actor)} (${levelName(actor.userlvl)})`;
}

async function nameOfId(id) {
  const num = Number(id);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return null;
  }
  try {
    const map = await getNamesToIds([num]);
    return map.get(num) || null;
  } catch {
    return null;
  }
}

async function labelOfId(id) {
  const name = await nameOfId(id);
  return name ? `${name} [${id}]` : `User [${id}]`;
}

const SECRET_KEY = /pass(?:word)?|token|secret|cookie|authorization|captcha|turnstile|email/i;
const BIG_KEY = /^(?:avatar|banner|image|file|upload|description|data)/i;

/**
 * "key: value" lines out of the scalar values of an object
 */
function detailLines(obj, skip = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return [];
  }
  const skipSet = new Set(skip.map((k) => k.toLowerCase()));
  const lines = [];
  Object.entries(obj).slice(0, 25).forEach(([key, value]) => {
    if (skipSet.has(key.toLowerCase())
      || SECRET_KEY.test(key)
      || BIG_KEY.test(key)
    ) {
      return;
    }
    if (typeof value !== 'string' && typeof value !== 'number'
      && typeof value !== 'boolean'
    ) {
      return;
    }
    const text = String(value).replace(/[\r\n]+/g, ' ').trim();
    if (!text) {
      return;
    }
    lines.push(`**${clip(key, 40)}:** ${clip(text, 200)}`);
  });
  return lines;
}

/**
 * readable text out of whatever a route answered with
 */
export function responseSummary(body) {
  if (body === undefined || body === null) {
    return '';
  }
  let text = Buffer.isBuffer(body) ? body.toString('utf8') : body;
  if (typeof text !== 'string') {
    try {
      text = JSON.stringify(text);
    } catch {
      return '';
    }
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string') {
      return clip(parsed, 400);
    }
    if (parsed && Array.isArray(parsed.errors)) {
      return clip(parsed.errors.join('; '), 400);
    }
    if (parsed && typeof parsed.error === 'string') {
      return clip(parsed.error, 400);
    }
    if (parsed && typeof parsed.message === 'string') {
      return clip(parsed.message, 400);
    }
    if (parsed && typeof parsed.status === 'string') {
      return clip(parsed.status, 400);
    }
    return '';
  } catch {
    return clip(text.replace(/[\r\n]+/g, ' '), 400);
  }
}

function resultField(status, text) {
  const ok = status < 400;
  const base = ok ? '✅ Success' : `❌ Failed (HTTP ${status})`;
  return {
    name: 'Result',
    value: clip(text ? `${base}\n${text}` : base, 1024),
    inline: false,
  };
}

/* ------------------------------------------------------------------ */
/* sending (batched, rate-limit aware)                                  */
/* ------------------------------------------------------------------ */

const queues = new Map();
const warned = new Set();
const MAX_QUEUE = 300;
const FLUSH_DELAY = 1500;
const MAX_BATCH_CHARS = 5500;

function embedSize(embed) {
  let size = (embed.title || '').length + (embed.description || '').length;
  size += (embed.footer?.text || '').length;
  size += (embed.author?.name || '').length;
  (embed.fields || []).forEach((field) => {
    size += field.name.length + field.value.length;
  });
  return size;
}

function sanitizeEmbed(embed) {
  const clean = { ...embed };
  if (clean.title) clean.title = clip(clean.title, 256);
  if (clean.description) clean.description = clip(clean.description, 4000);
  if (clean.author?.name) {
    clean.author = { ...clean.author, name: clip(clean.author.name, 256) };
  }
  if (clean.footer?.text) {
    clean.footer = { ...clean.footer, text: clip(clean.footer.text, 2048) };
  }
  if (clean.fields) {
    clean.fields = clean.fields
      .filter((f) => f && f.name && f.value)
      .slice(0, 25)
      .map((f) => ({
        name: clip(f.name, 256),
        value: clip(f.value, 1024),
        inline: Boolean(f.inline),
      }));
  }
  return clean;
}

function scheduleFlush(url, state, delay) {
  if (state.timer) {
    return;
  }
  state.timer = setTimeout(() => {
    // eslint-disable-next-line no-use-before-define
    flush(url, state);
  }, delay);
  if (state.timer.unref) {
    state.timer.unref();
  }
}

async function flush(url, state) {
  state.timer = null;
  if (!state.embeds.length) {
    return;
  }
  const wait = state.blockedUntil - Date.now();
  if (wait > 0) {
    scheduleFlush(url, state, wait + 50);
    return;
  }
  const batch = [state.embeds.shift()];
  let size = embedSize(batch[0]);
  while (state.embeds.length && batch.length < 10) {
    const nextSize = embedSize(state.embeds[0]);
    if (size + nextSize > MAX_BATCH_CHARS) {
      break;
    }
    size += nextSize;
    batch.push(state.embeds.shift());
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ['allowed_mentions']: { parse: [] },
        embeds: batch,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 429) {
      let retryMs = 2000;
      try {
        const data = await response.json();
        retryMs = Math.ceil((Number(data.retry_after) || 2) * 1000);
      } catch {
        // keep default
      }
      state.blockedUntil = Date.now() + retryMs;
      state.embeds.unshift(...batch);
    } else if (!response.ok) {
      console.error(`Discord log delivery failed with HTTP ${response.status}`);
    }
  } catch (error) {
    console.error(`Discord log delivery failed (${error.name || 'Error'})`);
  }
  if (state.embeds.length) {
    scheduleFlush(url, state, FLUSH_DELAY);
  }
}

export function sendLog(category, embed) {
  try {
    const cfg = CATEGORIES[category];
    if (!cfg || !cfg.url) {
      return;
    }
    const url = getSafeWebhookUrl(cfg.url);
    if (!url) {
      if (!warned.has(category)) {
        warned.add(category);
        console.error(`Discord "${category}" log webhook URL is invalid`);
      }
      return;
    }
    let state = queues.get(url);
    if (!state) {
      state = { embeds: [], timer: null, blockedUntil: 0 };
      queues.set(url, state);
    }
    state.embeds.push(sanitizeEmbed({
      timestamp: new Date().toISOString(),
      footer: { text: cfg.footer },
      ...embed,
    }));
    if (state.embeds.length > MAX_QUEUE) {
      state.embeds.splice(0, state.embeds.length - MAX_QUEUE);
    }
    scheduleFlush(url, state, FLUSH_DELAY);
  } catch (error) {
    console.error(`Discord log failed (${error.name || 'Error'})`);
  }
}

/* ------------------------------------------------------------------ */
/* chat                                                                 */
/* ------------------------------------------------------------------ */

const CHAT_CATEGORY = { en: 'chat_en', int: 'chat_int', art: 'chat_art' };

export function logChat(channelName, {
  id, name, userlvl, tag, message, country,
}) {
  const category = CHAT_CATEGORY[channelName];
  if (!category || !CATEGORIES[category].url) {
    return;
  }
  const parts = [
    `ID ${id}`,
    levelName(userlvl),
  ];
  if (country && country !== 'xx') {
    parts.push(String(country).toUpperCase());
  }
  parts.push(`#${channelName}`);
  sendLog(category, {
    color: userlvl >= USERLVL.CHATMOD ? COLORS.staff : COLORS.blue,
    author: { name: `${tag ? `[${tag}] ` : ''}${name}` },
    description: clip(message, 4000),
    footer: { text: parts.join(' · ') },
  });
}

/* ------------------------------------------------------------------ */
/* announcements                                                        */
/* ------------------------------------------------------------------ */

const ANN_FIELDS = ['title', 'category', 'pinned', 'active', 'content'];

export function logAnnouncement(action, user, announcement, before = null) {
  if (!CATEGORIES.announce.url) {
    return;
  }
  const who = actorLabel(user);
  const title = announcement?.title || before?.title || '(untitled)';
  const idText = announcement?.id ?? before?.id;
  const verb = { created: 'created', edited: 'edited', deleted: 'deleted' }[action]
    || action;
  const fields = [];
  if (announcement) {
    fields.push(
      { name: 'Category', value: String(announcement.category ?? '-'), inline: true },
      { name: 'Pinned', value: announcement.pinned ? 'Yes' : 'No', inline: true },
      { name: 'Visible', value: announcement.active ? 'Yes' : 'No', inline: true },
    );
  }
  if (action === 'edited' && before && announcement) {
    const changes = [];
    ANN_FIELDS.forEach((key) => {
      if (before[key] !== announcement[key]) {
        changes.push(
          `**${key}:** ${clip(before[key], 120)} → ${clip(announcement[key], 120)}`,
        );
      }
    });
    fields.push({
      name: 'Changes',
      value: changes.length ? changes.join('\n') : 'No visible changes',
      inline: false,
    });
  }
  const content = announcement?.content ?? before?.content;
  if (content && action !== 'edited') {
    fields.push({ name: 'Content', value: clip(content, 900), inline: false });
  }
  sendLog('announce', {
    title: `📢 Announcement ${action}`,
    color: { created: COLORS.green, edited: COLORS.orange, deleted: COLORS.red }[action]
      || COLORS.blue,
    description: `**${who}** ${verb} announcement #${idText}: **${clip(title, 200)}**`,
    fields,
  });
}

/* ------------------------------------------------------------------ */
/* factions                                                             */
/* ------------------------------------------------------------------ */

const FACTION_ACTIONS = {
  create: ['🏳️ Faction created', 'created the faction', COLORS.green],
  delete: ['🗑️ Faction deleted', 'deleted the faction', COLORS.red],
  'settings.update': ['⚙️ Faction settings changed', 'changed the settings of', COLORS.orange],
  'config.update': ['⚙️ Faction config changed', 'changed the config of', COLORS.orange],
  'member.join': ['➕ Member joined', 'joined the faction', COLORS.green],
  'member.leave': ['➖ Member left', 'left the faction', COLORS.orange],
  'member.kick': ['👢 Member kicked', 'kicked from the faction:', COLORS.red, 'user'],
  'member.rank': ['🎖️ Member rank changed', 'changed the rank of', COLORS.purple, 'user'],
  'member.permissions': ['🔑 Member permissions changed', 'changed the permissions of', COLORS.purple, 'user'],
  'owner.leave': ['🚪 Owner left', 'left the faction as its owner', COLORS.red],
  'ownership.transfer': ['👑 Ownership transferred', 'transferred ownership to', COLORS.gold, 'user'],
  'invite.create': ['✉️ Invite created', 'created an invite for', COLORS.blue],
  'invite.accept': ['✉️ Invite accepted', 'joined using an invite to', COLORS.green],
  'application.create': ['📝 Application sent', 'applied to join', COLORS.blue],
  'alliance.create': ['🤝 Alliance created', 'created an alliance with', COLORS.green],
  'alliance.dissolve': ['💔 Alliance dissolved', 'dissolved the alliance of', COLORS.red],
  'alliance.invite': ['🤝 Alliance invite', 'invited a faction to the alliance of', COLORS.blue],
  'alliance.invite_accept': ['🤝 Alliance invite accepted', 'accepted an alliance invite for', COLORS.green],
  'alliance.invite_decline': ['🤝 Alliance invite declined', 'declined an alliance invite for', COLORS.orange],
  'alliance.leave': ['🤝 Alliance left', 'left an alliance with', COLORS.orange],
  'alliance.remove_member': ['🤝 Alliance member removed', 'removed a faction from the alliance of', COLORS.red],
  'alliance.request': ['🤝 Alliance request', 'requested to join an alliance with', COLORS.blue],
  'alliance.settings': ['🤝 Alliance settings changed', 'changed alliance settings of', COLORS.orange],
  'alliance.transfer_leadership': ['👑 Alliance leadership transferred', 'transferred alliance leadership from', COLORS.gold],
  'nap.propose': ['📜 NAP proposed', 'proposed a non-aggression pact for', COLORS.blue],
  'nap.approve': ['📜 NAP approved', 'approved a non-aggression pact for', COLORS.green],
  'nap.reject': ['📜 NAP rejected', 'rejected a non-aggression pact for', COLORS.orange],
  'nap.end': ['📜 NAP ended', 'ended a non-aggression pact of', COLORS.red],
  'diplomacy.war': ['⚔️ War declared', 'declared war from', COLORS.red],
  'diplomacy.peace': ['🕊️ Peace', 'made peace for', COLORS.green],
};

async function factionNameFromConnection(connection, factionId) {
  try {
    const rows = await connection.query(
      'SELECT name, title FROM Factions WHERE id = ? LIMIT 1',
      [factionId],
    );
    if (rows && rows[0]) {
      return rows[0].title
        ? `${rows[0].title} (${rows[0].name})`
        : rows[0].name;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * called from writeAudit() in routes/api/factions.js
 * @param connection mariadb connection of the running transaction
 */
export async function logFactionAudit(
  connection, factionId, actorId, action, targetId = null, meta = null,
) {
  try {
    if (!CATEGORIES.faction.url) {
      return;
    }
    const info = FACTION_ACTIONS[action];
    if (!info) {
      return;
    }
    const [title, verb, color, targetKind] = info;
    const [factionName, actorName] = await Promise.all([
      factionNameFromConnection(connection, factionId),
      nameOfId(actorId),
    ]);
    const factionText = factionName || `Faction #${factionId}`;
    const actorText = actorName ? `${actorName} [${actorId}]` : `User [${actorId}]`;
    let sentence = `**${actorText}** ${verb}`;
    if (targetKind === 'user' && targetId) {
      sentence += ` **${await labelOfId(targetId)}**`;
      sentence += ` in **${factionText}**`;
    } else if (/^(?:alliance|nap|diplomacy)/.test(action)) {
      sentence += ` **${factionText}**`;
      if (targetId) {
        sentence += ` (target #${targetId})`;
      }
    } else if (/^(?:create|delete|settings|config|member\.(?:join|leave)|owner|invite|application)/.test(action)) {
      sentence += ` **${factionText}**`;
    } else {
      sentence += ` **${factionText}**`;
    }
    const fields = [
      { name: 'Faction', value: factionText, inline: true },
      { name: 'Action', value: action, inline: true },
    ];
    const lines = detailLines(meta);
    if (lines.length) {
      fields.push({ name: 'Details', value: lines.join('\n'), inline: false });
    }
    sendLog('faction', {
      title, color, description: sentence, fields,
    });
  } catch (error) {
    console.error(`Discord faction log failed (${error.name || 'Error'})`);
  }
}

const LEGACY_FACTION_ROUTES = {
  '/api/factioncreate': ['🏳️ Faction created', 'created a faction', COLORS.green],
  '/api/factiondelete': ['🗑️ Faction deleted', 'deleted a faction', COLORS.red],
  '/api/factionchange': ['⚙️ Faction changed', 'changed faction settings', COLORS.orange],
  '/api/userfactionchange': ['🎖️ Member changed', 'changed a faction member', COLORS.purple],
  '/api/factionrolechange': ['🔑 Faction role changed', 'changed a faction role', COLORS.purple],
  '/api/factionrolecreate': ['🔑 Faction role created', 'created a faction role', COLORS.green],
  '/api/factionroledelete': ['🔑 Faction role deleted', 'deleted a faction role', COLORS.red],
  '/api/factionrolejoin': ['🔑 Faction role assigned', 'assigned a faction role', COLORS.purple],
  '/api/factionroleleave': ['🔑 Faction role removed', 'removed a faction role', COLORS.orange],
  '/api/factionjoin': ['➕ Member joined', 'joined a faction', COLORS.green],
  '/api/factionleave': ['➖ Member left', 'left a faction', COLORS.orange],
  '/api/factionkickban': ['👢 Member kicked / banned', 'kicked or banned a faction member', COLORS.red],
  '/api/factionunban': ['♻️ Member unbanned', 'unbanned a faction member', COLORS.green],
  '/api/factioninvitecreate': ['✉️ Invite created', 'created a faction invite', COLORS.blue],
  '/api/factioninvitedelete': ['✉️ Invite deleted', 'deleted a faction invite', COLORS.orange],
  '/api/factioninviteuse': ['✉️ Invite used', 'used a faction invite', COLORS.green],
};

function logLegacyFaction(req, status, text) {
  const info = LEGACY_FACTION_ROUTES[req.auditPath];
  const actor = req.auditActor;
  if (!info || !actor || status >= 400 || !CATEGORIES.faction.url) {
    return false;
  }
  const [title, verb, color] = info;
  const lines = detailLines(req.body);
  const fields = [];
  if (lines.length) {
    fields.push({ name: 'Details', value: lines.join('\n'), inline: false });
  }
  if (text) {
    fields.push({ name: 'Result', value: clip(text, 500), inline: false });
  }
  sendLog('faction', {
    title,
    color,
    description: `**${userLabel(actor)}** ${verb}`,
    fields,
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* moderator / admin / role / vip (from the modtools API)                 */
/* ------------------------------------------------------------------ */

// read only lookups, not worth a log entry
const READ_ONLY_KEYS = new Set([
  'livelog', 'cleanerstat', 'modlist', 'gamestate', 'modactions',
  'staffactivity', 'getcooldowninfo', 'iidhistory', 'lastts',
]);
const READ_ONLY_IID_ACTIONS = new Set([
  'listonline', 'checktwink', 'checkproxy', 'status',
]);

const ADMIN_KEY_LABELS = {
  textaction: ['📣 Server text action', 'ran a server text action'],
  startchaos: ['🌪️ Chaos mode started', 'started chaos mode'],
  stopchaos: ['🛑 Chaos mode stopped', 'stopped chaos mode'],
  setpermanentcooldown: ['⏱️ Permanent cooldown set', 'set a permanent cooldown'],
  resetpermanentcooldown: ['⏱️ Permanent cooldown reset', 'reset a permanent cooldown'],
  quickaction: ['⚡ Quick action', 'ran a quick action'],
};

const MOD_KEY_LABELS = {
  mediaaction: ['🖼️ Media moderation', 'moderated media'],
  protaction: ['🛡️ Area protection', 'changed area protection'],
  rollbackdate: ['⏪ Canvas rollback', 'rolled back a canvas area'],
  watchaction: ['👁️ Area watch', 'used the area watch tool'],
  cleaneraction: ['🧹 Cleaner', 'used the cleaner tool'],
  cleanercancel: ['🧹 Cleaner cancelled', 'cancelled a cleaner job'],
  pastecolor: ['🎨 Color paste', 'pasted a color over an area'],
  replacecolor: ['🎨 Color replace', 'replaced a color in an area'],
  imageaction: ['🖌️ Image tool', 'used the image tool'],
  modundo: ['↩️ Moderation action undone', 'undid or repeated a moderation action'],
};

const IID_VERBS = {
  ban: ['🔨 Ban', 'banned', COLORS.red],
  unban: ['♻️ Unban', 'unbanned', COLORS.green],
  mute: ['🔇 Mute', 'muted', COLORS.orange],
  unmute: ['🔊 Unmute', 'unmuted', COLORS.green],
  givecaptcha: ['🤖 Captcha forced', 'forced a captcha on', COLORS.blue],
  whitelist: ['✅ Whitelist', 'whitelisted', COLORS.green],
  unwhitelist: ['🚫 Whitelist removed', 'removed from the whitelist', COLORS.orange],
  changeusername: ['✏️ Username changed', 'changed the username of', COLORS.purple],
  baniid: ['🔨 IID ban', 'banned by IID', COLORS.red],
  unbaniid: ['♻️ IID unban', 'lifted the IID ban of', COLORS.green],
  linkdiscord: ['🔗 Discord linked', 'linked a Discord account to', COLORS.blue],
  unlinkdiscord: ['🔗 Discord unlinked', 'unlinked the Discord account of', COLORS.orange],
};

function areaText(body) {
  if (body.ulcoor && body.brcoor) {
    return `${body.ulcoor} → ${body.brcoor}`;
  }
  return null;
}

function genericFields(body, skip) {
  const lines = detailLines(body, skip);
  return lines.length
    ? [{ name: 'Request details', value: lines.join('\n'), inline: false }]
    : [];
}

function buildChatDelete(req, status, text, targetName) {
  const actor = req.auditActor;
  const body = req.body || {};
  if (body.deleteOwn === true) {
    return null;
  }
  let sentence;
  if (body.userId !== undefined) {
    sentence = `cleared **all public chat messages** of **${targetName || `User [${body.userId}]`}**`;
  } else if (body.channelId !== undefined) {
    sentence = `**cleared the whole chat channel** #${body.channelId}`;
  } else {
    sentence = `deleted chat message **#${body.messageId}**`;
  }
  return {
    category: 'mod',
    embed: {
      title: '💬 Chat moderation',
      color: status < 400 ? COLORS.orange : COLORS.grey,
      description: `**${actorLabel(actor)}** ${sentence}`,
      fields: [resultField(status, text)],
    },
  };
}

async function buildVip(req, status, text) {
  const actor = req.auditActor;
  const body = req.body || {};
  const grant = body.vipaction === 'grant';
  const tierNum = grant ? Number(body.viptier) : VIP_TIER.NONE;
  const tierLabel = {
    [VIP_TIER.EMPEROR]: 'Emperor (VIP++)',
    [VIP_TIER.KING]: 'King (VIP+)',
    [VIP_TIER.PRINCE]: 'Prince (VIP)',
  }[tierNum] || 'VIP';
  let target = null;
  try {
    target = await findUserByVipTarget(String(body.viptarget || ''));
  } catch {
    // ignore
  }
  const targetText = target
    ? userLabel(target)
    : `"${clip(body.viptarget, 100)}"`;
  const sentence = grant
    ? `**${actorLabel(actor)}** granted **${tierLabel}** to **${targetText}**`
    : `**${actorLabel(actor)}** revoked the VIP membership of **${targetText}**`;
  const fields = [
    { name: 'Staff', value: userLabel(actor), inline: true },
    { name: 'Target', value: targetText, inline: true },
    { name: 'Action', value: grant ? 'Grant' : 'Revoke', inline: true },
  ];
  if (grant) {
    fields.push(
      { name: 'Tier', value: tierLabel, inline: true },
      {
        name: 'Duration',
        value: clip(body.vipduration || 'permanent', 100),
        inline: true,
      },
    );
  }
  fields.push(
    { name: 'Reason', value: clip(body.vipreason || '-', 500), inline: false },
    resultField(status, text),
  );
  let color = COLORS.grey;
  if (status < 400) {
    color = grant ? COLORS.gold : COLORS.red;
  }
  return {
    category: 'vip',
    embed: {
      title: grant ? '💎 VIP granted' : '💔 VIP revoked',
      color,
      description: sentence,
      fields,
    },
  };
}

async function buildRole(req, status, text) {
  const actor = req.auditActor;
  const body = req.body || {};
  const promote = Boolean(body.makemod);
  let prevUser = null;
  try {
    prevUser = req.auditPrev ? await req.auditPrev : null;
  } catch {
    prevUser = null;
  }
  const ref = promote ? body.makemod : body.remmod;
  let targetText;
  if (prevUser && prevUser.id) {
    targetText = userLabel(prevUser);
  } else if (!promote) {
    targetText = await labelOfId(ref);
  } else {
    targetText = `"${clip(ref, 100)}"`;
  }
  const prevLevel = prevUser && prevUser.userlvl !== undefined
    ? levelName(prevUser.userlvl) : null;
  const fields = [
    { name: 'Assigned by', value: actorLabel(actor), inline: true },
    { name: 'Target', value: targetText, inline: true },
  ];
  let sentence;
  if (promote) {
    const newLevel = levelName(parseInt(body.userlvl, 10));
    sentence = `**${actorLabel(actor)}** assigned the role **${newLevel}** to **${targetText}**`;
    fields.push({ name: 'New role', value: newLevel, inline: true });
  } else {
    sentence = `**${actorLabel(actor)}** removed all moderation rights from **${targetText}**`;
  }
  if (prevLevel) {
    sentence += ` (previous role: ${prevLevel})`;
    fields.push({ name: 'Previous role', value: prevLevel, inline: true });
  }
  fields.push(resultField(status, text));
  let color = COLORS.grey;
  if (status < 400) {
    color = promote ? COLORS.green : COLORS.red;
  }
  return {
    category: 'role',
    embed: {
      title: promote ? '🎖️ Staff role assigned' : '🔻 Staff role removed',
      color,
      description: sentence,
      fields,
    },
  };
}

function buildIid(req, status, text) {
  const actor = req.auditActor;
  const body = req.body || {};
  const action = String(body.iidaction);
  if (READ_ONLY_IID_ACTIONS.has(action)) {
    return null;
  }
  const [title, verb, okColor] = IID_VERBS[action]
    || [`🛠️ ${clip(action, 40)}`, `ran **${clip(action, 40)}** on`, COLORS.blue];
  const target = body.iidoruser || body.username || body.iid || body.bid
    || (typeof body.identifiers === 'string'
      ? body.identifiers.split(/\r?\n/).filter(Boolean).slice(0, 5).join(', ')
      : null);
  const targetText = target ? `**${clip(target, 200)}**` : 'a player';
  const fields = [];
  if (target) {
    fields.push({ name: 'Target', value: clip(target, 300), inline: true });
  }
  if (body.time) {
    fields.push({ name: 'Duration', value: clip(body.time, 100), inline: true });
  }
  fields.push({ name: 'Staff', value: userLabel(actor), inline: true });
  if (body.reason) {
    fields.push({ name: 'Reason', value: clip(body.reason, 600), inline: false });
  }
  if (body.discordid) {
    fields.push({
      name: 'Discord ID', value: clip(body.discordid, 40), inline: true,
    });
  }
  fields.push(resultField(status, text));
  return {
    category: 'mod',
    embed: {
      title,
      color: status < 400 ? okColor : COLORS.grey,
      description: `**${actorLabel(actor)}** ${verb} ${targetText}`,
      fields,
    },
  };
}

function buildLabelled(req, status, text, key, labels, category) {
  const actor = req.auditActor;
  const body = req.body || {};
  const [title, verb] = labels[key];
  const value = body[key];
  const mode = (typeof value === 'string' && value.length < 60
    && value !== 'true') ? ` (**${value}**)` : '';
  const fields = [{ name: 'Staff', value: userLabel(actor), inline: true }];
  const area = areaText(body);
  if (area) {
    fields.push({ name: 'Area', value: area, inline: true });
  }
  if (body.canvasid !== undefined) {
    fields.push({ name: 'Canvas', value: String(body.canvasid), inline: true });
  }
  if (body.reason) {
    fields.push({ name: 'Reason', value: clip(body.reason, 600), inline: false });
  }
  fields.push(...genericFields(body, [
    key, 'ulcoor', 'brcoor', 'canvasid', 'reason',
  ]));
  fields.push(resultField(status, text));
  return {
    category,
    embed: {
      title,
      color: status < 400
        ? (category === 'admin' ? COLORS.staff : COLORS.orange)
        : COLORS.grey,
      description: `**${actorLabel(actor)}** ${verb}${mode}`,
      fields,
    },
  };
}

/**
 * Called by the audit middleware once a request finished
 * @param req express request (with auditPath, auditActor, auditPrev)
 * @param status http status
 * @param responseBody whatever the route sent
 * @return true if the request was handled (so no generic moderator log)
 */
export async function logStaffRequest(req, status, responseBody) {
  try {
    const actor = req.auditActor;
    const path = req.auditPath;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const text = responseSummary(responseBody);

    if (req.method === 'POST' && path.startsWith('/api/faction')
      && LEGACY_FACTION_ROUTES[path]
    ) {
      return logLegacyFaction(req, status, text);
    }

    if (!actor || actor.userlvl < USERLVL.CHATMOD) {
      return false;
    }

    let built = null;
    if (path === '/api/chatmoderation/delete') {
      const targetName = body.userId !== undefined
        ? await labelOfId(body.userId) : null;
      built = buildChatDelete(req, status, text, targetName);
      if (!built) {
        return false;
      }
    } else if (path === '/api/modtools' || path === '/api/modtools/') {
      const keys = Object.keys(body);
      if (!keys.length || keys.some((key) => READ_ONLY_KEYS.has(key))) {
        return true;
      }
      if (body.managevip) {
        built = await buildVip(req, status, text);
      } else if (body.makemod || body.remmod) {
        built = await buildRole(req, status, text);
      } else if (keys.some((key) => ADMIN_KEY_LABELS[key])) {
        const key = keys.find((k) => ADMIN_KEY_LABELS[k]);
        built = buildLabelled(req, status, text, key, ADMIN_KEY_LABELS, 'admin');
      } else if (body.iidaction) {
        built = buildIid(req, status, text);
      } else if (keys.some((key) => MOD_KEY_LABELS[key])) {
        const key = keys.find((k) => MOD_KEY_LABELS[k]);
        built = buildLabelled(req, status, text, key, MOD_KEY_LABELS, 'mod');
      } else {
        built = {
          category: 'mod',
          embed: {
            title: '🛠️ Moderator action',
            color: status < 400 ? COLORS.orange : COLORS.grey,
            description: `**${actorLabel(actor)}** used ${keys.slice(0, 5).map((k) => `\`${clip(k, 40)}\``).join(', ')}`,
            fields: [
              ...genericFields(body, []),
              resultField(status, text),
            ],
          },
        };
      }
      if (!built) {
        return true;
      }
    } else {
      return false;
    }

    // admin actions of an admin always also go to the moderator log? No:
    // each category has its own channel, so only send it once.
    sendLog(built.category, built.embed);
    return true;
  } catch (error) {
    console.error(`Discord staff log failed (${error.name || 'Error'})`);
    return false;
  }
}

/**
 * fetch a user record before a role change, so the log can show the
 * previous role. Returns a promise or null.
 */
export function prefetchRoleTarget(req) {
  const body = req.body;
  if (!body || typeof body !== 'object') {
    return null;
  }
  const ref = body.makemod || body.remmod;
  if (!ref || (typeof ref !== 'string' && typeof ref !== 'number')) {
    return null;
  }
  return Promise.resolve(findUserByIdOrName(ref)).catch(() => null);
}

/**
 * staff chat commands (see ChatProvider.adminCommands)
 */
export function logStaffCommand(user, command, channelId) {
  const category = user.userlvl >= USERLVL.ADMIN ? 'admin' : 'mod';
  if (!CATEGORIES[category].url) {
    return;
  }
  sendLog(category, {
    title: '⌨️ Staff chat command',
    color: COLORS.staff,
    description: `**${actorLabel(user)}** ran a chat command in channel #${channelId}`,
    fields: [
      { name: 'Command', value: `\`${clip(command, 500)}\``, inline: false },
    ],
  });
}

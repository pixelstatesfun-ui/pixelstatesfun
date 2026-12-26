/*
 * Pure helpers for chat message normalization, deduplication, history merging,
 * and channel-view subscription tracking.
 */

export function normalizeChannelId(cid) {
  const numeric = Number(cid);
  return Number.isFinite(numeric) ? numeric : cid;
}

export function hasChannelView(channelViews, cid) {
  if (!channelViews || typeof channelViews !== 'object') {
    return false;
  }
  const normalized = normalizeChannelId(cid);
  return Boolean(channelViews[normalized] || channelViews[String(normalized)]);
}

function getPositiveMsgId(messageArray) {
  if (!Array.isArray(messageArray)) return 0;
  const msgId = Number(messageArray[5]);
  return Number.isSafeInteger(msgId) && msgId > 0 ? msgId : 0;
}

export function appendChannelMessage(
  existingMessages,
  messageArray,
  maxMessages = 100,
) {
  const base = Array.isArray(existingMessages) ? existingMessages : [];
  if (!Array.isArray(messageArray)) {
    return base;
  }

  const incomingId = getPositiveMsgId(messageArray);
  if (incomingId > 0) {
    const existingIdx = base.findIndex(
      (msg) => getPositiveMsgId(msg) === incomingId,
    );
    if (existingIdx !== -1) {
      const updated = base.slice();
      updated[existingIdx] = messageArray;
      return updated;
    }
  }

  const next = [...base, messageArray];
  if (maxMessages > 0 && next.length > maxMessages) {
    return next.slice(next.length - maxMessages);
  }
  return next;
}

export function mergeChannelHistory(
  existingMessages,
  historyMessages,
  maxMessages = 100,
) {
  const history = Array.isArray(historyMessages) ? historyMessages : [];
  const live = Array.isArray(existingMessages) ? existingMessages : [];

  if (!live.length) {
    return maxMessages > 0 && history.length > maxMessages
      ? history.slice(history.length - maxMessages)
      : history.slice();
  }

  const seenIds = new Set();
  const merged = [];

  for (let i = 0; i < history.length; i += 1) {
    const msg = history[i];
    const msgId = getPositiveMsgId(msg);
    if (msgId > 0) {
      if (seenIds.has(msgId)) continue;
      seenIds.add(msgId);
    }
    merged.push(msg);
  }

  for (let i = 0; i < live.length; i += 1) {
    const msg = live[i];
    const msgId = getPositiveMsgId(msg);
    if (msgId > 0) {
      if (seenIds.has(msgId)) continue;
      seenIds.add(msgId);
    }
    merged.push(msg);
  }

  if (maxMessages > 0 && merged.length > maxMessages) {
    return merged.slice(merged.length - maxMessages);
  }
  return merged;
}

export function getChatMessageKey(message, index = 0) {
  const msgId = getPositiveMsgId(message);
  if (msgId > 0) {
    return `m-${msgId}`;
  }
  const ts = Array.isArray(message) ? (message[4] || 0) : 0;
  const uid = Array.isArray(message) ? (message[3] || 0) : 0;
  return `local-${uid}-${ts}-${index}`;
}

export function buildChatViewChannelIds(channelViews, extraChannelId = null) {
  const ids = new Set();
  if (channelViews && typeof channelViews === 'object') {
    const keys = Object.keys(channelViews);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (!channelViews[key]) continue;
      const numeric = Number(key);
      if (Number.isFinite(numeric) && numeric > 0) {
        ids.add(numeric);
      }
    }
  }
  if (extraChannelId !== null && extraChannelId !== undefined) {
    const numeric = Number(extraChannelId);
    if (Number.isFinite(numeric) && numeric > 0) {
      ids.add(numeric);
    }
  }
  return Array.from(ids);
}

const PUBLIC_PRIORITY_ORDER = ['en', 'int', 'art'];
const REPLY_PREFIX_REGEX = /^↩\[(\d+)\|([^|\]]+)\|([^\]]*)\]\s?([\s\S]*)$/;
const REPLY_MAX_AUTHOR_LEN = 20;
const REPLY_MAX_SNIPPET_LEN = 36;
const CHANNEL_TYPE_PUBLIC = 0;
const CHANNEL_TYPE_DM = 1;
const CHANNEL_TYPE_GROUP = 2;
const CHANNEL_TYPE_FACTION = 3;

function sanitizeReplyField(value, maxLen) {
  const cleaned = String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[|\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Strip nested reply headers and simplify markdown mentions/attachments into
 * a short plain-text preview suitable for a reply banner or quote line.
 */
export function formatReplyPreviewText(rawText, maxChars = REPLY_MAX_SNIPPET_LEN) {
  const parsed = parseReplyMessage(rawText);
  const plain = String(parsed.body || '')
    .replace(/@\[([^\]]+)\]\(\d+\)/g, '@$1')
    .replace(/\$\[([^\]]+)\]\([^)]+\)/g, '[$1]')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= maxChars) return plain;
  return `${plain.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function buildReplyPrefix(replyTarget) {
  if (!replyTarget || typeof replyTarget !== 'object') {
    return '';
  }
  const msgId = Number(replyTarget.msgId);
  const safeId = Number.isSafeInteger(msgId) && msgId > 0 ? msgId : 0;
  const author = sanitizeReplyField(replyTarget.author, REPLY_MAX_AUTHOR_LEN);
  if (!author) {
    return '';
  }
  const snippet = sanitizeReplyField(
    formatReplyPreviewText(replyTarget.snippet ?? replyTarget.msg ?? '', REPLY_MAX_SNIPPET_LEN),
    REPLY_MAX_SNIPPET_LEN,
  );
  return `↩[${safeId}|${author}|${snippet}] `;
}

export function getReplyInputMaxLength(replyTarget, totalMaxLength = 200) {
  const prefix = buildReplyPrefix(replyTarget);
  if (!prefix) {
    return totalMaxLength;
  }
  return Math.max(20, totalMaxLength - prefix.length);
}

export function encodeReplyMessage(replyTarget, body, totalMaxLength = 200) {
  const cleanBody = String(body || '').trim();
  if (!cleanBody) {
    return '';
  }
  const prefix = buildReplyPrefix(replyTarget);
  if (!prefix) {
    return cleanBody.slice(0, totalMaxLength);
  }
  const maxBodyLen = Math.max(1, totalMaxLength - prefix.length);
  return `${prefix}${cleanBody.slice(0, maxBodyLen)}`;
}

export function parseReplyMessage(rawText) {
  if (typeof rawText !== 'string' || !rawText.startsWith('↩[')) {
    return { reply: null, body: typeof rawText === 'string' ? rawText : '' };
  }
  const match = REPLY_PREFIX_REGEX.exec(rawText);
  if (!match) {
    return { reply: null, body: rawText };
  }
  const msgId = Number(match[1]);
  const author = match[2].trim();
  const snippet = match[3].trim();
  const body = match[4] || '';
  if (!author || !body.trim()) {
    return { reply: null, body: rawText };
  }
  return {
    reply: {
      msgId: Number.isSafeInteger(msgId) && msgId > 0 ? msgId : 0,
      author,
      snippet,
    },
    body,
  };
}

function toChannelDescriptor(channelArray, type) {
  if (!Array.isArray(channelArray)) return null;
  const [cid, name, lastTs, lastReadTs, muted, avatarId] = channelArray;
  return {
    cid: normalizeChannelId(cid),
    name: String(name || ''),
    lastTs: lastTs || 0,
    lastReadTs: lastReadTs || 0,
    muted: Boolean(muted),
    avatarId: avatarId || null,
    type,
    channelArray,
  };
}

/**
 * Partition and order chat channels for the top quick-switch bar and DM menu.
 * Top bar order (left to right):
 *   en -> int -> art -> language / other public channels -> faction channels.
 * DM and Group channels are returned separately for the right-side DM box.
 */
export function orderTopBarChannels(channels) {
  const map = channels && typeof channels === 'object' ? channels : {};
  const rawPublic = Array.isArray(map[CHANNEL_TYPE_PUBLIC])
    ? map[CHANNEL_TYPE_PUBLIC]
    : [];
  const rawFaction = Array.isArray(map[CHANNEL_TYPE_FACTION])
    ? map[CHANNEL_TYPE_FACTION]
    : [];
  const rawDm = Array.isArray(map[CHANNEL_TYPE_DM])
    ? map[CHANNEL_TYPE_DM]
    : [];
  const rawGroup = Array.isArray(map[CHANNEL_TYPE_GROUP])
    ? map[CHANNEL_TYPE_GROUP]
    : [];

  const publicItems = rawPublic
    .map((arr) => toChannelDescriptor(arr, CHANNEL_TYPE_PUBLIC))
    .filter(Boolean);

  const priorityBins = PUBLIC_PRIORITY_ORDER.map(() => []);
  const languageItems = [];

  for (let i = 0; i < publicItems.length; i += 1) {
    const item = publicItems[i];
    const normalizedName = item.name.trim().toLowerCase();
    const prioIdx = PUBLIC_PRIORITY_ORDER.indexOf(normalizedName);
    if (prioIdx !== -1) {
      priorityBins[prioIdx].push(item);
    } else {
      languageItems.push(item);
    }
  }

  const factionItems = rawFaction
    .map((arr) => toChannelDescriptor(arr, CHANNEL_TYPE_FACTION))
    .filter(Boolean);

  const dmChannels = rawDm
    .map((arr) => toChannelDescriptor(arr, CHANNEL_TYPE_DM))
    .filter(Boolean)
    .sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));

  const groupChannels = rawGroup
    .map((arr) => toChannelDescriptor(arr, CHANNEL_TYPE_GROUP))
    .filter(Boolean)
    .sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));

  const barChannels = [
    ...priorityBins[0],
    ...priorityBins[1],
    ...priorityBins[2],
    ...languageItems,
    ...factionItems,
  ];

  return {
    barChannels,
    dmChannels,
    groupChannels,
  };
}


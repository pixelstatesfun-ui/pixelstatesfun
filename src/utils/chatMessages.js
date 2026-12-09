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

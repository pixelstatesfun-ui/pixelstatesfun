/*
 * Buffer for chatMessages for the server
 * it just buffers the most recent 200 messages for each channel
 *
 */
import {
  storeMessage,
  getMessagesForChannel,
  deletePublicUserMessages,
} from '../data/sql/Message.js';
import pool from '../data/sql/mariadb.js';
import { getUserRanks } from '../data/redis/ranks.js';
import { getPixelRank } from './pixelRanks.js';
import { getFactionChatStyleForUser } from '../data/sql/User.js';
import {
  mergeChannelHistory,
  appendChannelMessage,
} from '../utils/chatMessages.js';
import { pruneExpiringMap } from '../utils/memoryBudget.js';
import { createSingleFlight } from '../utils/pixelDrawReliability.js';

const MAX_BUFFER_TIME = 600000;
const MAX_RANK_CACHE = 5_000;
const MAX_BUFFERED_CHANNELS = 100;
const FACTION_BANNER_CACHE_TTL_MS = 30_000;
const registrationRankCache = new Map();
const pixelRankCache = new Map();
const factionBannerCache = new Map();
const bannerFlight = createSingleFlight();
const registrationRankFlight = createSingleFlight();
const pixelRankFlight = createSingleFlight();

function setBoundedStaticCache(map, key, value, maxSize) {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

async function getFactionBannerUrl(uid) {
  const userId = Number(uid);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  const now = Date.now();
  const cached = factionBannerCache.get(userId);
  if (cached && cached.expiresAt > now) return cached.bannerUrl;
  return bannerFlight.run(userId, async () => {
    const freshNow = Date.now();
    const rechecked = factionBannerCache.get(userId);
    if (rechecked && rechecked.expiresAt > freshNow) return rechecked.bannerUrl;
    const factionStyle = await getFactionChatStyleForUser(userId);
    const bannerUrl = factionStyle?.bannerUrl || null;
    factionBannerCache.set(userId, {
      bannerUrl,
      expiresAt: freshNow + FACTION_BANNER_CACHE_TTL_MS,
    });
    if (factionBannerCache.size > MAX_RANK_CACHE) {
      pruneExpiringMap(factionBannerCache, freshNow, MAX_RANK_CACHE);
    }
    return bannerUrl;
  });
}

async function attachFactionBanners(messages) {
  const missingUids = new Set();
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i][15] === undefined) {
      missingUids.add(messages[i][3]);
    }
  }
  if (!missingUids.size) return messages;
  const uidList = Array.from(missingUids);
  const bannerResults = await Promise.all(uidList.map((uid) => getFactionBannerUrl(uid)));
  const bannerByUid = new Map();
  for (let i = 0; i < uidList.length; i += 1) {
    bannerByUid.set(uidList[i], bannerResults[i]);
  }
  return messages.map((message) => (
    message[15] !== undefined
      ? message
      : [...message, bannerByUid.get(message[3]) ?? null]
  ));
}

async function getRegistrationRank(uid) {
  const userId = Number(uid);
  if (!Number.isSafeInteger(userId) || userId <= 0) return 0;
  if (registrationRankCache.has(userId)) return registrationRankCache.get(userId);
  return registrationRankFlight.run(userId, async () => {
    if (registrationRankCache.has(userId)) return registrationRankCache.get(userId);
    try {
      const rows = await pool.query(
        'SELECT COUNT(*) AS rank FROM Users WHERE id <= ?',
        [userId],
      );
      const rank = Number(rows[0]?.rank || 0);
      if (rank > 0) {
        setBoundedStaticCache(registrationRankCache, userId, rank, MAX_RANK_CACHE);
      }
      return rank;
    } catch {
      return 0;
    }
  });
}

async function attachRegistrationRanks(messages) {
  const missingUids = new Set();
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i][9] === undefined) {
      missingUids.add(messages[i][3]);
    }
  }
  if (!missingUids.size) return messages;
  const uidList = Array.from(missingUids);
  const ranks = await Promise.all(uidList.map((uid) => getRegistrationRank(uid)));
  const rankByUid = new Map();
  for (let i = 0; i < uidList.length; i += 1) {
    rankByUid.set(uidList[i], ranks[i]);
  }
  return messages.map((message) => (
    message[9] !== undefined
      ? message
      : [...message, rankByUid.get(message[3]) ?? 0]
  ));
}

async function getUserPixelRank(uid) {
  const userId = Number(uid);
  if (!Number.isSafeInteger(userId) || userId <= 0) return 0;
  const now = Date.now();
  const cached = pixelRankCache.get(userId);
  if (cached && cached.expiresAt > now) return cached.rankId;
  return pixelRankFlight.run(userId, async () => {
    const freshNow = Date.now();
    const rechecked = pixelRankCache.get(userId);
    if (rechecked && rechecked.expiresAt > freshNow) return rechecked.rankId;
    const [totalPixels] = await getUserRanks(userId);
    const rankId = getPixelRank(totalPixels).id;
    pixelRankCache.set(userId, { rankId, expiresAt: freshNow + 60_000 });
    if (pixelRankCache.size > MAX_RANK_CACHE) {
      pruneExpiringMap(pixelRankCache, freshNow, MAX_RANK_CACHE);
    }
    return rankId;
  });
}

async function attachPixelRanks(messages) {
  const missingUids = new Set();
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i][14] === undefined) {
      missingUids.add(messages[i][3]);
    }
  }
  if (!missingUids.size) return messages;
  const uidList = Array.from(missingUids);
  const pixelRanks = await Promise.all(uidList.map((uid) => getUserPixelRank(uid)));
  const pixelRankByUid = new Map();
  for (let i = 0; i < uidList.length; i += 1) {
    pixelRankByUid.set(uidList[i], pixelRanks[i]);
  }
  return messages.map((message) => (
    message[14] !== undefined
      ? message
      : [...message, pixelRankByUid.get(message[3]) ?? 0]
  ));
}

class ChatMessageBuffer {
  constructor(socketEvents) {
    this.buffer = new Map();
    this.timestamps = new Map();

    this.cleanBuffer = this.cleanBuffer.bind(this);
    this.cleanLoop = setInterval(this.cleanBuffer, 3 * 60 * 1000);
    if (typeof this.cleanLoop.unref === 'function') {
      this.cleanLoop.unref();
    }
    this.addMessage = this.addMessage.bind(this);
    this.resetBuffers = this.resetBuffers.bind(this);
    this.socketEvents = socketEvents;
    socketEvents.on('chatMessage', this.addMessage);
    /*
     * reset buffers when public messages got deleted, since we do not know
     * which channels exactly got affected
     */
    socketEvents.on('deletePublicUserMessages', this.resetBuffers);
    /*
     * if messages from a channel got deleted, just reset this channel
     */
    socketEvents.on('deleteMessages', (cid) => this.buffer.delete(cid));
    socketEvents.on(
      'deleteUserChannelMessages', (uid, cid) => this.buffer.delete(cid),
    );
  }

  async getMessages(cid, limit = 30) {
    if (limit > 200) {
      let messages = await getMessagesForChannel(cid, limit);
      messages = await attachRegistrationRanks(messages);
      return attachFactionBanners(await attachPixelRanks(messages));
    }

    let messages = this.buffer.get(cid);
    if (!messages) {
      messages = await getMessagesForChannel(cid, limit);
      messages = await attachRegistrationRanks(messages);
      messages = await attachFactionBanners(await attachPixelRanks(messages));
      const concurrent = this.buffer.get(cid);
      messages = concurrent
        ? mergeChannelHistory(concurrent, messages, 200)
        : messages;
      this.buffer.set(cid, messages);
      while (this.buffer.size > MAX_BUFFERED_CHANNELS) {
        const oldestCid = this.buffer.keys().next().value;
        if (oldestCid === undefined || oldestCid === cid) break;
        this.buffer.delete(oldestCid);
        this.timestamps.delete(oldestCid);
      }
    }
    this.timestamps.set(cid, Date.now());
    return messages.slice(-limit);
  }

  cleanBuffer() {
    const curTime = Date.now();
    const toDelete = [];
    this.timestamps.forEach((timestamp, cid) => {
      if (curTime > timestamp + MAX_BUFFER_TIME) {
        toDelete.push(cid);
      }
    });
    toDelete.forEach((cid) => {
      this.timestamps.delete(cid);
      this.buffer.delete(cid);
    });
    pruneExpiringMap(factionBannerCache, curTime, MAX_RANK_CACHE);
    pruneExpiringMap(pixelRankCache, curTime, MAX_RANK_CACHE);
  }

  resetBuffers() {
    this.buffer.clear();
    this.timestamps.clear();
  }

  async broadcastChatMessage(
    name,
    message,
    cid,
    uid,
    flag = 'xx',
    flagLegit = false,
    avatarId = null,
    sendapi = true,
    isPremium = false,
    nicknameColor = null,
    nicknameGradient = null,
    avatarGlow = null,
    factionBannerUrl = null,
  ) {
    const ts = Math.floor(Date.now() / 1000);
    // this may throw!
    const [msgId, attachments] = await storeMessage(message, cid, uid);
    const registrationRank = await getRegistrationRank(uid);
    const pixelRankId = await getUserPixelRank(uid);

    /*
     * goes through socket events and then comes
     * back at addMessage
     */
    this.socketEvents.broadcastChatMessage(
      name,
      message,
      cid,
      uid,
      flag,
      ts,
      msgId,
      flagLegit,
      avatarId,
      attachments,
      registrationRank,
      isPremium,
      sendapi,
      nicknameColor,
      nicknameGradient,
      avatarGlow,
      pixelRankId,
      factionBannerUrl,
    );
    return [ts, msgId, attachments];
  }

  async addMessage(
    name,
    message,
    cid,
    uid,
    flag,
    ts,
    msgId,
    flagLegit,
    avatarId,
    attachments,
    registrationRank = 0,
    isPremium = false,
    _sendapi = true,
    nicknameColor = null,
    nicknameGradient = null,
    avatarGlow = null,
    pixelRankId = 0,
    factionBannerUrl = null,
  ) {
    void _sendapi;
    const messages = this.buffer.get(cid);
    if (messages) {
      this.buffer.set(
        cid,
        appendChannelMessage(
          messages,
          [
            name,
            message,
            flag,
            uid,
            ts,
            msgId,
            flagLegit,
            avatarId,
            attachments,
            registrationRank,
            isPremium,
            nicknameColor,
            nicknameGradient,
            avatarGlow,
            pixelRankId,
            factionBannerUrl,
          ],
          200,
        ),
      );
    }
  }

  /*
   * delete all messages of a user from public channels
   */
  async broadcastUserPublicChatMessageDeletion(uid, sendapi = true) {
    deletePublicUserMessages(uid);
    /*
     * goes through socket events and then comes
     * back to resetBuffers
     */
    this.socketEvents.broadcastUserPublicChatMessageDeletion(uid, sendapi);
  }
}

export default ChatMessageBuffer;

import { patchState } from '../index.js';
import { MAX_CHAT_MESSAGES, CHANNEL_TYPES } from '../../core/constants.js';
import {
  normalizeChannelId,
  hasChannelView,
  appendChannelMessage,
  mergeChannelHistory,
} from '../../utils/chatMessages.js';

function getChannelIndexAndType(state, cid) {
  const targetCid = normalizeChannelId(cid);
  const types = Object.keys(state.channels);
  for (let i = 0; i < types.length; i += 1) {
    const type = Number(types[i]);
    const typeChannels = state.channels[type];
    if (!Array.isArray(typeChannels)) continue;
    for (let u = 0; u < typeChannels.length; u += 1) {
      if (normalizeChannelId(typeChannels[u][0]) === targetCid) {
        return [type, u];
      }
    }
  }
  return [null, -1];
}

const initialState = {
  /*
   * { [CHANNEL_TYPES.PUBLIC]: [[
   *   cid, name, lastTs, lastReadTs, muted, avatarId
   * ], ...], ... }
   */
  channels: {},
  // [[uId, userName], [userId2, userName2],...]
  blocked: [],
  /*
   * flag can be two letter country code or mediaId
   *
   * { cid: [[
   *   name, text, flag, userId, ts, msgId, flagLegit, avatarId, attachments,
   *   registrationRank, vipTier, nicknameColor, nicknameGradient, avatarGlow
   * ],...], ... }
   *
   * with attachments:
   * [[mediaId, type, size, width, height, avgColor], ...]
   */
  messages: {},
  /*
   * channels whose initial chat history has been fetched
   * { cid: true }
   */
  historyLoaded: {},
  /*
   * channels we are currently viewing at
   * { cid: refCounter }
   */
  channelViews: {},
};

export default function chat(
  state = initialState,
  action,
) {
  switch (action.type) {
    case 's/REC_ME':
    case 's/LOGIN': {
      return {
        ...state,
        channels: action.channels,
        blocked: action.blocked,
      };
    }

    case 's/PATCH_STATE': {
      if (action.state === 'chat') {
        return patchState(state, action.patch)[0];
      }
      return state;
    }

    case 's/LOGOUT': {
      const messages = { ...state.messages };
      const historyLoaded = { ...(state.historyLoaded || {}) };
      const publicChannels = state.channels[CHANNEL_TYPES.PUBLIC];
      const keys = Object.keys(messages);
      for (let i = 0; i < keys.length; i += 1) {
        const cid = keys[i];
        const normalizedCid = normalizeChannelId(cid);
        if (!publicChannels?.some(([c]) => normalizeChannelId(c) === normalizedCid)) {
          delete messages[cid];
          delete historyLoaded[cid];
          delete historyLoaded[normalizedCid];
        }
      }
      return {
        ...state,
        channels: {
          [CHANNEL_TYPES.PUBLIC]: publicChannels,
        },
        blocked: [],
        messages,
        historyLoaded,
      };
    }

    case 's/REF_CHAT_CHAN': {
      const { cidAdditions } = action;
      let { messages } = state;
      let historyLoaded = state.historyLoaded || {};
      let isMessagesRecreated = false;
      let isHistoryLoadedRecreated = false;
      const channelViews = { ...state.channelViews };

      const cids = Object.keys(cidAdditions);
      for (let i = 0; i < cids.length; i += 1) {
        const cid = normalizeChannelId(cids[i]);
        let refCount = channelViews[cid] || 0;
        refCount += cidAdditions[cids[i]];
        if (refCount > 0) {
          channelViews[cid] = refCount;
        } else {
          delete channelViews[cid];
          delete channelViews[cids[i]];
          if (!isMessagesRecreated) {
            isMessagesRecreated = true;
            messages = { ...messages };
          }
          delete messages[cid];
          delete messages[cids[i]];
          if (!isHistoryLoadedRecreated) {
            isHistoryLoadedRecreated = true;
            historyLoaded = { ...historyLoaded };
          }
          delete historyLoaded[cid];
          delete historyLoaded[cids[i]];
        }
      }

      return {
        ...state,
        channelViews,
        messages,
        historyLoaded,
      };
    }

    case 's/BLOCK_USER': {
      return {
        ...state,
        blocked: [
          ...state.blocked,
          [action.userId, action.userName],
        ],
      };
    }

    case 's/UNBLOCK_USER': {
      const { userId } = action;
      const blocked = state.blocked.filter((bl) => (bl[0] !== userId));
      return {
        ...state,
        blocked,
      };
    }

    case 's/MARK_CHANNEL_AS_READ': {
      const cid = normalizeChannelId(action.cid);

      const [type, channelIndex] = getChannelIndexAndType(state, cid);
      if (!type) {
        /* included PUBLIC */
        return state;
      }

      const typeChannels = [...state.channels[type]];
      typeChannels[channelIndex] = [...typeChannels[channelIndex]];
      typeChannels[channelIndex][3] = Math.ceil(Date.now() / 1000);

      return {
        ...state,
        channels: {
          ...state.channels,
          [type]: typeChannels,
        },
      };
    }

    case 's/ADD_CHAT_CHANNEL': {
      const { channelType, channel } = action;
      const cid = normalizeChannelId(channel[0]);
      if (state.channels[channelType]?.some(([i]) => normalizeChannelId(i) === cid)) {
        return state;
      }
      return {
        ...state,
        channels: {
          ...state.channels,
          [channelType]: [
            ...(state.channels[channelType] || []),
            channel,
          ],
        },
      };
    }

    case 's/REMOVE_CHAT_CHANNEL': {
      const cid = normalizeChannelId(action.cid);

      const [type, channelIndex] = getChannelIndexAndType(state, cid);
      if (type === null) {
        return state;
      }

      const messages = { ...state.messages };
      const historyLoaded = { ...(state.historyLoaded || {}) };
      delete messages[cid];
      delete historyLoaded[cid];
      const typeChannels = state.channels[type];

      return {
        ...state,
        channels: {
          ...state.channels,
          [type]: [
            ...typeChannels.slice(0, channelIndex),
            ...typeChannels.slice(channelIndex + 1),
          ],
        },
        messages,
        historyLoaded,
      };
    }

    case 's/REC_CHAT_MESSAGE': {
      const { messageArray, notify } = action;
      const cid = normalizeChannelId(action.cid);

      const [type, channelIndex] = getChannelIndexAndType(state, cid);
      if (type === null) {
        return state;
      }

      let typeChannels = state.channels[type];
      if (type !== CHANNEL_TYPES.PUBLIC) {
        typeChannels = [...typeChannels];
        typeChannels[channelIndex] = [...typeChannels[channelIndex]];
        const ts = Math.ceil(Date.now() / 1000);
        typeChannels[channelIndex][2] = ts;
        if (!notify) {
          typeChannels[channelIndex][3] = ts;
        }
      }

      let { messages } = state;
      if (messages[cid] || hasChannelView(state.channelViews, cid)) {
        messages = {
          ...messages,
          [cid]: appendChannelMessage(
            messages[cid],
            messageArray,
            MAX_CHAT_MESSAGES,
          ),
        };
      }

      return {
        ...state,
        channels: {
          ...state.channels,
          [type]: typeChannels,
        },
        messages,
      };
    }

    case 's/DELETE_PUB_USR_MSG': {
      const { user } = action;

      const messages = {
        ...state.messages,
      };

      const publicChannels = state.channels[CHANNEL_TYPES.PUBLIC];
      for (let i = 0; i < publicChannels.length; i += 1) {
        const [cid] = publicChannels[i];
        messages[cid] = messages[cid]?.filter((m) => m[3] !== user);
      }

      return {
        ...state,
        messages,
      };
    }

    case 's/DELETE_USR_CHN_MSGS': {
      const { user } = action;
      const cid = normalizeChannelId(action.cid);

      const channelMessages = state.messages[cid];
      if (!channelMessages) {
        return state;
      }

      return {
        ...state,
        messages: {
          ...state.messages,
          [cid]: channelMessages.filter((m) => m[3] !== user),
        },
      };
    }

    case 's/DELETE_CHAT_MSGS': {
      const { msgIds } = action;
      const cid = normalizeChannelId(action.cid);

      const channelMessages = state.messages[cid];
      if (!channelMessages) {
        return state;
      }

      return {
        ...state,
        messages: {
          ...state.messages,
          [cid]: channelMessages.filter(
            ([,,,,, msgId]) => !msgIds.includes(msgId),
          ),
        },
      };
    }

    case 's/DELETE_CHAT_CHANNEL': {
      const cid = normalizeChannelId(action.cid);
      return {
        ...state,
        messages: {
          ...state.messages,
          [cid]: [],
        },
      };
    }

    case 's/REC_CHAT_HISTORY': {
      const { history } = action;
      const cid = normalizeChannelId(action.cid);
      if (!hasChannelView(state.channelViews, cid)) {
        return state;
      }
      return {
        ...state,
        messages: {
          ...state.messages,
          [cid]: mergeChannelHistory(
            state.messages[cid],
            history,
            MAX_CHAT_MESSAGES,
          ),
        },
        historyLoaded: {
          ...(state.historyLoaded || {}),
          [cid]: true,
        },
      };
    }

    default:
      return state;
  }
}

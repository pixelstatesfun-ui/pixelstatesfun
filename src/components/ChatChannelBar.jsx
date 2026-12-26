/*
 * Fast top channel bar directly under the Chat title bar:
 * en -> int -> art -> language channels -> faction channels -> [⚙] [DM ▾]
 */

import {
  useRef, useState, useCallback, useMemo, useEffect,
} from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';
import { useSelector } from '../store/react-redux/index.js';
import PiAxeFill from '../icons/PiAxeFill.svg';

import { useConditionalClickOutside } from './hooks/clickOutside.js';
import { CHANNEL_TYPES } from '../core/constants.js';
import { selectIsDarkMode } from '../store/selectors/gui.js';
import { isChannelUnread } from '../store/selectors/chat.js';
import { orderTopBarChannels } from '../utils/chatMessages.js';
import { getColorFromId } from '../core/utils.js';
import { getUrlsFromMediaIdAndName } from '../utils/media/utils.js';
import { cdn } from '../utils/utag.js';

const DmChannelAvatar = ({
  cid, isDarkMode, avatarId, type,
}) => {
  const avatarStyle = {
    backgroundColor: getColorFromId(cid, isDarkMode),
    color: isDarkMode ? '#d1d5db' : '#4b5563',
  };
  const [, thumb] = getUrlsFromMediaIdAndName(avatarId, 'avatar');
  if (thumb) {
    avatarStyle.backgroundImage = `url(${cdn`${thumb}`})`;
  }
  const fallback = type === CHANNEL_TYPES.DM ? '@' : '#';
  return (
    <span className="chat-dm-avatar" style={avatarStyle} aria-hidden="true">
      {!avatarId && fallback}
    </span>
  );
};

const ChatChannelBar = ({
  setChatChannel,
  chatChannel,
  channelType,
  channelName,
  onOpenSettings,
}) => {
  const [dmOpen, setDmOpen] = useState(false);
  const wrapperRef = useRef(null);

  const isDarkMode = useSelector(selectIsDarkMode);
  const channels = useSelector((state) => state.chat.channels);

  const closeDmBox = useCallback(() => setDmOpen(false), []);

  useConditionalClickOutside([wrapperRef], dmOpen, closeDmBox);

  useEffect(() => {
    if (!dmOpen) return undefined;
    const onKeyDown = (evt) => {
      if (evt.key === 'Escape') {
        setDmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dmOpen]);

  const { barChannels, dmChannels, groupChannels } = useMemo(
    () => orderTopBarChannels(channels),
    [channels],
  );

  const unreadDmCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < dmChannels.length; i += 1) {
      if (isChannelUnread(dmChannels[i].channelArray)) count += 1;
    }
    for (let i = 0; i < groupChannels.length; i += 1) {
      if (isChannelUnread(groupChannels[i].channelArray)) count += 1;
    }
    return count;
  }, [dmChannels, groupChannels]);

  const isDmOrGroupActive = channelType === CHANNEL_TYPES.DM
    || channelType === CHANNEL_TYPES.GROUP;

  const dmButtonLabel = isDmOrGroupActive && channelName
    ? channelName
    : t`DM`;

  const handleSelectChannel = useCallback((cid) => {
    setDmOpen(false);
    setChatChannel(cid);
  }, [setChatChannel]);

  return (
    <div className="chat-channelbar" ref={wrapperRef}>
      <div
        className="chat-channelbar-tabs"
        role="tablist"
        aria-label={t`Chat channels`}
      >
        {barChannels.map((item) => {
          const isActive = item.cid === chatChannel;
          const isUnread = !isActive && isChannelUnread(item.channelArray);
          const isFaction = item.type === CHANNEL_TYPES.FACTION;
          let tabClass = 'chat-channel-tab';
          if (isActive) tabClass += ' active';
          if (isFaction) tabClass += ' faction';
          if (isUnread) tabClass += ' unread';

          return (
            <button
              key={item.cid}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={tabClass}
              title={isFaction ? `${t`Faction`}: ${item.name}` : item.name}
              onClick={() => handleSelectChannel(item.cid)}
            >
              {isFaction && (
                <span className="chat-channel-faction-icon" aria-hidden="true">
                  <PiAxeFill />
                </span>
              )}
              <span className="chat-channel-label">{item.name}</span>
              {isUnread && (
                <span className="chat-channel-unread-dot" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div className="chat-channelbar-right">
        {typeof onOpenSettings === 'function' && (
          <button
            type="button"
            className="chat-settings-btn"
            title={t`Channel settings`}
            aria-label={t`Channel settings`}
            onClick={onOpenSettings}
          >
            ⚙
          </button>
        )}
        <button
          type="button"
          className={`chat-dm-toggle${dmOpen ? ' open' : ''}${
            isDmOrGroupActive ? ' active' : ''
          }${unreadDmCount > 0 ? ' unread' : ''}`}
          aria-expanded={dmOpen}
          aria-haspopup="listbox"
          title={t`Direct Messages`}
          onClick={() => setDmOpen((prev) => !prev)}
        >
          <span className="chat-dm-toggle-label">{dmButtonLabel}</span>
          {unreadDmCount > 0 && (
            <span className="chat-dm-unread-badge">
              {unreadDmCount > 9 ? '9+' : unreadDmCount}
            </span>
          )}
          <span className="chat-dm-caret" aria-hidden="true">▾</span>
        </button>
      </div>

      <div
        className={`chat-dm-dropdown${dmOpen ? ' open' : ''}`}
        role="listbox"
        aria-label={t`Direct Messages`}
        aria-hidden={!dmOpen}
      >
        <div className="chat-dm-dropdown-inner">
          <div className="chat-dm-section-title">{t`Direct Messages`}</div>
          {dmChannels.length === 0 ? (
            <div className="chat-dm-empty">{t`No direct messages yet`}</div>
          ) : (
            dmChannels.map((item) => {
              const isActive = item.cid === chatChannel;
              const isUnread = !isActive && isChannelUnread(item.channelArray);
              return (
                <button
                  key={item.cid}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  tabIndex={dmOpen ? 0 : -1}
                  className={`chat-dm-item${isActive ? ' active' : ''}${
                    isUnread ? ' unread' : ''
                  }`}
                  onClick={() => handleSelectChannel(item.cid)}
                >
                  <DmChannelAvatar
                    cid={item.cid}
                    isDarkMode={isDarkMode}
                    avatarId={item.avatarId}
                    type={item.type}
                  />
                  <span className="chat-dm-item-name">{item.name}</span>
                  {isUnread && (
                    <span
                      className="chat-channel-unread-dot"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
          {groupChannels.length > 0 && (
            <>
              <div className="chat-dm-section-title">{t`Groups`}</div>
              {groupChannels.map((item) => {
                const isActive = item.cid === chatChannel;
                const isUnread = !isActive
                  && isChannelUnread(item.channelArray);
                return (
                  <button
                    key={item.cid}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    tabIndex={dmOpen ? 0 : -1}
                    className={`chat-dm-item${isActive ? ' active' : ''}${
                      isUnread ? ' unread' : ''
                    }`}
                    onClick={() => handleSelectChannel(item.cid)}
                  >
                    <DmChannelAvatar
                      cid={item.cid}
                      isDarkMode={isDarkMode}
                      avatarId={item.avatarId}
                      type={item.type}
                    />
                    <span className="chat-dm-item-name">{item.name}</span>
                    {isUnread && (
                      <span
                        className="chat-channel-unread-dot"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(ChatChannelBar);

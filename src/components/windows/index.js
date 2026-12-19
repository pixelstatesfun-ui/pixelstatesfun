import { lazy as preactLazy } from 'preact/compat';
import { c, t } from 'ttag';

import RefreshPrompt from '../RefreshPrompt.jsx';
import Help from './Help.jsx';
import Settings from './Settings.jsx';
import UserArea from './UserArea.jsx';
import CanvasSelect from './CanvasSelect.jsx';
import Archive from './Archive.jsx';
import Chat from './Chat.jsx';
import Player from './Player.jsx';
import BadgeDisplay from './BadgeDisplay.jsx';
import Templates from './Templates.jsx';
import MyFactions from './MyFactions.jsx';
import Diplomacy from './Diplomacy.jsx';
import Faction from './Faction.jsx';
import User from './User.jsx';
import Search from './Search.jsx';
import PixelRanks from './PixelRanks.jsx';
import Fire from './Fire.jsx';
import InventoryMarket from './InventoryMarket.jsx';
import Blackjack from './Blackjack.jsx';
import Roulette from './Roulette.jsx';
import Announcements from './Announcements.jsx';

const reloadOnCatch = () => Promise.resolve({ default: RefreshPrompt });

/* eslint-disable max-len */
const Modtools = preactLazy(() => import(/* webpackChunkName: "modtools" */ './Modtools.jsx').catch(reloadOnCatch));
const Statistics = preactLazy(() => import(/* webpackChunkName: "stats" */ './Statistics.jsx').catch(reloadOnCatch));
const Modlog = preactLazy(() => import(/* webpackChunkName: "stats" */ './Modlog.jsx').catch(reloadOnCatch));
const Converter = preactLazy(() => import(/* webpackChunkName: "converter" */ './Converter.jsx').catch(reloadOnCatch));
const Invite = preactLazy(() => import(/* webpackChunkName: "invite" */ './Invite.jsx').catch(reloadOnCatch));
const OIDCConsent = preactLazy(() => import(/* webpackChunkName: "oidc" */ './OIDCConsent.jsx').catch(reloadOnCatch));
/* eslint-enable max-len */

export default {
  /*
   * third argument is whether or not the window should be minimized content,
   * like a modal within the browser window
   */
  HELP: [Help, t`Help`, true],
  ANNOUNCEMENTS: [Announcements, t`Announcements`, true],
  SETTINGS: [Settings, t`Settings`, true],
  USERAREA: [UserArea, t`User Area`, false],
  CONVERTER: [Converter, t`Converter`, false],
  CHAT: [Chat, t`Chat`, false],
  CANVAS_SELECTION: [CanvasSelect, t`Canvas Selection`, true],
  ARCHIVE: [Archive, t`Canvas Archive`, true],
  PLAYER: [Player, c('media-player').t`Player`, false],
  BADGE_DISPLAY: [BadgeDisplay, t`Badge Display`, true],
  TEMPLATES: [Templates, t`Templates`, false],
  INVENTORY_MARKET: [InventoryMarket, t`Inventory & Market`, false],
  BLACKJACK: [Blackjack, 'Blackjack', false],
  ROULETTE: [Roulette, t`Roulette`, false],
  FIRE: [Fire, 'Fire', false],
  /* t: This if for moderation tools, it's not important to translate this */
  MODTOOLS: [Modtools, t`ModTools`, false],
  STATISTICS: [Statistics, t`Statistics`, false],
  MYFACTIONS: [MyFactions, t`Factions`, false],
  DIPLOMACY: [Diplomacy, t`Diplomacy`, false],
  FACTION: [Faction, t`Faction`, true],
  USER: [User, t`User`, true],
  SEARCH: [Search, t`Search`, true],
  PIXEL_RANKS: [PixelRanks, t`Ranks`, true],
  MODLOG: [Modlog, t`Moderation Log`, false],
  I: [Invite, t`Invite`, true],
  /*
   * OIDC Consent is a very special case, because it is only available as
   * seperate popup, hoever, this is a single-page-applications, so we include
   * it everywhere.
   * OIDC requests should not be slow, so it would be great to include its chunk
   * at the html already.
   * It's also not in AVAILABLE_POPUPS, but rather gets served sepeartely by
   * the /oidc route and it can not work without window.ssv.params.
   *
   * Maybe every single window should be lazy loaded and we additional set the
   * current script in popupHtml?
   */
  OIDC: [OIDCConsent, t`OIDC LogIn`, true],
  /* other windows */
};

/*
 * NOTE:
 * set windows that should be accessible via popup / url
 * also in ../../core/constants.js
 */

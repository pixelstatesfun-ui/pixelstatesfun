/*
 * user faction overview
 */
import {
  useMemo, useState, useCallback, useRef, useEffect, useContext,
} from 'preact/hooks';
import { createPortal } from 'preact/compat';
import {
  useDispatch, useSelector, useStore, shallowEqual,
} from '../../store/react-redux/index.js';
import { t } from 'ttag';
import { USERLVL } from '../../core/constants.js';
import WindowContext from '../context/window.js';

import {
  validateFactionName, validateFactionTag, validateFactionTitle, validateDescription,
} from '../../utils/validation.js';
import {
  DEFAULT_FACTION_TAX_PERCENT,
  DEFAULT_FACTION_WEALTH_TAX_PERCENT,
  FACTION_LEADER_DAILY_SEIZE_PERCENT,
  MAX_FACTION_WEALTH_TAX_PERCENT,
  getMaxFactionTaxRateForRank,
  resolveEffectiveFactionTaxRate,
  resolveEffectiveFactionWealthTaxRate,
} from '../../utils/economyRules.js';
import { api, cdn } from '../../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../../utils/media/utils.js';
import {
  changeProfile, fetchStats,
} from '../../store/actions/thunks.js';
import {
  requestCreateFaction, requestLeaveFaction,
} from '../../store/actions/fetch.js';
import {
  applyPatches,
  selectCanvas,
  setViewCoordinates,
} from '../../store/actions/index.js';
import FileUpload from '../FileUpload.jsx';
import useProfile from '../hooks/useProfile.js';
import useLink from '../hooks/link.js';
import FactionStatisticsView from './FactionStatisticsView.jsx';
import FactionBrowser from './FactionBrowser.jsx';
import FactionSystemTab from './FactionSystemTab.jsx';
import DiplomaticNews from './DiplomaticNews.jsx';
import TreatyTermsBuilder, { formatTreatyTermSummary } from './TreatyTermsBuilder.jsx';
import TerritorySelector from './TerritorySelector.jsx';
import NapDetailsModal from './NapDetailsModal.jsx';
import MusicBroadcastPanel from '../MusicBroadcastPanel.jsx';
import ErrorBoundary from '../ErrorBoundary.jsx';
import templateLoader from '../../ui/templateLoader.js';
import { startTemplatePlacement } from '../../ui/TemplatePlacementOverlay.js';
import { toggleOVEnabled } from '../../store/actions/templates.js';
import {
  MENU_MODES,
  getMenuConfig,
  resolveMenuPage,
  getEffectiveDiplomacyTab,
  isDiplomacySubtabPublic,
  shouldRenderDiplomacyHub,
  getMenuHeaderKey,
} from '../../utils/diplomacyMenu.js';
import { evaluateFactionKick } from '../../utils/factionKickRules.js';
import {
  resolveFactionManagementAccess,
  resolveEffectiveFactionSubTab,
} from '../../utils/factionConfigAccess.js';
import {
  MAX_FACTION_IDEOLOGY_CHANGES,
  canTransferFactionLeadership,
  getCultureById,
  getCultureThemeStyle,
  getEffectiveFactionMaxTaxRate,
  getEffectiveFactionMaxWealthTaxRate,
  getGovernmentById,
  getIdeologyById,
  getLocalizedFactionRankTitle,
  getLocalizedFactionRoleTitle,
  getSubIdeologyById,
} from '../../utils/factionGovernance.js';
import FactionGovernanceEmblem from '../FactionGovernanceEmblem.jsx';
import FactionCreationWizard from './FactionCreationWizard.jsx';
import FactionIdeologyReformModal from './FactionIdeologyReformModal.jsx';

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

function renderModalPortal(node) {
  if (typeof document !== 'undefined' && document.body) {
    return createPortal(node, document.body);
  }
  return node;
}

function formatPixels(num) {
  if (!num || Number.isNaN(Number(num))) return '0';
  const n = Number(num);
  if (n >= 1000000) {
    const m = (n / 1000000).toFixed(2).replace(/\.?0+$/, '');
    return `${m}M`;
  }
  if (n >= 1000) {
    const k = (n / 1000).toFixed(n >= 10000 ? 0 : 2).replace(/\.?0+$/, '');
    return `${k}k`;
  }
  return String(n);
}

function formatFactionDate(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatDateOnly(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal).split('T')[0];
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function requestJson(route, options = {}) {
  const response = await fetch(api`${route}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const responseText = await response.text();
  let result;
  try {
    result = responseText ? JSON.parse(responseText) : {};
  } catch {
    const detail = response.ok
      ? t`The server returned a non-JSON response.`
      : t`The server returned a non-JSON response (HTTP ${response.status}).`;
    throw new Error(detail);
  }
  if (!response.ok) throw new Error(result.error || result.errors?.[0] || t`Request failed.`);
  return result;
}

function resolveAvatarUrl(avatarVal) {
  if (typeof avatarVal !== 'string' || !avatarVal) return null;
  if (avatarVal.startsWith('/') || avatarVal.startsWith('http')) return avatarVal;
  const [url] = getUrlsFromMediaIdAndName(avatarVal, 'avatar');
  return url ? cdn`${url}` : null;
}

const PERMISSION_CONFIG = [
  { key: 'manageFaction', label: t`Manage Faction Settings`, desc: t`Edit title, description, privacy, and open join` },
  { key: 'manageFactionAppearance', label: t`Manage Faction Appearance`, desc: t`Change the faction avatar and banner` },
  { key: 'manageApplications', label: t`Manage Applications`, desc: t`Review and accept/reject join applications` },
  { key: 'manageInvites', label: t`Manage Invitations`, desc: t`Invite players to the faction` },
  { key: 'manageMembers', label: t`Manage Members`, desc: t`Kick lower-ranked members` },
  { key: 'manageRanks', label: t`Manage Admin & Roles`, desc: t`Promote/demote and configure member permissions` },
  { key: 'manageTemplates', label: t`Manage Templates`, desc: t`Upload, set, and delete faction canvas templates` },
  { key: 'manageConfigs', label: t`Manage Configurations`, desc: t`Configure canvas coordination and settings` },
  { key: 'manageNaps', label: t`Manage NAPs`, desc: t`Propose and manage Non-Aggression Pacts` },
  { key: 'manageCoordination', label: t`Manage Coordination`, desc: t`Configure coordination IDs` },
  { key: 'drawCoordination', label: t`Canvas Planning Access`, desc: t`Use the faction drawing tool to add private plans and arrows that only faction members can see` },
];

const DEFAULT_ROLE_PERMS = {
  member: {},
  officer: { manageApplications: true },
  deputy: { manageApplications: true, manageInvites: true, manageMembers: true, manageTemplates: true },
  leader: {
    manageFaction: true, manageApplications: true, manageInvites: true, manageMembers: true,
    manageRanks: true, manageTemplates: true, manageConfigs: true, manageNaps: true, manageCoordination: true,
  },
};

const MyFactions = ({ mode = MENU_MODES.FACTIONS, embedded = false }) => {
  const menuConfig = getMenuConfig(mode);
  const isDiplomacyMode = menuConfig.mode === MENU_MODES.DIPLOMACY;
  const link = useLink();
  const store = useStore();
  const isMountedRef = useRef(true);
  const reqSeqRef = useRef({
    myFaction: 0,
    members: 0,
    naps: 0,
    template: 0,
    economy: 0,
  });
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const windowCtx = useContext(WindowContext);
  const requestedPage = windowCtx?.args?.page;
  const requestedSubTab = windowCtx?.args?.subTab;
  const requestedDiplomacyTab = windowCtx?.args?.diplomacyTab;
  const [page, setPage] = useState(() => {
    if (!requestedPage && requestedSubTab === 'diplomacy') {
      return resolveMenuPage(menuConfig.mode, 'diplomacy');
    }
    return resolveMenuPage(menuConfig.mode, requestedPage);
  });
  const [subTab, setSubTab] = useState(
    requestedSubTab && requestedSubTab !== 'diplomacy' ? requestedSubTab : 'home',
  );
  const [diplomacyTab, setDiplomacyTab] = useState(requestedDiplomacyTab || 'naps');
  const [allAlliances, setAllAlliances] = useState([]);
  const [napConditions, setNapConditions] = useState([]);
  const [advancedTerritory, setAdvancedTerritory] = useState(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (requestedPage) setPage(resolveMenuPage(menuConfig.mode, requestedPage));
  }, [menuConfig.mode, requestedPage]);

  useEffect(() => {
    if (!requestedSubTab) return;
    if (requestedSubTab === 'diplomacy') {
      setPage(resolveMenuPage(menuConfig.mode, 'diplomacy'));
    } else {
      setSubTab(requestedSubTab);
    }
  }, [menuConfig.mode, requestedSubTab]);

  useEffect(() => {
    if (requestedDiplomacyTab) setDiplomacyTab(requestedDiplomacyTab);
  }, [requestedDiplomacyTab]);
  const [copiedTag, setCopiedTag] = useState(false);
  const [myFactionDetails, setMyFactionDetails] = useState(null);
  const [myFactionsList, setMyFactionsList] = useState([]);
  const [selectedMyFactionId, setSelectedMyFactionId] = useState(null);
  const [maxFactions, setMaxFactions] = useState(1);
  const [membersList, setMembersList] = useState([]);
  const [memberStatsError, setMemberStatsError] = useState('');
  const [applicationsList, setApplicationsList] = useState([]);
  const [loadingApplications, setLoadingApplications] = useState(false);
  const [applicationActionId, setApplicationActionId] = useState(null);
  const [napsList, setNapsList] = useState([]);
  const [inspectingNap, setInspectingNap] = useState(null);
  const [napsEnabled, setNapsEnabled] = useState(false);
  const [showNapReview, setShowNapReview] = useState(false);
  const canReviewNaps = useSelector((state) => state.user.userlvl >= USERLVL.MOD);
  const [warsEnabled, setWarsEnabled] = useState(false);
  const [warsStatusLoaded, setWarsStatusLoaded] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState([]);

  const [showUploadTemplateModal, setShowUploadTemplateModal] = useState(false);
  const [showNewNapModal, setShowNewNapModal] = useState(false);
  const [showFullscreenTerritoryModal, setShowFullscreenTerritoryModal] = useState(false);
  const [showEditInfoModal, setShowEditInfoModal] = useState(false);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [memberRole, setMemberRole] = useState('member');
  const [memberPerms, setMemberPerms] = useState({});
  const [savingMemberPerms, setSavingMemberPerms] = useState(false);
  const [memberModalError, setMemberModalError] = useState('');
  const [confirmKickUserId, setConfirmKickUserId] = useState(null);

  const [showDisbandModal, setShowDisbandModal] = useState(false);
  const [disbandConfirmName, setDisbandConfirmName] = useState('');
  const [disbanding, setDisbanding] = useState(false);
  const [disbandError, setDisbandError] = useState('');

  const [showIdeologyReformModal, setShowIdeologyReformModal] = useState(false);
  const [reformingIdeology, setReformingIdeology] = useState(false);
  const [ideologyReformError, setIdeologyReformError] = useState('');
  const [ideologyReformNotice, setIdeologyReformNotice] = useState('');

  const [templateFile, setTemplateFile] = useState(null);
  const [templateCanvasId, setTemplateCanvasId] = useState(0);
  const [templateX, setTemplateX] = useState(0);
  const [templateY, setTemplateY] = useState(0);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);

  const [napTargetTag, setNapTargetTag] = useState('');
  const [napTargetQuery, setNapTargetQuery] = useState('');
  const [napTargetMatches, setNapTargetMatches] = useState([]);
  const [napTargetSearching, setNapTargetSearching] = useState(false);
  const [napTargetSearchError, setNapTargetSearchError] = useState('');
  const [napTargetFaction, setNapTargetFaction] = useState(null);
  const [targetTemplate, setTargetTemplate] = useState(null);
  const [loadingTargetTemplate, setLoadingTargetTemplate] = useState(false);
  const [targetTemplateError, setTargetTemplateError] = useState('');
  const [napStartDate, setNapStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [napEndDate, setNapEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [targetBBox, setTargetBBox] = useState(null);
  const [myBBox, setMyBBox] = useState(null);
  const [activeTerritoryTab, setActiveTerritoryTab] = useState('my');
  const editorTemplate = activeTerritoryTab === 'target'
    ? (targetTemplate || activeTemplate)
    : activeTemplate;
  const [selectionTool, setSelectionTool] = useState('rect');
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState([]);
  const [dragStartPoint, setDragStartPoint] = useState(null);
  const [currentDragRect, setCurrentDragRect] = useState(null);
  const [submittingNap, setSubmittingNap] = useState(false);
  const [napModalError, setNapModalError] = useState('');

  const openNewNapModal = () => {
    setNapModalError('');
    setNapTargetQuery('');
    setNapTargetMatches([]);
    setNapTargetSearching(false);
    setNapTargetSearchError('');
    setNapTargetFaction(null);
    setNapTargetTag('');
    setTargetTemplate(null);
    setTargetTemplateError('');
    setActiveTerritoryTab('my');
    setTargetBBox(null);
    setMyBBox(null);
    setNapConditions([]);
    setAdvancedTerritory(null);
    requestJson('/api/factions/alliances')
      .then((res) => setAllAlliances(res.alliances || []))
      .catch(() => {});
    setShowNewNapModal(true);
  };

  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  const lassoCanvasRef = useRef(null);
  const templateImgRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, naturalWidth: 800 });
  const uploadRef = useRef();
  const bannerUploadRef = useRef();
  const factionAvatarEditRef = useRef();
  const factionBannerEditRef = useRef();
  const dispatch = useDispatch();

  const [profileFactions, fetched] = useProfile((profile) => [
    profile.factions,
  ]);

  const [
    totalPixels,
    factionRanking,
    dailyFactionRanking,
    currentUserId,
    userTemplatesList,
    ovEnabled,
    activeCanvasId,
    canvasesMap,
  ] = useSelector((state) => [
    state.ranks.totalPixels,
    state.ranks.factionRanking,
    state.ranks.dailyFactionRanking,
    state.user.id,
    state.templates?.list || EMPTY_ARRAY,
    state.templates?.ovEnabled || false,
    state.canvas?.canvasId,
    state.canvas?.canvases || EMPTY_OBJECT,
  ], shallowEqual);

  const [installingTemplate, setInstallingTemplate] = useState(false);
  const [installSuccessMessage, setInstallSuccessMessage] = useState('');
  const [factionEconomy, setFactionEconomy] = useState(null);
  const [taxRateDraft, setTaxRateDraft] = useState(String(DEFAULT_FACTION_TAX_PERCENT));
  const [wealthTaxRateDraft, setWealthTaxRateDraft] = useState(String(DEFAULT_FACTION_WEALTH_TAX_PERCENT));
  const [donateDraft, setDonateDraft] = useState('25');
  const [economyBusy, setEconomyBusy] = useState(false);
  const [economyNotice, setEconomyNotice] = useState('');
  const [memberTaxExempt, setMemberTaxExempt] = useState(false);

  // Multi-step Faction Creation Wizard state (Culture -> Ideology+SubIdeology -> Government)
  const [wizardSelection, setWizardSelection] = useState(null);
  const [wizardConfirmed, setWizardConfirmed] = useState(false);

  // Democratic Elections state (when governmentType === 'democracy')
  const [electionData, setElectionData] = useState(null);
  const [electionLoading, setElectionLoading] = useState(false);
  const [electionBusy, setElectionBusy] = useState(false);
  const [electionNotice, setElectionNotice] = useState('');

  const canCreateFaction = totalPixels >= 50000;

  const myFactionId = myFactionDetails?.id || null;

  const loadMyFaction = useCallback(async () => {
    if (!currentUserId) return;
    const seq = ++reqSeqRef.current.myFaction;
    try {
      const mineResult = await requestJson('/api/factions/mine');
      if (!isMountedRef.current || reqSeqRef.current.myFaction !== seq) return;
      const ownList = Array.isArray(mineResult.factions) ? mineResult.factions : [];
      setMyFactionsList(ownList);
      setMaxFactions(Math.max(1, Number(mineResult.maxFactions) || 1));
      const own = ownList.find(
        (item) => Number(item?.id) === Number(selectedMyFactionId),
      ) || ownList[0];
      if (own?.id) {
        if (Number(selectedMyFactionId) !== Number(own.id)) {
          setSelectedMyFactionId(Number(own.id));
        }
        const detailResult = await requestJson(`/api/factions/my?factionId=${own.id}`);
        if (!isMountedRef.current || reqSeqRef.current.myFaction !== seq) return;
        setMyFactionDetails(detailResult.faction || null);
      } else if (profileFactions?.length > 0) {
        // Fallback to profile faction data
        const fallback = profileFactions[0];
        setMyFactionDetails({
          id: fallback.id || null,
          name: fallback.title || fallback.name,
          title: fallback.title || fallback.name,
          tag: fallback.tag || fallback.name?.slice(0, 5)?.toUpperCase() || '',
          description: fallback.description || '',
          avatarId: fallback.avatarId,
          flag: fallback.avatarId,
          memberCount: fallback.memberCount || 1,
          createdAt: fallback.createdAt || null,
          totalPixels: 0,
          todayPixels: 0,
          permissions: {},
        });
      } else {
        setMyFactionDetails(null);
      }
    } catch {
      if (!isMountedRef.current || reqSeqRef.current.myFaction !== seq) return;
      if (profileFactions?.length > 0) {
        const fallback = profileFactions[0];
        setMyFactionDetails({
          id: fallback.id || null,
          name: fallback.title || fallback.name,
          title: fallback.title || fallback.name,
          tag: fallback.tag || fallback.name?.slice(0, 5)?.toUpperCase() || '',
          description: fallback.description || '',
          avatarId: fallback.avatarId,
          flag: fallback.avatarId,
          memberCount: fallback.memberCount || 1,
          createdAt: fallback.createdAt || null,
          totalPixels: 0,
          todayPixels: 0,
          permissions: {},
        });
      } else {
        setMyFactionDetails(null);
      }
    }
  }, [currentUserId, profileFactions, selectedMyFactionId]);

  useEffect(() => {
    loadMyFaction();
  }, [loadMyFaction]);

  useEffect(() => {
    const handleMembershipChange = () => loadMyFaction();
    window.addEventListener('factionmembershipchange', handleMembershipChange);
    return () => {
      window.removeEventListener(
        'factionmembershipchange', handleMembershipChange,
      );
    };
  }, [loadMyFaction]);

  const loadMembers = useCallback(async () => {
    if (!myFactionId) return;
    const seq = ++reqSeqRef.current.members;
    setMemberStatsError('');
    try {
      const res = await requestJson(`/api/factions/my/member-stats?factionId=${myFactionId}`);
      if (!isMountedRef.current || reqSeqRef.current.members !== seq) return;
      setMembersList(res.members || []);
    } catch (statsError) {
      if (!isMountedRef.current || reqSeqRef.current.members !== seq) return;
      setMemberStatsError(statsError.message);
      try {
        const res = await requestJson(`/api/factions/members?factionId=${myFactionId}`);
        if (!isMountedRef.current || reqSeqRef.current.members !== seq) return;
        setMembersList(res.members || []);
      } catch (membersError) {
        if (!isMountedRef.current || reqSeqRef.current.members !== seq) return;
        setMemberStatsError(membersError.message);
        setMembersList([]);
      }
    }
  }, [myFactionId]);

  const loadApplications = useCallback(async () => {
    if (!myFactionId) return;
    setLoadingApplications(true);
    try {
      const res = await requestJson(
        `/api/factions/applications?factionId=${myFactionId}`,
      );
      if (!isMountedRef.current) return;
      setApplicationsList(res.applications || []);
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrors([err.message]);
    } finally {
      if (isMountedRef.current) setLoadingApplications(false);
    }
  }, [myFactionId]);

  const loadNaps = useCallback(async () => {
    if (!napsEnabled) {
      setNapsList([]);
      return;
    }
    if (!myFactionId) return;
    const seq = ++reqSeqRef.current.naps;
    try {
      const res = await requestJson(`/api/factions/${myFactionId}/naps/mine`);
      if (!isMountedRef.current || reqSeqRef.current.naps !== seq) return;
      setNapsList(res.naps || []);
    } catch {
      if (!isMountedRef.current || reqSeqRef.current.naps !== seq) return;
      setNapsList([]);
    }
  }, [myFactionId, napsEnabled]);

  useEffect(() => {
    requestJson('/api/factions/naps/status')
      .then((res) => {
        if (isMountedRef.current) setNapsEnabled(Boolean(res.enabled));
      })
      .catch(() => {
        if (isMountedRef.current) setNapsEnabled(false);
      });
    requestJson('/api/factions/wars/status')
      .then((res) => {
        if (isMountedRef.current) setWarsEnabled(Boolean(res.enabled));
      })
      .catch(() => {
        if (isMountedRef.current) setWarsEnabled(false);
      })
      .finally(() => {
        if (isMountedRef.current) setWarsStatusLoaded(true);
      });
  }, []);

  const loadTemplate = useCallback(async () => {
    if (!myFactionId) return;
    const seq = ++reqSeqRef.current.template;
    try {
      const res = await requestJson(`/api/factions/configs/active?factionId=${myFactionId}`);
      if (!isMountedRef.current || reqSeqRef.current.template !== seq) return;
      setActiveTemplate(res.config || null);
    } catch {
      if (!isMountedRef.current || reqSeqRef.current.template !== seq) return;
      setActiveTemplate(null);
    }
  }, [myFactionId]);

  const loadFactionEconomy = useCallback(async () => {
    if (!currentUserId) return;
    const seq = ++reqSeqRef.current.economy;
    try {
      const res = await requestJson('/api/factions/economy/me');
      if (!isMountedRef.current || reqSeqRef.current.economy !== seq) return;
      setFactionEconomy(res);
      if (res?.faction) {
        const govType = res.faction.governmentType || myFactionDetails?.governmentType;
        const ideo = res.faction.ideology || myFactionDetails?.ideology;
        const cap = res.faction.maxTaxRate
          ?? getEffectiveFactionMaxTaxRate({
            baseMaxTaxRate: getMaxFactionTaxRateForRank(res.faction.rankCode, res.faction.memberCount),
            ideology: ideo,
            governmentType: govType,
          });
        const wCap = res.faction.maxWealthTaxRate
          ?? getEffectiveFactionMaxWealthTaxRate({
            ideology: ideo,
            governmentType: govType,
          });
        setTaxRateDraft(String(govType === 'commune' ? 0 : resolveEffectiveFactionTaxRate(res.faction.taxRate, cap)));
        setWealthTaxRateDraft(String(govType === 'commune' ? 0 : resolveEffectiveFactionWealthTaxRate(res.faction.wealthTaxRate, wCap)));
      }
    } catch {
      // ignore economy fetch error if guest
    }
  }, [currentUserId, myFactionDetails?.governmentType, myFactionDetails?.ideology]);

  const loadElections = useCallback(async () => {
    if (!myFactionId || myFactionDetails?.governmentType !== 'democracy') {
      setElectionData(null);
      return;
    }
    setElectionLoading(true);
    try {
      const res = await requestJson(`/api/factions/${myFactionId}/elections`);
      if (isMountedRef.current) {
        setElectionData(res);
      }
    } catch {
      // ignore election load error
    } finally {
      if (isMountedRef.current) setElectionLoading(false);
    }
  }, [myFactionId, myFactionDetails?.governmentType]);

  const handleCastElectionVote = useCallback(async (candidateUserId) => {
    if (!myFactionId || electionBusy) return;
    setElectionBusy(true);
    setElectionNotice('');
    setErrors([]);
    try {
      await requestJson(`/api/factions/${myFactionId}/elections/vote`, {
        method: 'POST',
        body: JSON.stringify({ candidateUserId }),
      });
      setElectionNotice(t`Your vote has been recorded.`);
      await loadElections();
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setElectionBusy(false);
    }
  }, [myFactionId, electionBusy, loadElections]);

  const handleFinalizeElection = useCallback(async () => {
    if (!myFactionId || electionBusy) return;
    setElectionBusy(true);
    setElectionNotice('');
    setErrors([]);
    try {
      const res = await requestJson(`/api/factions/${myFactionId}/elections/finalize`, {
        method: 'POST',
        body: '{}',
      });
      setElectionNotice(res.message || t`Election finalized and new leadership term started.`);
      await Promise.all([loadMyFaction(), loadMembers(), loadElections()]);
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setElectionBusy(false);
    }
  }, [myFactionId, electionBusy, loadElections, loadMembers, loadMyFaction]);

  const handleConfirmIdeologyReform = useCallback(async (selection) => {
    if (!myFactionId || reformingIdeology) return;
    setReformingIdeology(true);
    setIdeologyReformError('');
    setIdeologyReformNotice('');
    try {
      const res = await requestJson(`/api/factions/${myFactionId}/change-ideology`, {
        method: 'POST',
        body: JSON.stringify(selection),
      });
      if (res?.faction && isMountedRef.current) {
        setMyFactionDetails((prev) => ({
          ...(prev || {}),
          ...res.faction,
        }));
      }
      if (isMountedRef.current) {
        setShowIdeologyReformModal(false);
        setIdeologyReformNotice(
          t`Faction culture & ideology have been permanently reformed. This one-time reform is now used.`,
        );
      }
      await Promise.all([loadMyFaction(), loadFactionEconomy(), loadElections()]);
    } catch (err) {
      if (isMountedRef.current) {
        setIdeologyReformError(err.message || t`Failed to reform faction culture & ideology.`);
      }
    } finally {
      if (isMountedRef.current) setReformingIdeology(false);
    }
  }, [myFactionId, reformingIdeology, loadMyFaction, loadFactionEconomy, loadElections]);

  useEffect(() => {
    if (page === 'diplomacy') {
      const effTab = getEffectiveDiplomacyTab(true, diplomacyTab);
      if (effTab === 'naps') {
        loadNaps();
        loadTemplate();
      }
      return;
    }
    if (subTab === 'members') {
      loadMembers();
      loadFactionEconomy();
      loadElections();
    } else if (subTab === 'notifications') loadApplications();
    else if (subTab === 'naps' || (subTab === 'diplomacy' && diplomacyTab === 'naps')) {
      loadNaps();
      loadTemplate();
    } else if (subTab === 'templates') loadTemplate();
    else if (subTab === 'config') {
      loadTemplate();
      loadFactionEconomy();
    } else if (subTab === 'home') {
      loadFactionEconomy();
      loadElections();
    }
  }, [
    isDiplomacyMode,
    page,
    subTab,
    diplomacyTab,
    loadMembers,
    loadApplications,
    loadNaps,
    loadTemplate,
    loadFactionEconomy,
    loadElections,
  ]);

  useEffect(() => {
    if (!napsEnabled || !myFactionId) return undefined;
    loadNaps();
    const handleNapUpdate = () => loadNaps();
    window.addEventListener('factionnapupdate', handleNapUpdate);
    return () => window.removeEventListener('factionnapupdate', handleNapUpdate);
  }, [napsEnabled, myFactionId, loadNaps]);

  const bboxToCanvasCoords = useCallback((bbox, canvas, img) => {
    if (!bbox || !canvas || !img || !editorTemplate) return null;
    const originX = Number(editorTemplate.x) || 0;
    const originY = Number(editorTemplate.y) || 0;
    const imgMinX = bbox.x1 - originX;
    const imgMaxX = bbox.x2 - originX;
    const imgMinY = bbox.y1 - originY;
    const imgMaxY = bbox.y2 - originY;

    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    const x = Math.max(0, Math.min(canvas.width, imgMinX * scaleX));
    const y = Math.max(0, Math.min(canvas.height, imgMinY * scaleY));
    const w = Math.max(2, Math.min(canvas.width - x, (imgMaxX - imgMinX + 1) * scaleX));
    const h = Math.max(2, Math.min(canvas.height - y, (imgMaxY - imgMinY + 1) * scaleY));
    return { x, y, w, h };
  }, [editorTemplate]);

  const computeBBoxFromCanvasCoords = useCallback((minX, maxX, minY, maxY) => {
    const canvas = lassoCanvasRef.current;
    const img = templateImgRef.current;
    if (!canvas || !img || !editorTemplate) return null;

    const scaleX = img.naturalWidth / canvas.width;
    const scaleY = img.naturalHeight / canvas.height;
    const imgMinX = Math.round(minX * scaleX);
    const imgMaxX = Math.round(maxX * scaleX);
    const imgMinY = Math.round(minY * scaleY);
    const imgMaxY = Math.round(maxY * scaleY);

    const originX = Number(editorTemplate.x) || 0;
    const originY = Number(editorTemplate.y) || 0;
    const canvasMinX = originX + imgMinX;
    const canvasMaxX = originX + imgMaxX;
    const canvasMinY = originY + imgMinY;
    const canvasMaxY = originY + imgMaxY;

    return {
      canvasId: Number(editorTemplate.canvasId) || 0,
      x1: Math.min(canvasMinX, canvasMaxX),
      y1: Math.min(canvasMinY, canvasMaxY),
      x2: Math.max(canvasMinX, canvasMaxX),
      y2: Math.max(canvasMinY, canvasMaxY),
    };
  }, [editorTemplate]);

  const redrawTerritoryCanvas = useCallback(() => {
    const canvas = lassoCanvasRef.current;
    const img = templateImgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Outer boundary of template image (red outline)
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

    // 1. Target Faction Territory (Red/Coral)
    if (activeTerritoryTab === 'target' && targetBBox) {
      const rect = bboxToCanvasCoords(targetBBox, canvas, img);
      if (rect) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

        const targetTag = napTargetTag.trim() || t`TARGET`;
        const label = t`[${targetTag}] Their Territory`;
        ctx.font = 'bold 11px sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(20, 20, 26, 0.9)';
        ctx.fillRect(rect.x + 4, Math.max(4, rect.y + 4), tw + 12, 20);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1;
        ctx.strokeRect(rect.x + 4, Math.max(4, rect.y + 4), tw + 12, 20);
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(label, rect.x + 10, Math.max(4, rect.y + 4) + 14);
      }
    }

    // 2. Your Faction Territory (Blue)
    if (activeTerritoryTab === 'my' && myBBox) {
      const rect = bboxToCanvasCoords(myBBox, canvas, img);
      if (rect) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(59, 130, 246, 0.25)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

        const factionTag = myFactionDetails?.tag || t`YOU`;
        const label = t`[${factionTag}] Your Territory`;
        ctx.font = 'bold 11px sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(20, 20, 26, 0.9)';
        ctx.fillRect(rect.x + 4, Math.max(4, rect.y + 4), tw + 12, 20);
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1;
        ctx.strokeRect(rect.x + 4, Math.max(4, rect.y + 4), tw + 12, 20);
        ctx.fillStyle = '#93c5fd';
        ctx.fillText(label, rect.x + 10, Math.max(4, rect.y + 4) + 14);
      }
    }

    // Active live drawing
    if (isDrawing) {
      const isTarget = activeTerritoryTab === 'target';
      const strokeCol = isTarget ? '#ef4444' : '#3b82f6';
      const fillCol = isTarget ? 'rgba(239, 68, 68, 0.3)' : 'rgba(59, 130, 246, 0.3)';

      if (selectionTool === 'rect' && currentDragRect) {
        const rx = Math.min(currentDragRect.x1, currentDragRect.x2);
        const ry = Math.min(currentDragRect.y1, currentDragRect.y2);
        const rw = Math.abs(currentDragRect.x2 - currentDragRect.x1);
        const rh = Math.abs(currentDragRect.y2 - currentDragRect.y1);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 2;
        ctx.fillStyle = fillCol;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      } else if (selectionTool === 'lasso' && drawPoints.length > 1) {
        ctx.beginPath();
        ctx.moveTo(drawPoints[0].x, drawPoints[0].y);
        for (let i = 1; i < drawPoints.length; i += 1) {
          ctx.lineTo(drawPoints[i].x, drawPoints[i].y);
        }
        ctx.closePath();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = fillCol;
        ctx.fill();
      }
    }
  }, [
    targetBBox,
    myBBox,
    isDrawing,
    activeTerritoryTab,
    selectionTool,
    currentDragRect,
    drawPoints,
    napTargetTag,
    myFactionDetails?.tag,
    bboxToCanvasCoords,
  ]);

  useEffect(() => {
    redrawTerritoryCanvas();
  }, [redrawTerritoryCanvas]);

  useEffect(() => {
    if (!showNewNapModal || !myFactionDetails?.id) {
      setNapTargetMatches([]);
      setNapTargetSearching(false);
      setNapTargetSearchError('');
      return undefined;
    }
    const search = napTargetQuery.trim();
    if (search.length < 2) {
      setNapTargetMatches([]);
      setNapTargetSearching(false);
      setNapTargetSearchError('');
      return undefined;
    }
    let active = true;
    setNapTargetSearching(true);
    setNapTargetSearchError('');
    const timer = setTimeout(async () => {
      try {
        const result = await requestJson(
          `/api/factions/list?limit=50&search=${encodeURIComponent(search)}`,
        );
        if (!active) return;
        const matches = (result.factions || []).filter(
          (entry) => !entry.isPrivate && Number(entry.id) !== Number(myFactionDetails.id),
        );
        setNapTargetMatches(matches);
        setNapTargetSearchError('');
      } catch (searchErr) {
        if (active) {
          setNapTargetMatches([]);
          setNapTargetSearchError(searchErr.message);
        }
      } finally {
        if (active) setNapTargetSearching(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showNewNapModal, napTargetQuery, myFactionDetails?.id]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl;
    const targetId = Number(napTargetFaction?.id || 0);
    const tag = (napTargetFaction?.tag || napTargetTag).trim().toUpperCase();
    setTargetBBox(null);
    if (!showNewNapModal || !myFactionDetails?.id || (!targetId && !/^[A-Z0-9]{2,3}$/.test(tag))) {
      setTargetTemplate(null);
      setLoadingTargetTemplate(false);
      setTargetTemplateError('');
      return () => {};
    }

    setTargetTemplate(null);
    setLoadingTargetTemplate(true);
    setTargetTemplateError('');
    const timer = setTimeout(async () => {
      try {
        const queryUrl = targetId
          ? api`/api/factions/naps/template-preview?sourceFactionId=${myFactionDetails.id}&targetFactionId=${targetId}`
          : api`/api/factions/naps/template-preview?sourceFactionId=${myFactionDetails.id}&targetTag=${encodeURIComponent(tag)}`;
        const response = await fetch(queryUrl, { credentials: 'include' });
        if (!response.ok) {
          let errorMessage = t`Could not load the target faction template.`;
          try {
            const errorResponse = await response.json();
            errorMessage = errorResponse.error || errorMessage;
          } catch {
            // Keep the template preview error when the response is not JSON.
          }
          throw new Error(errorMessage);
        }
        objectUrl = URL.createObjectURL(await response.blob());
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setTargetTemplate({
          templateUrl: objectUrl,
          canvasId: Number(response.headers.get('X-Template-Canvas-Id')) || 0,
          x: Number(response.headers.get('X-Template-X')) || 0,
          y: Number(response.headers.get('X-Template-Y')) || 0,
          tag: response.headers.get('X-Template-Faction-Tag') || tag,
        });
      } catch (error) {
        if (!cancelled) setTargetTemplateError(error.message);
      } finally {
        if (!cancelled) setLoadingTargetTemplate(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [napTargetFaction?.id, napTargetFaction?.tag, napTargetTag, showNewNapModal, myFactionDetails?.id]);

  useEffect(() => {
    templateImgRef.current = null;
    if (
      (!showNewNapModal && !showFullscreenTerritoryModal)
      || typeof editorTemplate?.templateUrl !== 'string'
      || !editorTemplate.templateUrl
    ) {
      const canvas = lassoCanvasRef.current;
      if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      return () => {};
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const src = editorTemplate.templateUrl.startsWith('http')
      || editorTemplate.templateUrl.startsWith('/')
      || editorTemplate.templateUrl.startsWith('blob:')
      ? editorTemplate.templateUrl
      : cdn`${editorTemplate.templateUrl}`;
    img.src = src;
    img.onload = () => {
      if (cancelled) return;
      templateImgRef.current = img;
      const canvas = lassoCanvasRef.current;
      if (canvas) {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (showFullscreenTerritoryModal) {
          const targetW = Math.min(window.innerWidth - 100, 1400);
          const targetH = Math.min(window.innerHeight - 260, 850);
          const scale = Math.min(targetW / w, targetH / h);
          w = Math.max(200, Math.round(w * scale));
          h = Math.max(150, Math.round(h * scale));
        } else {
          const maxWidth = Math.min(window.innerWidth - 64, 440);
          const maxHeight = 500;
          const ratio = w / h;
          if (w > maxWidth) {
            w = maxWidth;
            h = Math.round(w / ratio);
          }
          if (h > maxHeight) {
            h = maxHeight;
            w = Math.round(h * ratio);
          }
        }
        canvas.width = Math.max(100, Math.round(w));
        canvas.height = Math.max(100, Math.round(h));
        setCanvasSize({ width: canvas.width, naturalWidth: img.naturalWidth });
        redrawTerritoryCanvas();
      }
    };
    return () => {
      cancelled = true;
    };
  }, [showNewNapModal, showFullscreenTerritoryModal, editorTemplate, redrawTerritoryCanvas]);

  const getCanvasPoint = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: Math.max(0, Math.min(
        canvas.width - 1,
        ((clientX - rect.left) * canvas.width) / rect.width,
      )),
      y: Math.max(0, Math.min(
        canvas.height - 1,
        ((clientY - rect.top) * canvas.height) / rect.height,
      )),
    };
  };

  const handleCanvasMouseDown = (e) => {
    if (e.button === 2) return;
    e.preventDefault();
    const canvas = lassoCanvasRef.current;
    if (!canvas || !templateImgRef.current) return;
    const { x, y } = getCanvasPoint(e, canvas);

    setIsDrawing(true);
    if (selectionTool === 'rect') {
      setDragStartPoint({ x, y });
      setCurrentDragRect({ x1: x, y1: y, x2: x, y2: y });
    } else {
      setDrawPoints([{ x, y }]);
    }
  };

  const handleCanvasMouseMove = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const canvas = lassoCanvasRef.current;
    if (!canvas || !templateImgRef.current) return;
    const { x, y } = getCanvasPoint(e, canvas);

    if (selectionTool === 'rect' && dragStartPoint) {
      setCurrentDragRect({ x1: dragStartPoint.x, y1: dragStartPoint.y, x2: x, y2: y });
    } else if (selectionTool === 'lasso') {
      setDrawPoints((prev) => [...prev, { x, y }]);
    }
  };

  const handleCanvasMouseUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = lassoCanvasRef.current;
    const img = templateImgRef.current;
    if (!canvas || !img) return;

    if (selectionTool === 'rect' && currentDragRect) {
      const minX = Math.min(currentDragRect.x1, currentDragRect.x2);
      const maxX = Math.max(currentDragRect.x1, currentDragRect.x2);
      const minY = Math.min(currentDragRect.y1, currentDragRect.y2);
      const maxY = Math.max(currentDragRect.y1, currentDragRect.y2);
      if (maxX - minX >= 2 && maxY - minY >= 2) {
        const bbox = computeBBoxFromCanvasCoords(minX, maxX, minY, maxY);
        if (bbox) {
          if (activeTerritoryTab === 'target') setTargetBBox(bbox);
          else setMyBBox(bbox);
        }
      }
      setCurrentDragRect(null);
      setDragStartPoint(null);
    } else if (selectionTool === 'lasso' && drawPoints.length >= 2) {
      const minX = Math.min(...drawPoints.map((p) => p.x));
      const maxX = Math.max(...drawPoints.map((p) => p.x));
      const minY = Math.min(...drawPoints.map((p) => p.y));
      const maxY = Math.max(...drawPoints.map((p) => p.y));
      if (maxX - minX >= 2 && maxY - minY >= 2) {
        const bbox = computeBBoxFromCanvasCoords(minX, maxX, minY, maxY);
        if (bbox) {
          if (activeTerritoryTab === 'target') setTargetBBox(bbox);
          else setMyBBox(bbox);
        }
      }
      setDrawPoints([]);
    }
  };

  const handleSelectFullTemplateForCurrentTab = () => {
    const img = templateImgRef.current;
    if (!img || !editorTemplate) return;
    const originX = Number(editorTemplate.x) || 0;
    const originY = Number(editorTemplate.y) || 0;
    const bbox = {
      canvasId: Number(editorTemplate.canvasId) || 0,
      x1: originX,
      y1: originY,
      x2: originX + img.naturalWidth - 1,
      y2: originY + img.naturalHeight - 1,
    };
    if (activeTerritoryTab === 'target') setTargetBBox(bbox);
    else setMyBBox(bbox);
  };

  const handleClearCurrentTab = () => {
    if (activeTerritoryTab === 'target') setTargetBBox(null);
    else setMyBBox(null);
    setCurrentDragRect(null);
    setDrawPoints([]);
  };

  const handleClearBoth = () => {
    setTargetBBox(null);
    setMyBBox(null);
    setCurrentDragRect(null);
    setDrawPoints([]);
  };

  const getCounterBadgeText = () => {
    const totalW = canvasSize.naturalWidth || 800;
    if (isDrawing && currentDragRect && canvasSize.width) {
      const scaleX = totalW / canvasSize.width;
      const curW = Math.round(Math.abs(currentDragRect.x2 - currentDragRect.x1) * scaleX);
      return `${curW}/${totalW}`;
    }
    const currentBBox = activeTerritoryTab === 'target' ? targetBBox : myBBox;
    if (currentBBox) {
      const curW = Math.abs(currentBBox.x2 - currentBBox.x1) + 1;
      return `${curW}/${totalW}`;
    }
    return `0/${totalW}`;
  };

  const handleTemplateUploadSubmit = async (e) => {
    e.preventDefault();
    if (!templateFile) {
      setErrors([t`Please select an image file to upload.`]);
      return;
    }
    setUploadingTemplate(true);
    setErrors([]);
    try {
      const formData = new FormData();
      formData.append('image', templateFile);
      formData.append('canvasId', String(templateCanvasId));
      formData.append('x', String(templateX));
      formData.append('y', String(templateY));

      const response = await fetch(api`/api/factions/template`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || result.errors?.[0] || t`Template upload failed.`);
      }
      setShowUploadTemplateModal(false);
      setTemplateFile(null);
      await loadTemplate();
      if (myFactionDetails?.id) await loadMyFaction();
    } catch (err) {
      setErrors([err.message]);
    }
    setUploadingTemplate(false);
  };

  const handleNewNapSubmit = async (e) => {
    e.preventDefault();
    const targetId = Number(napTargetFaction?.id || 0);
    const tag = (napTargetFaction?.tag || napTargetTag).trim().toUpperCase();
    if (!targetId && tag.length < 2) {
      setNapModalError(t`Please search and select a target faction.`);
      return;
    }
    setSubmittingNap(true);
    setNapModalError('');
    try {
      const territoryPayload = advancedTerritory || ((targetBBox || myBBox) ? {
        canvasId: Number(targetBBox?.canvasId ?? myBBox?.canvasId ?? activeTemplate?.canvasId) || 0,
        targetTerritory: targetBBox || undefined,
        myTerritory: myBBox || undefined,
      } : undefined);

      await requestJson(`/api/factions/${myFactionDetails.id}/naps/request`, {
        method: 'POST',
        body: JSON.stringify({
          ...(targetId ? { targetFactionId: targetId } : {}),
          ...(tag ? { otherTag: tag } : {}),
          startDate: napStartDate,
          endDate: napEndDate,
          territory: territoryPayload,
          terms: napConditions,
        }),
      });
      setShowNewNapModal(false);
      setNapTargetQuery('');
      setNapTargetMatches([]);
      setNapTargetFaction(null);
      setNapTargetTag('');
      setTargetBBox(null);
      setMyBBox(null);
      setAdvancedTerritory(null);
      setNapConditions([]);
      setDrawPoints([]);
      setCurrentDragRect(null);
      window.dispatchEvent(new Event('factionnapupdate'));
      await loadNaps();
    } catch (err) {
      setNapModalError(err.message);
    }
    setSubmittingNap(false);
  };

  const handleTogglePrivacy = async () => {
    if (!myFactionDetails?.id) return;
    try {
      await requestJson(`/api/factions/${myFactionDetails.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPrivate: !myFactionDetails.isPrivate }),
      });
      await loadMyFaction();
    } catch (err) {
      setErrors([err.message]);
    }
  };

  const handleToggleOpenJoin = async () => {
    if (!myFactionDetails?.id) return;
    try {
      await requestJson(`/api/factions/${myFactionDetails.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ openJoin: !myFactionDetails.openJoin }),
      });
      await loadMyFaction();
    } catch (err) {
      setErrors([err.message]);
    }
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    if (!myFactionDetails?.id) return;
    setSavingDetails(true);
    try {
      await requestJson(`/api/factions/${myFactionDetails.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editTitle.trim(),
          description: editDescription.trim(),
        }),
      });
      setShowEditInfoModal(false);
      await loadMyFaction();
    } catch (err) {
      setErrors([err.message]);
    }
    setSavingDetails(false);
  };

  const updateFactionAppearance = async (field, uploadRefForField, clear = false) => {
    if (!myFactionDetails?.id) return;
    setSubmitting(true);
    setErrors([]);
    try {
      let mediaId = null;
      if (!clear) {
        const [file] = (await uploadRefForField.current?.()) || [];
        if (!file) throw new Error(t`Choose an image and wait for it to upload.`);
        mediaId = file.shortId && file.extension
          ? `${file.shortId}:${file.extension}` : file.mediaId;
        if (!mediaId) throw new Error(t`The image upload did not return a media ID.`);
      }
      await requestJson(`/api/factions/${myFactionDetails.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: mediaId }),
      });
      await loadMyFaction();
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisbandFaction = async (e) => {
    e.preventDefault();
    if (!myFactionDetails?.id) return;
    const currentName = myFactionDetails.name || myFactionDetails.title;
    if (disbandConfirmName.trim() !== currentName) {
      setDisbandError(t`Confirmation name does not match the faction name.`);
      return;
    }
    setDisbanding(true);
    setDisbandError('');
    try {
      await requestJson(`/api/factions/${myFactionDetails.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: disbandConfirmName.trim() }),
      });
      setShowDisbandModal(false);
      setMyFactionDetails(null);
      await loadMyFaction();
      changePage(menuConfig.postDisbandPage)();
    } catch (err) {
      setDisbandError(err.message);
    } finally {
      setDisbanding(false);
    }
  };

  const openMemberPermissionsModal = (member) => {
    setSelectedMember(member);
    setMemberRole(member.role || 'member');
    setMemberPerms(member.permissions || DEFAULT_ROLE_PERMS[member.role] || {});
    setMemberTaxExempt(Boolean(member.taxExempt));
    setMemberModalError('');
    setConfirmKickUserId(null);
    setShowMemberModal(true);
  };

  const handleToggleMemberTaxExempt = async (member, nextExempt) => {
    if (!myFactionDetails?.id) return;
    setEconomyNotice('');
    try {
      await requestJson(`/api/factions/economy/faction/${myFactionDetails.id}/member-tax-exempt`, {
        method: 'POST',
        body: JSON.stringify({ userId: member.id, taxExempt: Boolean(nextExempt) }),
      });
      await loadMembers();
    } catch (err) {
      setErrors([err.message]);
    }
  };

  const handleSaveTaxRate = async (e) => {
    e.preventDefault();
    if (!myFactionDetails?.id) return;
    setEconomyBusy(true);
    setEconomyNotice('');
    setErrors([]);
    try {
      const govType = myFactionDetails?.governmentType || factionEconomy?.faction?.governmentType;
      const ideo = myFactionDetails?.ideology || factionEconomy?.faction?.ideology;
      if (govType === 'commune') {
        setErrors([t`Commune governments cannot collect taxes (0% tax enforced).`]);
        return;
      }
      const tierMaxTax = factionEconomy?.faction?.maxTaxRate
        ?? myFactionDetails?.maxTaxRate
        ?? getEffectiveFactionMaxTaxRate({
          baseMaxTaxRate: getMaxFactionTaxRateForRank(myFactionDetails?.rankCode, myFactionDetails?.memberCount),
          ideology: ideo,
          governmentType: govType,
        });
      const tierMaxWealthTax = factionEconomy?.faction?.maxWealthTaxRate
        ?? myFactionDetails?.maxWealthTaxRate
        ?? getEffectiveFactionMaxWealthTaxRate({
          ideology: ideo,
          governmentType: govType,
        });
      const rate = Math.max(0, Math.min(tierMaxTax, Number(taxRateDraft) || 0));
      const wealthRate = Math.max(0, Math.min(tierMaxWealthTax, Number(wealthTaxRateDraft) || 0));
      const res = await requestJson(`/api/factions/economy/faction/${myFactionDetails.id}/tax-config`, {
        method: 'POST',
        body: JSON.stringify({ taxRate: rate, wealthTaxRate: wealthRate }),
      });
      setTaxRateDraft(String(res.taxRate ?? rate));
      setWealthTaxRateDraft(String(res.wealthTaxRate ?? wealthRate));
      setEconomyNotice(t`Faction tax rates updated.`);
      await loadFactionEconomy();
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setEconomyBusy(false);
    }
  };

  const handleDonateToFaction = async (e) => {
    e.preventDefault();
    if (!myFactionDetails?.id) return;
    const amt = Math.floor(Number(donateDraft) || 0);
    if (amt < 1) return;
    setEconomyBusy(true);
    setEconomyNotice('');
    setErrors([]);
    try {
      await requestJson('/api/factions/economy/donate', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'faction',
          targetId: myFactionDetails.id,
          amount: amt,
        }),
      });
      setEconomyNotice(t`Donation sent to faction treasury.`);
      window.dispatchEvent(new CustomEvent('economyupdated'));
      await loadFactionEconomy();
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setEconomyBusy(false);
    }
  };

  const handleSeizeFactionTreasury = async () => {
    if (!myFactionDetails?.id) return;
    setEconomyBusy(true);
    setEconomyNotice('');
    setErrors([]);
    try {
      const res = await requestJson(`/api/factions/economy/faction/${myFactionDetails.id}/seize`, {
        method: 'POST',
      });
      const seizedAmt = Number(res.seized || 0);
      setEconomyNotice(t`Withdrew ${seizedAmt} coins (daily ${FACTION_LEADER_DAILY_SEIZE_PERCENT}% leader allowance).`);
      window.dispatchEvent(new CustomEvent('economyupdated'));
      await loadFactionEconomy();
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setEconomyBusy(false);
    }
  };

  const handleRoleChange = (newRole) => {
    setMemberRole(newRole);
    setMemberPerms((prev) => ({
      ...prev,
      ...(DEFAULT_ROLE_PERMS[newRole] || {}),
    }));
  };

  const handleSaveMemberPermissions = async (e) => {
    e.preventDefault();
    if (!selectedMember || !myFactionDetails?.id) return;
    setSavingMemberPerms(true);
    setMemberModalError('');
    try {
      await requestJson('/api/factions/members/permissions', {
        method: 'POST',
        body: JSON.stringify({
          factionId: myFactionDetails.id,
          userId: selectedMember.id,
          role: memberRole,
          permissions: memberPerms,
        }),
      });
      if (Boolean(selectedMember.taxExempt) !== Boolean(memberTaxExempt)) {
        await requestJson(`/api/factions/economy/faction/${myFactionDetails.id}/member-tax-exempt`, {
          method: 'POST',
          body: JSON.stringify({
            userId: selectedMember.id,
            taxExempt: Boolean(memberTaxExempt),
          }),
        });
      }
      setShowMemberModal(false);
      await loadMembers();
    } catch (err) {
      setMemberModalError(err.message);
    }
    setSavingMemberPerms(false);
  };

  const handleKickMember = async (targetMember = selectedMember) => {
    if (!targetMember || !myFactionDetails?.id) return;
    const targetId = Number(targetMember.id);
    if (confirmKickUserId !== targetId) {
      setConfirmKickUserId(targetId);
      return;
    }
    setSavingMemberPerms(true);
    setMemberModalError('');
    setErrors([]);
    try {
      await requestJson('/api/factions/kick', {
        method: 'POST',
        body: JSON.stringify({
          factionId: myFactionDetails.id,
          userId: targetId,
        }),
      });
      setConfirmKickUserId(null);
      setShowMemberModal(false);
      await Promise.all([loadMembers(), loadMyFaction()]);
    } catch (err) {
      setConfirmKickUserId(null);
      if (showMemberModal) {
        setMemberModalError(err.message);
      } else {
        setErrors([err.message]);
      }
    }
    setSavingMemberPerms(false);
  };

  const handleApplicationDecision = async (application, accepted) => {
    if (applicationActionId !== null || !myFactionDetails?.id) return;
    setApplicationActionId(application.id);
    setErrors([]);
    try {
      await requestJson(
        `/api/factions/applications/${accepted ? 'accept' : 'reject'}`,
        {
          method: 'POST',
          body: JSON.stringify({ applicationId: application.id }),
        },
      );
      await loadApplications();
      if (accepted) await loadMembers();
    } catch (err) {
      setErrors([err.message]);
    } finally {
      setApplicationActionId(null);
    }
  };

  const factionTemplateTitle = useMemo(() => {
    const tag = myFactionDetails?.tag || '';
    return tag ? `[${tag}] Faction Template` : 'Faction Template';
  }, [myFactionDetails?.tag]);

  const isTemplateInstalled = useMemo(() => {
    return (userTemplatesList || []).some((templateItem) => templateItem.title === factionTemplateTitle);
  }, [userTemplatesList, factionTemplateTitle]);

  const handleInstallToMyTemplates = async () => {
    if (typeof activeTemplate?.templateUrl !== 'string' || !activeTemplate.templateUrl) return;
    setInstallingTemplate(true);
    setInstallSuccessMessage('');
    try {
      const src = activeTemplate.templateUrl.startsWith('http') || activeTemplate.templateUrl.startsWith('/')
        ? activeTemplate.templateUrl
        : cdn`${activeTemplate.templateUrl}`;
      const response = await fetch(src);
      if (!response.ok) throw new Error(t`Failed to download template image.`);
      const blob = await response.blob();
      const ext = blob.type?.includes('png') ? 'png' : 'webp';
      const file = new File([blob], `faction-template.${ext}`, { type: blob.type || 'image/png' });

      const title = factionTemplateTitle;
      const canvasId = Number(activeTemplate.canvasId) || 0;
      const x = Number(activeTemplate.x) || 0;
      const y = Number(activeTemplate.y) || 0;

      const existing = (userTemplatesList || []).find((templateItem) => templateItem.title === title);
      if (existing) {
        if (existing.imageId) {
          await templateLoader.updateFile(existing.imageId, file);
        }
        templateLoader.changeTemplate(title, {
          title,
          canvasId,
          x,
          y,
          enabled: true,
        });
      } else {
        await templateLoader.addFile(file, title, canvasId, x, y);
      }

      if (!ovEnabled) {
        dispatch(toggleOVEnabled());
      }
      setInstallSuccessMessage(`✓ ${t`Installed to your templates!`}`);
      setTimeout(() => setInstallSuccessMessage(''), 4000);
    } catch (err) {
      console.error('Install template error:', err);
      setErrors([`${t`Failed to install template`}: ${err.message}`]);
    }
    setInstallingTemplate(false);
  };

  const changePage = useCallback((newPage) => () => {
    setSubmitting(false);
    setErrors([]);
    if (newPage === 'create') {
      setWizardConfirmed(false);
    }
    if (isDiplomacyMode && (newPage === 'directory' || newPage === 'stats')) {
      link('MYFACTIONS', {
        target: 'parent',
        reuse: true,
        args: { page: newPage },
      });
      return;
    }
    setPage(resolveMenuPage(menuConfig.mode, newPage));
  }, [isDiplomacyMode, link, menuConfig.mode]);

  const showFactionStats = useCallback(() => {
    if (isDiplomacyMode) {
      link('MYFACTIONS', {
        target: 'parent',
        reuse: true,
        args: { page: 'stats' },
      });
      return;
    }
    dispatch(fetchStats());
    setPage('stats');
  }, [dispatch, isDiplomacyMode, link]);

  const handleCopyTag = useCallback(async () => {
    const tag = myFactionDetails?.tag;
    if (!tag) return;
    try {
      await navigator.clipboard.writeText(`[${tag}]`);
    } catch {
      const field = document.createElement('textarea');
      field.value = `[${tag}]`;
      document.body.appendChild(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    setCopiedTag(true);
    setTimeout(() => setCopiedTag(false), 1500);
  }, [myFactionDetails]);

  const handleLeaveFaction = useCallback(async () => {
    if (!confirmLeave) {
      setConfirmLeave(true);
      setTimeout(() => setConfirmLeave(false), 6000);
      return;
    }
    setSubmitting(true);
    setErrors([]);
    try {
      if (myFactionDetails?.id) {
        await requestJson('/api/factions/leave', {
          method: 'POST',
          body: JSON.stringify({ factionId: myFactionDetails.id }),
        });
      }
      if (myFactionDetails?.name) {
        await requestLeaveFaction(myFactionDetails.name);
      }
      setMyFactionDetails(null);
      setConfirmLeave(false);
      dispatch(changeProfile({ activeFactionRole: null }));
      await loadMyFaction();
    } catch (err) {
      setErrors([err.message]);
    }
    setSubmitting(false);
  }, [confirmLeave, myFactionDetails, dispatch, loadMyFaction]);

  const submitCreateFaction = useCallback(async (evt) => {
    evt.preventDefault();
    if (submitting) return;

    const name = evt.target.name.value.trim();
    const tag = evt.target.tag.value.trim().toUpperCase();
    const title = evt.target.title.value.trim();
    const description = evt.target.description.value.trim();
    const isPrivate = evt.target.isprivate.checked;
    const isPublic = evt.target.ispublic.checked;

    const valErrors = [];
    let error = validateFactionName(name);
    if (error) valErrors.push(error);
    error = validateFactionTag(tag);
    if (error) valErrors.push(error);
    error = validateFactionTitle(title);
    if (error) valErrors.push(error);
    error = validateDescription(description);
    if (error) valErrors.push(error);
    if (valErrors.length) {
      setErrors(valErrors);
      return;
    }

    setSubmitting(true);
    try {
      const [avatarFiles, bannerFiles] = await Promise.all([
        uploadRef.current?.() || [],
        bannerUploadRef.current?.() || [],
      ]);
      if (avatarFiles.length !== 1 || bannerFiles.length !== 1) {
        setErrors([t`You must select both an avatar and a banner for your faction`]);
        return;
      }

      const getMediaId = ({ mediaId, shortId, extension }) => (
        shortId && extension ? `${shortId}:${extension}` : mediaId
      );
      const avatarId = getMediaId(avatarFiles[0]);
      const bannerId = getMediaId(bannerFiles[0]);
      if (!avatarId || !bannerId) {
        setErrors([t`Your faction avatar and banner must finish uploading first`]);
        return;
      }

      const { errors: respErrors, patches } = await requestCreateFaction(
        name,
        tag,
        title,
        description,
        isPrivate,
        isPublic,
        avatarId,
        bannerId,
        wizardSelection,
      );
      if (respErrors) {
        if (patches) {
          dispatch(applyPatches(patches));
        }
        setErrors(respErrors);
      } else {
        let governanceInitError = '';
        if (wizardSelection) {
          let createdFactionId = null;
          try {
            const mineRes = await requestJson('/api/factions/mine');
            const list = Array.isArray(mineRes?.factions) ? mineRes.factions : [];
            const upperTag = String(tag || '').trim().toUpperCase();
            const match = list.find(
              (item) => String(item?.tag || '').trim().toUpperCase() === upperTag,
            ) || list[list.length - 1];
            if (match?.id) createdFactionId = Number(match.id);
          } catch {
            // Fall back to tag/name lookup on the server.
          }
          const initPayload = JSON.stringify({
            ...(createdFactionId ? { factionId: createdFactionId } : {}),
            name,
            tag,
            culture: wizardSelection.culture,
            ideology: wizardSelection.ideology,
            subIdeology: wizardSelection.subIdeology,
            governmentType: wizardSelection.governmentType,
            electionTermDays: wizardSelection.electionTermDays,
          });
          const tryInitializeGovernance = async () => requestJson('/api/factions/me/initialize-governance', {
            method: 'POST',
            body: initPayload,
          });
          try {
            const initRes = await tryInitializeGovernance();
            if (initRes?.faction && isMountedRef.current) {
              setMyFactionDetails(initRes.faction);
            }
          } catch (firstErr) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            try {
              const retryRes = await tryInitializeGovernance();
              if (retryRes?.faction && isMountedRef.current) {
                setMyFactionDetails(retryRes.faction);
              }
            } catch (retryErr) {
              governanceInitError = retryErr?.message || firstErr?.message
                || t`Faction was created, but governance could not be saved.`;
            }
          }
        }
        if (patches) {
          dispatch(applyPatches(patches));
        }
        setErrors(governanceInitError ? [governanceInitError] : []);
        setIdeologyReformError(governanceInitError || '');
        setWizardConfirmed(false);
        setPage('list');
        setSubTab('home');
        await Promise.all([loadMyFaction(), loadFactionEconomy()]);
      }
    } catch (requestError) {
      setErrors([requestError.message]);
    } finally {
      setSubmitting(false);
    }
  }, [submitting, dispatch, loadMyFaction, loadFactionEconomy, wizardSelection]);

  const safeNapsList = Array.isArray(napsList) ? napsList : EMPTY_ARRAY;
  const safeMembersList = Array.isArray(membersList) ? membersList : EMPTY_ARRAY;
  const safeApplicationsList = Array.isArray(applicationsList) ? applicationsList : EMPTY_ARRAY;
  const safeErrors = Array.isArray(errors) ? errors : EMPTY_ARRAY;

  const incomingNapCount = safeNapsList.filter(
    (n) => n && n.status === 'pending' && Boolean(n.incoming),
  ).length;

  const headerKey = getMenuHeaderKey(menuConfig.mode, page);
  const headerTitle = headerKey === 'diplomacy'
    ? t`Diplomacy`
    : headerKey === 'create'
      ? t`Create Faction`
      : t`Factions`;

  const factionTabs = isDiplomacyMode ? (
    <nav className="faction-tabs" aria-label={t`Diplomacy sections`}>
      <button
        type="button"
        className={page === 'diplomacy' ? 'active' : ''}
        onClick={changePage('diplomacy')}
      >
        {t`Diplomacy`}
        {incomingNapCount > 0 && (
          <span className="faction-alliance-notification-count">
            {incomingNapCount}
          </span>
        )}
      </button>
      <button
        type="button"
        className={page === 'news' ? 'active' : ''}
        onClick={changePage('news')}
      >
        {t`Diplomatic News`}
      </button>
      <button
        type="button"
        className={page === 'list' || page === 'create' ? 'active' : ''}
        onClick={changePage('list')}
      >
        {t`My Faction`}
      </button>
    </nav>
  ) : (
    <nav className="faction-tabs" aria-label={t`Faction sections`}>
      <button
        type="button"
        className={page === 'list' || page === 'create' ? 'active' : ''}
        onClick={changePage('list')}
      >
        {t`My Faction`}
      </button>
      <button
        type="button"
        className={page === 'directory' ? 'active' : ''}
        onClick={changePage('directory')}
      >
        {t`Faction List`}
      </button>
      <button
        type="button"
        className={page === 'news' ? 'active' : ''}
        onClick={changePage('news')}
      >
        {t`Diplomatic News`}
      </button>
      <button
        type="button"
        className={page === 'diplomacy' ? 'active' : ''}
        onClick={changePage('diplomacy')}
      >
        {t`Diplomacy`}
        {incomingNapCount > 0 && (
          <span className="faction-alliance-notification-count">
            {incomingNapCount}
          </span>
        )}
      </button>
      <button
        type="button"
        className={page === 'stats' ? 'active' : ''}
        onClick={showFactionStats}
      >
        {t`Faction Statistics`}
      </button>
    </nav>
  );

  const rootClassName = embedded
    ? 'faction-userarea faction-userarea-embedded'
    : 'content userarea faction-userarea';

  const avatarUrl = resolveAvatarUrl(myFactionDetails?.avatarId || myFactionDetails?.flag || myFactionDetails?.flagUrl);
  const bannerUrl = resolveAvatarUrl(myFactionDetails?.bannerId);
  const factionTag = myFactionDetails?.tag || '';
  const factionTitle = myFactionDetails?.name || myFactionDetails?.title || '';
  const factionId = myFactionDetails?.id || '';
  const totalPixelsCount = myFactionDetails?.totalPixels || 0;
  const todayPixelsCount = myFactionDetails?.todayPixels || 0;
  const memberCount = myFactionDetails?.memberCount || 1;
  const createdDate = myFactionDetails?.createdAt;
  const descriptionText = myFactionDetails?.description || '';
  const factionAccess = resolveFactionManagementAccess(myFactionDetails, currentUserId);
  const {
    isOwner,
    isLeader,
    canManageAppearance,
    canManageTemplates,
    canManageNaps,
    canManageRanks,
    canManageApplications,
    canManageMembers,
    canEditBasicSettings,
    canEditTaxPolicy,
    canAccessConfigTab,
  } = factionAccess;
  const effectiveSubTab = resolveEffectiveFactionSubTab(subTab, factionAccess);

  const myCulture = getCultureById(myFactionDetails?.culture || factionEconomy?.faction?.culture);
  const myIdeology = getIdeologyById(myFactionDetails?.ideology || factionEconomy?.faction?.ideology);
  const mySubIdeology = getSubIdeologyById(
    myIdeology.id,
    myFactionDetails?.subIdeology || factionEconomy?.faction?.subIdeology,
  );
  const myGovernment = getGovernmentById(
    myFactionDetails?.governmentType || factionEconomy?.faction?.governmentType,
  );
  const myCultureThemeStyle = getCultureThemeStyle(myCulture.id);
  const isCommuneGov = myGovernment.id === 'commune';
  const isTyrannyGov = myGovernment.id === 'tyranny';
  const isDemocracyGov = myGovernment.id === 'democracy';
  const leadershipTransferCheck = canTransferFactionLeadership(myGovernment.id);
  const ideologyChangeCount = Number(myFactionDetails?.ideologyChangeCount || 0);
  const canReformIdeology = isOwner
    && myFactionDetails?.canChangeIdeology !== false
    && ideologyChangeCount < MAX_FACTION_IDEOLOGY_CHANGES;

  const effectiveMaxTax = factionEconomy?.faction?.maxTaxRate
    ?? myFactionDetails?.maxTaxRate
    ?? getEffectiveFactionMaxTaxRate({
      baseMaxTaxRate: getMaxFactionTaxRateForRank(myFactionDetails?.rankCode, memberCount),
      ideology: myIdeology.id,
      governmentType: myGovernment.id,
    });
  const effectiveMaxWealthTax = factionEconomy?.faction?.maxWealthTaxRate
    ?? myFactionDetails?.maxWealthTaxRate
    ?? getEffectiveFactionMaxWealthTaxRate({
      baseMaxWealthTaxRate: MAX_FACTION_WEALTH_TAX_PERCENT,
      ideology: myIdeology.id,
      governmentType: myGovernment.id,
    });
  const effectiveRankTitle = getLocalizedFactionRankTitle(
    myCulture.id,
    factionEconomy?.faction?.rankCode || myFactionDetails?.rankCode,
    factionEconomy?.faction?.rankTitle || myFactionDetails?.rankTitle || t`Chiefdom`,
  );
  const currentIncomeTax = isCommuneGov
    ? 0
    : resolveEffectiveFactionTaxRate(
      factionEconomy?.faction?.taxRate ?? myFactionDetails?.taxRate,
      effectiveMaxTax,
    );
  const currentWealthTax = isCommuneGov
    ? 0
    : resolveEffectiveFactionWealthTaxRate(
      factionEconomy?.faction?.wealthTaxRate ?? myFactionDetails?.wealthTaxRate,
      effectiveMaxWealthTax,
    );
  const tributesReceiving = Array.isArray(factionEconomy?.faction?.tributesReceiving)
    ? factionEconomy.faction.tributesReceiving
    : EMPTY_ARRAY;
  const tributesPaying = Array.isArray(factionEconomy?.faction?.tributesPaying)
    ? factionEconomy.faction.tributesPaying
    : EMPTY_ARRAY;

  const isDedicatedDiplomacyPage = page === 'diplomacy';
  const effectiveDiplomacyTab = getEffectiveDiplomacyTab(isDedicatedDiplomacyPage, diplomacyTab);
  const showDiplomacyHub = shouldRenderDiplomacyHub(
    isDedicatedDiplomacyPage,
    effectiveSubTab,
    Boolean(myFactionDetails),
  );

  const diplomacySubtabsNav = (
    <nav className="faction-tabs diplomacy-subtabs" aria-label={t`Diplomacy sub-sections`}>
      <button
        type="button"
        className={effectiveDiplomacyTab === 'naps' ? 'active' : ''}
        onClick={() => setDiplomacyTab('naps')}
      >
        {t`NAPs`}
        {myFactionDetails && incomingNapCount > 0 && (
          <span className="faction-alliance-notification-count">
            {incomingNapCount}
          </span>
        )}
      </button>
      <button
        type="button"
        className={effectiveDiplomacyTab === 'wars' ? 'active' : ''}
        onClick={() => setDiplomacyTab('wars')}
      >
        {t`Wars`}
      </button>
      <button
        type="button"
        className={effectiveDiplomacyTab === 'alliances' ? 'active' : ''}
        onClick={() => setDiplomacyTab('alliances')}
      >
        {t`Alliances`}
      </button>
    </nav>
  );

  const renderCreatePage = () => {
    if (!wizardConfirmed) {
      return (
        <div key="page-create-wizard">
          <FactionCreationWizard
            initialSelection={wizardSelection}
            onComplete={(selection) => {
              setWizardSelection(selection);
              setWizardConfirmed(true);
              setErrors([]);
            }}
            onCancel={changePage('list')}
          />
        </div>
      );
    }

    const chosenCulture = getCultureById(wizardSelection?.culture);
    const chosenIdeology = getIdeologyById(wizardSelection?.ideology);
    const chosenSubIdeology = getSubIdeologyById(chosenIdeology.id, wizardSelection?.subIdeology);
    const chosenGovernment = getGovernmentById(wizardSelection?.governmentType);

    return (
      <div
        key="page-create-details"
        className="fc-themed-scope"
        data-faction-culture={chosenCulture.id}
        style={getCultureThemeStyle(chosenCulture.id)}
      >
        <div className="fc-selected-doctrine-banner">
          <div className="fc-selected-doctrine-items">
            <div className="fc-doctrine-item">
              <FactionGovernanceEmblem
                emblemId={chosenCulture.emblemId}
                size={18}
                color={chosenCulture.theme.gold || chosenCulture.theme.accent}
              />
              <div>
                <span>{t`Culture`}</span>
                <strong>{chosenCulture.name}</strong>
              </div>
            </div>
            <div className="fc-doctrine-item">
              <FactionGovernanceEmblem
                emblemId={chosenIdeology.emblemId}
                size={18}
                color={chosenIdeology.accent}
              />
              <div>
                <span>{t`Ideology`}</span>
                <strong>
                  {chosenIdeology.name}
                  {chosenSubIdeology ? ` · ${chosenSubIdeology.name}` : ''}
                </strong>
              </div>
            </div>
            <div className="fc-doctrine-item">
              <FactionGovernanceEmblem
                emblemId={chosenGovernment.emblemId}
                size={18}
                color={chosenGovernment.accent}
              />
              <div>
                <span>{t`Government`}</span>
                <strong>
                  {chosenGovernment.name}
                  {chosenGovernment.id === 'democracy' && wizardSelection?.electionTermDays
                    ? ` (${wizardSelection.electionTermDays}d)`
                    : ''}
                </strong>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="faction-btn sm"
            onClick={() => setWizardConfirmed(false)}
          >
            {t`Change`}
          </button>
        </div>

        <p className="faction-requirement">
          {t`Creating a faction requires at least 50,000 placed pixels.`}
          {` ${Number(totalPixels || 0).toLocaleString()} / 50,000`}
        </p>
        <form onSubmit={submitCreateFaction} className="client-form">
            <div className="form-group">
              <label>{t`Name`}:
                <input
                  type="text"
                  name="name"
                  placeholder={t`name`}
                  required
                /></label>
              <small>{t`Name of your faction (this can not be changed later)`} [a-z][A-Z][0-9].-_</small>
            </div>

            <div className="form-group">
              <label>{t`Tag`}:
                <input
                  type="text"
                  name="tag"
                  placeholder={t`TAG (e.g. PXF)`}
                  maxLength={3}
                  required
                /></label>
              <small>{t`Tag of your faction (2-3 uppercase latin letters or numbers, e.g. PXF)`}</small>
            </div>

            <div className="form-group form-group-avatar">
              <span>{t`Avatar`}:
                <FileUpload
                  acceptedTypes="image/*"
                  keepFiles
                  maxFiles={1}
                  uploadRef={uploadRef}
                  preflightRoute="avatarpreflight"
                  uploadRoute="avatarupload"
                  size={60}
                /></span>
              <small>{t`An image representing your faction (automatically fitted)`}</small>
            </div>

            <div className="form-group form-group-avatar">
              <span>{t`Banner`}:
                <FileUpload
                  acceptedTypes="image/*"
                  keepFiles
                  maxFiles={1}
                  uploadRef={bannerUploadRef}
                  preflightRoute="preflight"
                  uploadRoute="upload"
                  size={60}
                /></span>
              <small>{t`A wide image displayed on your faction home and in chat`}</small>
            </div>

            <div className="form-group">
              <label htmlFor="title">{t`Title`}:
                <input
                  type="text"
                  name="title"
                  placeholder={t`title`}
                  required
                /></label>
              <small>{t`Title of your faction`}</small>
            </div>

            <div className="form-group">
              <label>{t`Description`}:
                <textarea
                  name="description"
                  placeholder={t`Enter a little text that describes your faction`}
                  rows="3"
                  required
                /></label>
              <small>{t`Description of your faction`}</small>
            </div>

            <div className="form-group checkbox-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="isprivate"
                  defaultChecked={false}
                />
                <span className="checkmark" />
                {t`Don't show faction in search`}
              </label>
              <small>{t`Don't let people find this faction in public search or look at its profile.`}</small>
            </div>

            <div className="form-group checkbox-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="ispublic"
                  defaultChecked={false}
                />
                <span className="checkmark" />
                {t`Let everyone join this faction`}
              </label>
              <small>{t`Let people join this faction without needing an invite.`}</small>
            </div>

            {safeErrors.map((error) => (
              <p key={error} className="errormessage">
                <span>{t`Error`}</span>:&nbsp;{error}</p>
            ))}
            <p className="faction-cost-hint">
              {t`Founding a faction costs 50 in-game coins (earned at 1 coin per 1,000 pixels placed).`}
            </p>
            <div className="form-actions">
              <button
                type="submit"
                disabled={submitting || !canCreateFaction}
              >
                {t`Create Faction (50 Coins)`}
              </button>
              <button
                type="button"
                onClick={changePage('list')}
              >
                {t`Cancel`}
              </button>
            </div>
          </form>
      </div>
    );
  };

  const renderMyFactionPanel = () => {
    if (!isDedicatedDiplomacyPage && effectiveSubTab === 'home') {
      return (
        <div
          key="subpanel-home"
          className="faction-home-card faction-home-profile-card fc-themed-card"
          data-faction-culture={myCulture.id}
          style={myCultureThemeStyle}
        >
                <div
                  className="faction-home-card-banner"
                  style={bannerUrl ? { backgroundImage: `url("${bannerUrl}")` } : undefined}
                >
                  {canManageAppearance && (
                    <div className="faction-home-media-editor faction-home-banner-editor">
                      <span>{t`Change banner`}</span>
                      <FileUpload
                        acceptedTypes="image/*"
                        keepFiles
                        maxFiles={1}
                        uploadRef={factionBannerEditRef}
                        preflightRoute="preflight"
                        uploadRoute="upload"
                        size={36}
                      />
                      <button
                        type="button"
                        className="faction-btn primary"
                        disabled={submitting}
                        onClick={() => updateFactionAppearance('bannerId', factionBannerEditRef)}
                      >{t`Save`}</button>
                      {myFactionDetails?.bannerId && (
                        <button
                          type="button"
                          className="faction-btn"
                          disabled={submitting}
                          onClick={() => updateFactionAppearance('bannerId', factionBannerEditRef, true)}
                        >{t`Remove`}</button>
                      )}
                    </div>
                  )}
                </div>
                <div className="faction-home-avatar-wrap">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      className="faction-home-avatar"
                      alt=""
                    />
                  ) : (
                    <div className="faction-home-avatar faction-home-avatar-placeholder">
                      <svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor">
                        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Zm0 2.3L6 8.7v6.6l6 3.4 6-3.4V8.7l-6-3.4Z" />
                      </svg>
                    </div>
                  )}
                  {canManageAppearance && (
                    <div className="faction-home-media-editor faction-home-avatar-editor">
                      <span>{t`Change avatar`}</span>
                      <FileUpload
                        acceptedTypes="image/*"
                        keepFiles
                        maxFiles={1}
                        uploadRef={factionAvatarEditRef}
                        preflightRoute="preflight"
                        uploadRoute="upload"
                        size={36}
                      />
                      <button
                        type="button"
                        className="faction-btn primary"
                        disabled={submitting}
                        onClick={() => updateFactionAppearance('avatarId', factionAvatarEditRef)}
                      >{t`Save`}</button>
                      {myFactionDetails?.avatarId && (
                        <button
                          type="button"
                          className="faction-btn"
                          disabled={submitting}
                          onClick={() => updateFactionAppearance('avatarId', factionAvatarEditRef, true)}
                        >{t`Remove`}</button>
                      )}
                    </div>
                  )}
                </div>

                <div className="faction-home-info">
                  <div className="faction-home-title">
                    <span>[{factionTag}] {factionTitle} #{factionId}</span>
                    <span className="faction-badge fc-culture-rank-badge">{effectiveRankTitle}</span>
                    <button
                      type="button"
                      className="faction-icon-btn"
                      title={t`Copy faction tag`}
                      onClick={handleCopyTag}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                        <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" />
                      </svg>
                    </button>
                    {copiedTag && <span className="faction-copied-hint">{t`Copied!`}</span>}
                  </div>

                  {/* Culture, Ideology (with Emblem & Sub-Ideology) & Government Strip */}
                  <div className="fc-governance-strip fc-governance-strip-home">
                    <div className="fc-governance-cell">
                      <span className="fc-governance-icon" style={{ color: myCulture.theme.gold || myCulture.theme.accent }}>
                        <FactionGovernanceEmblem emblemId={myCulture.emblemId} size={18} />
                      </span>
                      <div className="fc-governance-copy">
                        <span className="fc-governance-label">{t`Culture`}</span>
                        <strong className="fc-governance-value">{myCulture.name}</strong>
                      </div>
                    </div>
                    <div className="fc-governance-cell">
                      <span className="fc-governance-icon" style={{ color: myIdeology.accent }}>
                        <FactionGovernanceEmblem emblemId={myIdeology.emblemId} size={18} />
                      </span>
                      <div className="fc-governance-copy">
                        <span className="fc-governance-label">{t`Ideology`}</span>
                        <strong className="fc-governance-value">
                          {myIdeology.name}
                          {mySubIdeology ? ` · ${mySubIdeology.name}` : ''}
                        </strong>
                      </div>
                    </div>
                    <div className="fc-governance-cell">
                      <span className="fc-governance-icon" style={{ color: myGovernment.accent }}>
                        <FactionGovernanceEmblem emblemId={myGovernment.emblemId} size={18} />
                      </span>
                      <div className="fc-governance-copy">
                        <span className="fc-governance-label">{t`Government`}</span>
                        <strong className="fc-governance-value">
                          {myGovernment.name}
                          {isDemocracyGov && (myFactionDetails?.electionTermDays || electionData?.termDays)
                            ? ` (${myFactionDetails?.electionTermDays || electionData?.termDays}d)`
                            : isCommuneGov
                              ? ` (${t`Tax-Free`})`
                              : isTyrannyGov
                                ? ` (${t`Permanent Ruler`})`
                                : ''}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {isOwner && (
                    <div className="fc-gov-action-row">
                      {canReformIdeology ? (
                        <button
                          type="button"
                          className="fc-gov-reform-trigger"
                          onClick={() => {
                            setIdeologyReformError('');
                            setShowIdeologyReformModal(true);
                          }}
                        >
                          {t`Reform Culture & Ideology`} ({t`1 lifetime use`})
                        </button>
                      ) : (
                        <span className="fc-gov-reform-used">
                          {t`Culture & ideology reform used (1/1 lifetime limit)`}
                        </span>
                      )}
                    </div>
                  )}
                  {ideologyReformNotice && (
                    <p className="faction-economy-notice" role="status">
                      {ideologyReformNotice}
                    </p>
                  )}
                  {!showIdeologyReformModal && ideologyReformError && (
                    <p className="errormessage" role="alert">
                      {ideologyReformError}
                    </p>
                  )}

                  <div className="faction-home-stat">{t`Pixels`}: {formatPixels(totalPixelsCount)}</div>
                  <div className="faction-home-stat">{t`Today placed pixels`}: {formatPixels(todayPixelsCount)}</div>
                  <div className="faction-home-stat">{t`Members`}: {memberCount}</div>
                  <div className="faction-home-stat">
                    {t`Faction Treasury`}:{' '}
                    {Number(factionEconomy?.faction?.balance ?? myFactionDetails?.treasuryBalance ?? 0).toLocaleString()}{' '}
                    {t`coins`}
                  </div>
                  <div className="faction-home-stat">
                    {t`Income Tax`}: {currentIncomeTax}% ({isCommuneGov ? t`Commune: 0% enforced` : `${t`max`} ${effectiveMaxTax}%`})
                  </div>
                  <div className="faction-home-stat">
                    {t`Wealth Tax`}: {currentWealthTax}% ({isCommuneGov ? t`Commune: 0% enforced` : `${t`max`} ${effectiveMaxWealthTax}%`})
                  </div>
                  <div className="faction-home-stat">{t`Created date`}: {formatFactionDate(createdDate)}</div>
                  <div className="faction-home-desc">{descriptionText}</div>

                  {/* Democratic Elections Panel for Democracy Governments */}
                  {isDemocracyGov && (
                    <section className="fc-election-panel" aria-label={t`Democratic Leadership Elections`}>
                      <div className="fc-election-head">
                        <div>
                          <h4>{t`Democratic Leadership Elections`}</h4>
                          <small>
                            {electionData?.electionDue
                              ? t`Current term has ended — cast your ballot or finalize the election.`
                              : electionData?.termEndsAt
                                ? `${t`Term ends`} ${formatDateOnly(electionData.termEndsAt)} (${electionData.termDays || myFactionDetails?.electionTermDays || 30} ${t`days`})`
                                : t`Leaders are elected after each term (14–60 days).`}
                          </small>
                        </div>
                        {electionData?.electionDue && (
                          <button
                            type="button"
                            className="faction-btn primary sm"
                            disabled={electionBusy}
                            onClick={handleFinalizeElection}
                          >
                            {electionBusy ? t`Finalizing...` : t`Finalize Election`}
                          </button>
                        )}
                      </div>
                      {electionNotice && (
                        <p className="faction-economy-notice" role="status">{electionNotice}</p>
                      )}
                      {electionLoading && !electionData ? (
                        <p className="faction-empty">{t`Loading election ballot...`}</p>
                      ) : Array.isArray(electionData?.candidates) && electionData.candidates.length > 0 ? (
                        <div className="fc-election-ballot">
                          {electionData.candidates.map((cand) => {
                            const isMyVote = Number(electionData.myVoteCandidateId) === Number(cand.userId);
                            return (
                              <div key={cand.userId} className={`fc-election-row${isMyVote ? ' is-voted' : ''}`}>
                                <div className="fc-election-candidate">
                                  <strong>{cand.name}</strong>
                                  <span>
                                    {getLocalizedFactionRoleTitle(myCulture.id, cand.role)} · {cand.votes} {cand.votes === 1 ? t`vote` : t`votes`}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className={`faction-btn sm${isMyVote ? ' primary' : ''}`}
                                  disabled={electionBusy || isMyVote}
                                  onClick={() => handleCastElectionVote(cand.userId)}
                                >
                                  {isMyVote ? t`Voted` : t`Vote`}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="faction-empty">{t`No eligible candidates yet.`}</p>
                      )}
                    </section>
                  )}
                </div>

                <button
                  type="button"
                  className={`faction-leave-btn${confirmLeave ? ' confirm' : ''}`}
                  onClick={handleLeaveFaction}
                  disabled={submitting}
                >
                  {confirmLeave ? t`Confirm` : t`Leave`}
                </button>
        </div>
      );
    }

    if (!isDedicatedDiplomacyPage && effectiveSubTab === 'members') {
      return (
        <div key="subpanel-members" className="faction-subpanel">
                {memberStatsError && (
                  <p className="errormessage" role="alert">
                    {t`Member pixel statistics could not be loaded:`} {memberStatsError}
                  </p>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <h3 style={{ margin: 0 }}>{t`Members`} ({safeMembersList.length || memberCount})</h3>
                  {canManageRanks && (
                    <span style={{ fontSize: '0.8rem', color: 'var(--caption-txt-color, #6b7280)' }}>
                      {t`Click a member to manage role & permissions`}
                    </span>
                  )}
                </div>
                {safeMembersList.length > 0 ? (
                  <table className="faction-subpanel-table">
                    <thead>
                      <tr>
                        <th>{t`Member`}</th>
                        <th>{t`Role`}</th>
                        <th>{t`Total Pixels`}</th>
                        <th>{t`Today`}</th>
                        <th>{t`Tax`}</th>
                        {(canManageRanks || canManageMembers) && <th>{t`Action`}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {safeMembersList.map((member) => {
                        const memberAvatar = resolveAvatarUrl(member.avatar);
                        const isOwnerRole = member.role === 'owner'
                          || Number(member.id) === Number(myFactionDetails?.ownerId);
                        const isSelf = Number(member.id) === Number(currentUserId);
                        const canEditThisMember = canManageRanks && !isOwnerRole && !isSelf;
                        const canKickThisMember = canManageMembers && evaluateFactionKick({
                          actorUserId: currentUserId,
                          targetUserId: member.id,
                          factionOwnerId: myFactionDetails?.ownerId,
                          actorRole: myFactionDetails?.role,
                          actorPermissions: myFactionDetails?.permissions,
                          targetRole: member.role,
                        }).ok;
                        const isExempt = Boolean(member.taxExempt);
                        const canToggleTax = isOwner || myFactionDetails?.role === 'leader' || canManageMembers;
                        const isConfirmingKick = confirmKickUserId === Number(member.id);
                        return (
                          <tr
                            key={member.id}
                          >
                            <td>
                              <div className="faction-member-row">
                                {memberAvatar ? (
                                  <img src={memberAvatar} className="faction-member-avatar" alt="" />
                                ) : (
                                  <div className="faction-member-avatar faction-home-avatar-placeholder" />
                                )}
                                {canEditThisMember ? (
                                  <button
                                    type="button"
                                    className="faction-member-name-button"
                                    onClick={() => openMemberPermissionsModal(member)}
                                    title={t`Manage this member's role and permissions`}
                                  >
                                    {member.name || member.username}
                                  </button>
                                ) : (
                                  <span>{member.name || member.username}</span>
                                )}
                              </div>
                            </td>
                            <td>
                              <span className={`faction-role-pill ${member.role || 'member'}`}>
                                {getLocalizedFactionRoleTitle(myCulture.id, member.role)}
                              </span>
                            </td>
                            <td>{member.total === undefined ? '—' : formatPixels(member.total)}</td>
                            <td>{member.today === undefined ? '—' : formatPixels(member.today)}</td>
                            <td>
                              {canToggleTax ? (
                                <label className="faction-tax-exempt-toggle">
                                  <input
                                    type="checkbox"
                                    checked={isExempt}
                                    onChange={(e) => handleToggleMemberTaxExempt(member, e.currentTarget.checked)}
                                  />
                                  <span>{isExempt ? t`Exempt` : t`Taxed`}</span>
                                </label>
                              ) : (
                                <span>{isExempt ? t`Exempt` : t`Taxed`}</span>
                              )}
                            </td>
                            {(canManageRanks || canManageMembers) && (
                              <td>
                                {canEditThisMember || canKickThisMember ? (
                                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    {canEditThisMember && (
                                      <button
                                        type="button"
                                        className="faction-btn sm"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openMemberPermissionsModal(member);
                                        }}
                                      >
                                        {t`Manage`}
                                      </button>
                                    )}
                                    {canKickThisMember && (
                                      <button
                                        type="button"
                                        className="faction-btn sm danger"
                                        disabled={savingMemberPerms}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleKickMember(member);
                                        }}
                                      >
                                        {isConfirmingKick ? t`Confirm Kick` : t`Kick`}
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ fontSize: '0.75rem', color: '#9ca3af' }}>—</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="faction-empty">{t`Loading...`}</p>
                )}
        </div>
      );
    }

    if (!isDedicatedDiplomacyPage && effectiveSubTab === 'notifications' && canManageApplications) {
      return (
        <div key="subpanel-notifications" className="faction-subpanel">
                <h3>{t`Join Applications`}</h3>
                {loadingApplications ? (
                  <p className="faction-empty">{t`Loading...`}</p>
                ) : safeApplicationsList.length ? (
                  <div className="faction-applications-list">
                    {safeApplicationsList.map((application) => (
                      <article
                        className="faction-application"
                        key={application.id}
                      >
                        <div>
                          <strong>
                            {application.name || application.username}
                          </strong>
                          <small>
                            {formatFactionDate(application.createdAt)}
                          </small>
                          {application.message && <p>{application.message}</p>}
                        </div>
                        <div className="faction-application-actions">
                          <button
                            type="button"
                            className="faction-btn primary"
                            disabled={applicationActionId !== null}
                            onClick={() => handleApplicationDecision(
                              application, true,
                            )}
                          >
                            {applicationActionId === application.id
                              ? t`Processing...` : t`Accept`}
                          </button>
                          <button
                            type="button"
                            className="faction-btn danger"
                            disabled={applicationActionId !== null}
                            onClick={() => handleApplicationDecision(
                              application, false,
                            )}
                          >
                            {t`Reject`}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="faction-empty">
                    {t`There are no pending join applications.`}
                  </p>
                )}
        </div>
      );
    }

    if (!isDedicatedDiplomacyPage && effectiveSubTab === 'stats') {
      return (
        <div key="subpanel-stats" className="faction-subpanel">
                <h3>{t`Faction Statistics`}</h3>
                {bannerUrl && (
                  <img
                    className="faction-stats-banner"
                    src={bannerUrl}
                    alt={t`${factionTitle} banner`}
                  />
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginTop: '12px' }}>
                  <div className="faction-nap-warning" style={{ textAlign: 'center' }}>
                    <h4>{t`Total Pixels`}</h4>
                    <p style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{Number(totalPixelsCount || 0).toLocaleString()}</p>
                  </div>
                  <div className="faction-nap-warning" style={{ textAlign: 'center' }}>
                    <h4>{t`Pixels Today`}</h4>
                    <p style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{Number(todayPixelsCount || 0).toLocaleString()}</p>
                  </div>
                  <div className="faction-nap-warning" style={{ textAlign: 'center' }}>
                    <h4>{t`Members`}</h4>
                    <p style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{memberCount}</p>
                  </div>
                </div>
        </div>
      );
    }

    if (!isDedicatedDiplomacyPage && effectiveSubTab === 'templates') {
      return (
        <div key="subpanel-templates" className="faction-subpanel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                  <h3 style={{ margin: 0 }}>{t`Faction Templates`}</h3>
                  {canManageTemplates && (
                    <button
                      type="button"
                      className="faction-btn primary"
                      onClick={() => {
                        setTemplateX(activeTemplate?.x || 0);
                        setTemplateY(activeTemplate?.y || 0);
                        setTemplateCanvasId(activeTemplate?.canvasId || 0);
                        setShowUploadTemplateModal(true);
                      }}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z" />
                      </svg>
                      {t`Set Template`}
                    </button>
                  )}
                </div>
                {activeTemplate ? (
                  <div className="faction-home-card" style={{ marginTop: '12px', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                    <p>
                      <strong>{t`Active Template`}:</strong> {t`Canvas`} {activeTemplate.canvasId}, X: {activeTemplate.x}, Y: {activeTemplate.y}
                    </p>
                    {activeTemplate.templateUrl && (
                      <img
                        src={cdn`${activeTemplate.templateUrl}`}
                        alt={t`Template`}
                        style={{ maxWidth: '300px', maxHeight: '200px', objectFit: 'contain', margin: '10px 0', borderRadius: '8px', border: '1px solid #eee' }}
                      />
                    )}

                    <div style={{ margin: '14px 0 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="faction-btn primary"
                        style={{ padding: '8px 22px', fontSize: '0.95rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                        disabled={installingTemplate}
                        onClick={handleInstallToMyTemplates}
                      >
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                          <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                        </svg>
                        {installingTemplate
                          ? t`Installing...`
                          : isTemplateInstalled
                            ? t`Update in My Templates`
                            : t`Install to My Templates`}
                      </button>
                      {installSuccessMessage && (
                        <span style={{ color: '#16a34a', fontSize: '0.85rem', fontWeight: 600 }}>
                          {installSuccessMessage}
                        </span>
                      )}
                      <small style={{ color: 'var(--caption-txt-color, #6b7280)', fontSize: '0.8rem' }}>
                        {t`Adds this template to your personal game overlay`} ({t`Canvas`} {activeTemplate.canvasId}, X: {activeTemplate.x}, Y: {activeTemplate.y})
                      </small>
                    </div>

                    {canManageTemplates && (
                      <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                        <button
                          type="button"
                          className="faction-btn"
                          onClick={() => {
                            setTemplateX(activeTemplate?.x || 0);
                            setTemplateY(activeTemplate?.y || 0);
                            setTemplateCanvasId(activeTemplate?.canvasId || 0);
                            setShowUploadTemplateModal(true);
                          }}
                        >
                          {t`Change Template`}
                        </button>
                        <button
                          type="button"
                          className="faction-leave-btn confirm"
                          onClick={async () => {
                            try {
                              await requestJson(`/api/factions/${myFactionDetails.id}/template`, { method: 'DELETE' });
                              loadTemplate();
                            } catch (err) {
                              setErrors([err.message]);
                            }
                          }}
                        >
                          {t`Remove Template`}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '24px 12px' }}>
                    <p className="faction-empty" style={{ margin: '0 0 16px' }}>{t`No active template for this faction.`}</p>
                    {canManageTemplates && (
                      <button
                        type="button"
                        className="faction-btn primary"
                        onClick={() => {
                          setTemplateX(0);
                          setTemplateY(0);
                          setTemplateCanvasId(0);
                          setShowUploadTemplateModal(true);
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                          <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z" />
                        </svg>
                        {t`Set Template`}
                      </button>
                    )}
                  </div>
                )}
        </div>
      );
    }

    if (!isDedicatedDiplomacyPage && effectiveSubTab === 'config' && canAccessConfigTab) {
      return (
        <div key="subpanel-config" className="faction-subpanel">
                <h3>{t`Faction Settings & Actions`}</h3>
                <div className="faction-config-grid">
                  <div className="faction-config-card">
                    <div className="faction-config-info">
                      <strong>{t`Template Management`}</strong>
                      <p>{t`Upload a new image template to establish your faction canvas territory.`}</p>
                      <span className="faction-badge">
                        {activeTemplate ? `${t`Active`}: ${t`Canvas`} ${activeTemplate.canvasId} (${activeTemplate.x}, ${activeTemplate.y})` : t`No active template`}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="faction-btn primary"
                      disabled={!canManageTemplates}
                      title={!canManageTemplates ? t`Only owner or members with template permissions can upload` : undefined}
                      onClick={() => {
                        setTemplateX(activeTemplate?.x || 0);
                        setTemplateY(activeTemplate?.y || 0);
                        setTemplateCanvasId(activeTemplate?.canvasId || 0);
                        setShowUploadTemplateModal(true);
                      }}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z" /></svg>
                      {t`Upload Template`}
                    </button>
                  </div>

                  <div className="faction-config-card">
                    <div className="faction-config-info">
                      <strong>{t`Non-Aggression Pact (NAP)`}</strong>
                      <p>{napsEnabled
                        ? t`Propose a non-aggression pact with another faction protecting defined territories.`
                        : t`This feature will be available soon.`}</p>
                      <span className="faction-badge">
                        <span className={!napsEnabled ? 'faction-badge-soon' : undefined}>
                          {napsEnabled ? `${safeNapsList.filter((n) => n && n.status === 'active').length} ${t`Active NAPs`}` : t`SOON`}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      className="faction-btn primary"
                      disabled={!napsEnabled || !canManageNaps}
                      title={!napsEnabled ? t`NAP feature is coming soon.` : (!canManageNaps ? t`Only owner or members with NAP permissions can propose NAPs` : undefined)}
                      onClick={openNewNapModal}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M18 11.2h-2.2V9c0-1.7-1.3-3-3-3H7c-1.7 0-3 1.3-3 3v6c0 1.7 1.3 3 3 3h2v2c0 1.7 1.3 3 3 3h6c1.7 0 3-1.3 3-3v-6c0-1.7-1.3-2.8-3-2.8z" /></svg>
                      {napsEnabled ? t`New NAP` : t`SOON`}
                    </button>
                  </div>

                  <div className="faction-config-card">
                    <div className="faction-config-info">
                      <strong>{t`Search Privacy`}</strong>
                      <p>{t`Control whether your faction appears in public search and list.`}</p>
                      <span className="faction-badge">
                        {myFactionDetails?.isPrivate ? t`Hidden from search` : t`Visible in search`}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="faction-btn"
                      disabled={!canEditBasicSettings}
                      onClick={handleTogglePrivacy}
                    >
                      {myFactionDetails?.isPrivate ? t`Make Public` : t`Make Hidden`}
                    </button>
                  </div>

                  <div className="faction-config-card">
                    <div className="faction-config-info">
                      <strong>{t`Membership Access`}</strong>
                      <p>{t`Allow anyone to join freely or require invitations/applications.`}</p>
                      <span className="faction-badge">
                        {myFactionDetails?.openJoin ? t`Anyone can join` : t`Invite only`}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="faction-btn"
                      disabled={!canEditBasicSettings}
                      onClick={handleToggleOpenJoin}
                    >
                      {myFactionDetails?.openJoin ? t`Set to Invite Only` : t`Allow Open Join`}
                    </button>
                  </div>

                  <div className="faction-config-card">
                    <div className="faction-config-info">
                      <strong>{t`Faction Details`}</strong>
                      <p>{t`Tag`}: [{factionTag}] | {t`Name`}: {factionTitle}</p>
                      <p className="faction-desc-preview">{descriptionText || t`No description provided.`}</p>
                    </div>
                    <button
                      type="button"
                      className="faction-btn"
                      disabled={!canEditBasicSettings}
                      onClick={() => {
                        setEditTitle(factionTitle);
                        setEditDescription(descriptionText);
                        setShowEditInfoModal(true);
                      }}
                    >
                      {t`Edit Details`}
                    </button>
                  </div>

                  <div className="faction-config-card faction-economy-config-card">
                    <div className="faction-config-info">
                      <strong>{t`Faction Treasury & Tax Policy`}</strong>
                      <div className="faction-economy-summary">
                        <div className="faction-economy-stat">
                          <span className="faction-economy-stat-label">{t`Treasury Balance`}:</span>
                          <strong className="faction-economy-stat-value">
                            {Number(factionEconomy?.faction?.balance ?? myFactionDetails?.treasuryBalance ?? 0).toLocaleString()} {t`coins`}
                          </strong>
                        </div>
                        <div className="faction-economy-stat">
                          <span className="faction-economy-stat-label">{t`Income Tax`}:</span>
                          <strong className="faction-economy-stat-value">{currentIncomeTax}%</strong>
                          <span className="faction-economy-stat-meta">({t`max`} {effectiveMaxTax}% · {effectiveRankTitle})</span>
                        </div>
                        <div className="faction-economy-stat">
                          <span className="faction-economy-stat-label">{t`Wealth Tax`}:</span>
                          <strong className="faction-economy-stat-value">{currentWealthTax}%</strong>
                          <span className="faction-economy-stat-meta">({t`max`} {effectiveMaxWealthTax}%)</span>
                        </div>
                      </div>
                      {isCommuneGov ? (
                        <p className="faction-economy-hint" role="note">
                          <strong>{t`Commune Government:`}</strong>{' '}
                          {t`Communes cannot collect income or wealth taxes (0% tax enforced).`}
                        </p>
                      ) : (
                        <p className="faction-economy-hint">
                          {t`Higher faction tiers unlock higher income tax caps (3% Chiefdom → 10% Princedom → 20% Empire). Socialism adds +3% tax capacity and Democracy adds +1%. Only the Faction Leader can withdraw up to 10% of the treasury once per day.`}
                        </p>
                      )}
                      {!leadershipTransferCheck.allowed && (
                        <p className="faction-economy-hint" role="note">
                          <strong>{t`Tyranny Government:`}</strong>{' '}
                          {t`Leadership is permanently bound to the founding ruler and cannot be transferred.`}
                        </p>
                      )}
                      {economyNotice && <p className="faction-economy-notice" role="status">{economyNotice}</p>}
                      {(tributesReceiving.length > 0 || tributesPaying.length > 0) && (
                        <div className="faction-tribute-summary">
                          {tributesReceiving.map((tr) => (
                            <div key={`in-${tr.id}`} className="faction-tribute-item incoming">
                              +{tr.dailyAmount} {t`coins/day tribute from`} [{tr.tag}] {tr.name}
                            </div>
                          ))}
                          {tributesPaying.map((tr) => (
                            <div key={`out-${tr.id}`} className="faction-tribute-item outgoing">
                              −{tr.dailyAmount} {t`coins/day tribute to`} [{tr.tag}] {tr.name}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="faction-economy-controls">
                      {canEditTaxPolicy && !isCommuneGov && (
                        <form className="faction-economy-inline-form" onSubmit={handleSaveTaxRate}>
                          <label>
                            <span>{t`Income Tax %`} (0–{effectiveMaxTax})</span>
                            <input
                              type="number"
                              min="0"
                              max={String(effectiveMaxTax)}
                              step="0.5"
                              value={taxRateDraft}
                              onInput={(e) => setTaxRateDraft(e.currentTarget.value)}
                            />
                          </label>
                          <label>
                            <span>{t`Wealth Tax %`} (0–{effectiveMaxWealthTax})</span>
                            <input
                              type="number"
                              min="0"
                              max={String(effectiveMaxWealthTax)}
                              step="0.25"
                              value={wealthTaxRateDraft}
                              onInput={(e) => setWealthTaxRateDraft(e.currentTarget.value)}
                            />
                          </label>
                          <button type="submit" className="faction-btn primary sm" disabled={economyBusy}>
                            {t`Save Taxes`}
                          </button>
                        </form>
                      )}
                      <form className="faction-economy-inline-form" onSubmit={handleDonateToFaction}>
                        <label>
                          <span>{t`Donate Coins`}</span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={donateDraft}
                            onInput={(e) => setDonateDraft(e.currentTarget.value)}
                          />
                        </label>
                        <button type="submit" className="faction-btn sm" disabled={economyBusy}>
                          {t`Donate`}
                        </button>
                      </form>
                      {isLeader && (
                        <button
                          type="button"
                          className="faction-btn sm"
                          disabled={economyBusy || !factionEconomy?.faction?.canSeizeToday}
                          title={factionEconomy?.faction?.seizeReason || t`Withdraw up to 10% of treasury once per day`}
                          onClick={handleSeizeFactionTreasury}
                        >
                          {factionEconomy?.faction?.canSeizeToday
                            ? `${t`Withdraw 10% Daily`} (+${factionEconomy.faction.seizeAmount})`
                            : t`Daily 10% Withdrawal Unavailable`}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="faction-config-card faction-music-config-card">
                    <MusicBroadcastPanel
                      scope="faction"
                      scopeId={myFactionDetails?.id}
                      isLeader={isLeader}
                    />
                  </div>

                  {isOwner && (
                    <div className="faction-config-card faction-config-card-danger">
                      <div className="faction-config-info">
                        <strong>{t`Disband Faction`}</strong>
                        <p>{t`Permanently delete your faction, channels, templates, and pacts. This action cannot be undone.`}</p>
                        <span className="faction-badge faction-badge-danger">
                          {t`Owner Only`}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="faction-btn danger"
                        onClick={() => {
                          setDisbandConfirmName('');
                          setDisbandError('');
                          setShowDisbandModal(true);
                        }}
                      >
                        {t`Delete Faction`}
                      </button>
                    </div>
                  )}
                </div>
        </div>
      );
    }

    if (showDiplomacyHub) {
      return (
        <div key="subpanel-diplomacy" className="faction-diplomacy-hub">
          {diplomacySubtabsNav}

          {effectiveDiplomacyTab === 'wars' && (
            warsStatusLoaded && !warsEnabled ? (
              <div key="diplomacy-wars-soon" className="faction-nap-warning" role="status" style={{ textAlign: 'center', padding: '24px' }}>
                <strong className="faction-badge faction-badge-soon">{t`SOON`}</strong>
                <p>{t`Wars are currently disabled on this server.`}</p>
              </div>
            ) : (
              <div key="diplomacy-wars">
                <FactionSystemTab
                  faction={myFactionDetails}
                  tab="diplomacy"
                  diplomacySection="wars"
                />
              </div>
            )
          )}

          {effectiveDiplomacyTab === 'alliances' && (
            <div key="diplomacy-alliances">
              <FactionSystemTab
                faction={myFactionDetails}
                tab="alliances"
              />
            </div>
          )}

          {effectiveDiplomacyTab === 'naps' && (
            <div key="diplomacy-naps" className="faction-subpanel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                  <h3 style={{ margin: 0 }}>{t`Non-Aggression Pacts (NAPs)`}</h3>
                  {canManageNaps && (
                    <button
                      type="button"
                      className="faction-btn primary"
                      disabled={!napsEnabled}
                      title={!napsEnabled ? t`NAP feature is coming soon.` : undefined}
                      onClick={openNewNapModal}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                      </svg>
                      {napsEnabled ? t`New NAP Proposal` : t`SOON`}
                    </button>
                  )}
                </div>

                {!napsEnabled ? (
                  <div className="faction-nap-warning" role="status" style={{ textAlign: 'center', padding: '24px' }}>
                    <strong className="faction-badge faction-badge-soon">{t`SOON`}</strong>
                    <p>{t`NAP functionality is temporarily unavailable and will be added soon.`}</p>
                  </div>
                ) : safeNapsList.length > 0 ? (
                  <div style={{ display: 'grid', gap: '14px', marginTop: '12px' }}>
                    {safeNapsList.map((nap) => {
                      const isPending = nap.status === 'pending';
                      const isIncoming = Boolean(nap.incoming);
                      const isOutgoing = isPending && !isIncoming;
                      const myBreakApproval = nap.incoming
                        ? nap.breakBApproved : nap.breakAApproved;
                      const otherBreakApproval = nap.incoming
                        ? nap.breakAApproved : nap.breakBApproved;
                      const otherAvatar = resolveAvatarUrl(nap.otherFaction?.flagUrl);

                      return (
                        <div
                          key={nap.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                            padding: '16px',
                            background: 'var(--control-bg, #f9fafb)',
                            border: '1px solid var(--border-seperator-color, #e5e7eb)',
                            borderRadius: '12px',
                            boxShadow: '0 2px 5px rgba(0,0,0,0.03)',
                          }}
                        >
                          {/* Header: Faction details & Status Badge */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                              {otherAvatar ? (
                                <img
                                  src={otherAvatar}
                                  alt=""
                                  style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #d1d5db' }}
                                />
                              ) : (
                                <div
                                  className="faction-home-avatar-placeholder"
                                  style={{
                                    width: '40px',
                                    height: '40px',
                                    borderRadius: '50%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    background: '#3b82f6',
                                    color: '#fff',
                                    fontWeight: 'bold',
                                    fontSize: '0.85rem',
                                  }}
                                >
                                  {nap.otherFaction?.tag || 'NAP'}
                                </div>
                              )}
                              <div>
                                <div style={{ fontSize: '1.05rem', fontWeight: 'bold', color: 'var(--control-txt-color, #111827)' }}>
                                  [{nap.otherFaction?.tag}] {nap.otherFaction?.name}
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--caption-txt-color, #6b7280)' }}>
                                  {t`Faction ID`}: #{nap.otherFaction?.id}
                                </div>
                              </div>
                            </div>

                            <div>
                              {nap.status === 'active' && (
                                <div style={{ display: 'grid', justifyItems: 'end', gap: '5px' }}>
                                  <span style={{ background: '#dcfce7', color: '#15803d', fontWeight: 600, padding: '4px 10px', borderRadius: '9999px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    ✓ {t`Active NAP`}
                                  </span>
                                  {(myBreakApproval || otherBreakApproval) && (
                                    <small>
                                      {t`Termination approvals`}: {t`your faction`} {myBreakApproval ? '✓' : '—'} / {t`other faction`} {otherBreakApproval ? '✓' : '—'}
                                    </small>
                                  )}
                                </div>
                              )}
                              {isIncoming && isPending && (
                                <span style={{ background: '#fef3c7', color: '#b45309', fontWeight: 600, padding: '4px 10px', borderRadius: '9999px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  📩 {t`Incoming Proposal — Awaiting Your Approval`}
                                </span>
                              )}
                              {isOutgoing && (
                                <span style={{ background: '#e0e7ff', color: '#4338ca', fontWeight: 600, padding: '4px 10px', borderRadius: '9999px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  📤 {t`Sent — Awaiting Target Faction Approval`}
                                </span>
                              )}
                              {nap.status === 'rejected' && (
                                <span style={{ background: '#fee2e2', color: '#b91c1c', fontWeight: 600, padding: '4px 10px', borderRadius: '9999px', fontSize: '0.8rem' }}>
                                  ✕ {t`Denied`}
                                </span>
                              )}
                              {nap.status === 'broken' && (
                                <span style={{ background: '#fee2e2', color: '#b91c1c', fontWeight: 600, padding: '4px 10px', borderRadius: '9999px', fontSize: '0.8rem' }}>
                                  {t`Terminated`}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Middle Info: Dates and Territory */}
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                              gap: '12px',
                              padding: '12px 14px',
                              background: 'var(--window-bg, #ffffff)',
                              borderRadius: '8px',
                              border: '1px solid var(--border-seperator-color, #f3f4f6)',
                              fontSize: '0.85rem',
                            }}
                          >
                            <div>
                              <span style={{ color: 'var(--caption-txt-color, #6b7280)', display: 'block', fontSize: '0.78rem', marginBottom: '2px' }}>
                                {t`Validity Period`}
                              </span>
                              <strong>
                                {nap.startDate ? `${formatDateOnly(nap.startDate)} — ${formatDateOnly(nap.endDate)}` : t`Indefinite duration`}
                              </strong>
                            </div>

                            <div>
                              <span style={{ color: 'var(--caption-txt-color, #6b7280)', display: 'block', fontSize: '0.78rem', marginBottom: '2px' }}>
                                {t`Protected Territory`}
                              </span>
                              {nap.territory ? (
                                <strong style={{ color: '#2563eb' }}>
                                  {[
                                    nap.territory.proposerZone || nap.territory.myTerritory,
                                    nap.territory.targetZone || nap.territory.targetTerritory,
                                    nap.territory.ceaseActivityZone,
                                  ].filter((area) => area && area.x1 !== undefined)
                                    .map((area) => `#${area.canvasId ?? nap.territory.canvasId ?? 0} [${area.x1}, ${area.y1}]–[${area.x2}, ${area.y2}]`).join(' / ')
                                    || (nap.territory.x1 !== undefined
                                      ? `#${nap.territory.canvasId ?? 0} [${nap.territory.x1}, ${nap.territory.y1}]–[${nap.territory.x2}, ${nap.territory.y2}]`
                                      : `${t`Canvas`} #${nap.territory.canvasId ?? 0}`)}
                                  {nap.territory.mode === 'template_mask' && nap.territory.pixelCount
                                    ? ` · ${t`Template Mask`} (${nap.territory.pixelCount.toLocaleString()} px)`
                                    : nap.territory.polygon?.length
                                      ? ` · ${nap.territory.mode || 'polygon'} (${nap.territory.polygon.length} pts)`
                                      : ''}
                                </strong>
                              ) : (
                                <span style={{ color: 'var(--caption-txt-color, #6b7280)' }}>
                                  {t`Full active template territory`}
                                </span>
                              )}
                            </div>

                            <div>
                              <span style={{ color: 'var(--caption-txt-color, #6b7280)', display: 'block', fontSize: '0.78rem', marginBottom: '2px' }}>
                                {t`Date Created`}
                              </span>
                              <span>{formatFactionDate(nap.createdAt)}</span>
                            </div>
                          </div>

                          {Array.isArray(nap.terms) && nap.terms.length > 0 && (
                            <ul className="faction-treaty-terms">
                              {nap.terms.map((term, termIdx) => (
                                <li key={`${nap.id}-clause-${termIdx}`}>
                                  <strong>{typeof term === 'string' ? t`Clause` : term.type}</strong>
                                  {': '}{formatTreatyTermSummary(term)}
                                  {term?.forcesCoalitionDissolution && (
                                    <span className="treaty-term-warning-badge">
                                      {t`Forces Coalition Dissolution`}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                          {/* Bottom Actions: View + Accept | Denied | Terminate */}
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="faction-nap-view-btn"
                              onClick={() => setInspectingNap(nap)}
                            >
                              {t`View`}
                            </button>
                            {canManageNaps && isIncoming && isPending && (
                              <>
                                <button
                                  type="button"
                                  className="faction-btn primary sm"
                                  onClick={async () => {
                                    try {
                                      await requestJson(`/api/factions/naps/${nap.id}/approve`, { method: 'POST', body: '{}' });
                                      window.dispatchEvent(new Event('factionnapupdate'));
                                      loadNaps();
                                    } catch (err) {
                                      setErrors([err.message]);
                                    }
                                  }}
                                >
                                  {t`Accept & Enact`}
                                </button>
                                <button
                                  type="button"
                                  className="faction-btn danger sm"
                                  onClick={async () => {
                                    try {
                                      await requestJson(`/api/factions/naps/${nap.id}/reject`, { method: 'POST', body: '{}' });
                                      window.dispatchEvent(new Event('factionnapupdate'));
                                      loadNaps();
                                    } catch (err) {
                                      setErrors([err.message]);
                                    }
                                  }}
                                >
                                  {t`Reject`}
                                </button>
                              </>
                            )}
                            {canManageNaps && isOutgoing && (
                              <button
                                type="button"
                                className="faction-btn danger sm"
                                onClick={async () => {
                                  if (!window.confirm(t`Cancel this pending NAP proposal?`)) return;
                                  try {
                                    await requestJson(`/api/factions/${myFactionDetails.id}/naps/${nap.id}`, {
                                      method: 'DELETE',
                                    });
                                    window.dispatchEvent(new Event('factionnapupdate'));
                                    loadNaps();
                                  } catch (err) {
                                    setErrors([err.message]);
                                  }
                                }}
                              >
                                {t`Cancel Proposal`}
                              </button>
                            )}

                            {canManageNaps && nap.status === 'active' && (
                              <button
                                type="button"
                                className="faction-btn danger sm"
                                disabled={myBreakApproval}
                                onClick={async () => {
                                  const message = otherBreakApproval
                                    ? `The other faction has approved ending the NAP with [${nap.otherFaction?.tag}]. Approve termination?`
                                    : `Request termination of the NAP with [${nap.otherFaction?.tag}]? The other faction must also approve.`;
                                  if (!window.confirm(message)) return;
                                  try {
                                    await requestJson(`/api/factions/${myFactionDetails.id}/naps/${nap.id}`, {
                                      method: 'DELETE',
                                    });
                                    window.dispatchEvent(new Event('factionnapupdate'));
                                    loadNaps();
                                  } catch (err) {
                                    setErrors([err.message]);
                                  }
                                }}
                              >
                                {myBreakApproval
                                  ? t`Awaiting Other Faction`
                                  : otherBreakApproval ? t`Approve Termination` : t`Request Termination`}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '28px 12px' }}>
                    <p className="faction-empty" style={{ margin: '0 0 16px' }}>
                      {t`No active or incoming non-aggression pacts.`}
                    </p>
                    {canManageNaps && (
                      <button
                        type="button"
                        className="faction-btn primary"
                        onClick={openNewNapModal}
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                          <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                        </svg>
                        {t`Propose New NAP`}
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  const renderModals = () => (
    <>
            {showUploadTemplateModal && renderModalPortal(
              <div className="faction-modal-overlay" onClick={() => setShowUploadTemplateModal(false)}>
                <div className="faction-modal-window" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="faction-modal-close" onClick={() => setShowUploadTemplateModal(false)}>✕</button>
                  <h3>{t`Upload Faction Template`}</h3>
                  <form onSubmit={handleTemplateUploadSubmit}>
                    <div className="faction-modal-field">
                      <label>{t`Template Image (.png, .webp, .jpeg)`}</label>
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg"
                        required
                        onChange={(e) => setTemplateFile(e.target.files?.[0] || null)}
                      />
                    </div>
                    <div className="faction-modal-field">
                      <label>{t`Target Canvas`}</label>
                      <select value={templateCanvasId} onChange={(e) => setTemplateCanvasId(Number(e.target.value))}>
                        <option value={0}>{t`Canvas 0 (Earth)`}</option>
                        <option value={1}>{t`Canvas 1 (Moon)`}</option>
                        <option value={2}>{t`Canvas 2 (135M)`}</option>
                        <option value={7}>{t`Canvas 7 (3D)`}</option>
                      </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div className="faction-modal-field">
                        <label>{t`Origin X`}</label>
                        <input
                          type="number"
                          value={templateX}
                          required
                          onChange={(e) => setTemplateX(Number(e.target.value))}
                        />
                      </div>
                      <div className="faction-modal-field">
                        <label>{t`Origin Y`}</label>
                        <input
                          type="number"
                          value={templateY}
                          required
                          onChange={(e) => setTemplateY(Number(e.target.value))}
                        />
                      </div>
                    </div>
                    <div className="faction-modal-field" style={{ marginTop: '4px' }}>
                      <button
                        type="button"
                        className="faction-btn template-place-btn"
                        style={{ width: '100%', justifyContent: 'center' }}
                        disabled={
                          (!templateFile && !activeTemplate?.templateUrl)
                          || Number(templateCanvasId) === 7
                        }
                        title={(() => {
                          if (Number(templateCanvasId) === 7) {
                            return t`Cursor placement is available on 2D canvases`;
                          }
                          if (!templateFile && !activeTemplate?.templateUrl) {
                            return t`Select an image file first to place it with your cursor`;
                          }
                          return t`Position this template directly on the map with your cursor`;
                        })()}
                        onClick={async () => {
                          const imageSource = templateFile
                            || (activeTemplate?.templateUrl ? cdn`${activeTemplate.templateUrl}` : null);
                          if (!imageSource) return;
                          const targetId = String(templateCanvasId ?? 0);
                          const targetSize = Number(canvasesMap?.[targetId]?.size) || 65536;
                          if (String(activeCanvasId) !== targetId) {
                            dispatch(selectCanvas(targetId));
                          }
                          const hasCoords = Number.isFinite(Number(templateX))
                            && Number.isFinite(Number(templateY))
                            && (Number(templateX) !== 0 || Number(templateY) !== 0);
                          const currentView = store.getState()?.canvas?.view;
                          const startX = hasCoords ? Number(templateX) : Math.floor(currentView?.[0] || 0);
                          const startY = hasCoords ? Number(templateY) : Math.floor(currentView?.[1] || 0);
                          if (hasCoords) {
                            dispatch(setViewCoordinates([startX, startY]));
                          }
                          await startTemplatePlacement({
                            imageSource,
                            canvasId: targetId,
                            initialX: startX,
                            initialY: startY,
                            startPinned: false,
                            title: factionTemplateTitle,
                            canvasSize: targetSize,
                            onConfirm: ({ x, y }) => {
                              setTemplateX(x);
                              setTemplateY(y);
                            },
                          });
                        }}
                      >
                        {t`Place on Canvas`}
                      </button>
                    </div>
                    <div className="faction-modal-actions">
                      <button type="button" className="faction-btn" onClick={() => setShowUploadTemplateModal(false)}>
                        {t`Cancel`}
                      </button>
                      <button type="submit" className="faction-btn primary" disabled={uploadingTemplate || !templateFile}>
                        {uploadingTemplate ? t`Uploading...` : t`Upload Template`}
                      </button>
                    </div>
                  </form>
                </div>
              </div>,
            )}

            {showNewNapModal && renderModalPortal(
              <div className="faction-modal-overlay" onClick={() => setShowNewNapModal(false)}>
                <div className="faction-modal-window" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="faction-modal-close" onClick={() => setShowNewNapModal(false)}>✕</button>
                  <h3>{t`Propose Non-Aggression Pact (NAP)`}</h3>
                  {napModalError && (
                    <p className="errormessage" style={{ marginBottom: '14px' }}>
                      <span>{t`Error`}</span>:&nbsp;{napModalError}
                    </p>
                  )}
                  <form onSubmit={handleNewNapSubmit}>
                    <div className="faction-modal-field">
                      <label>{t`Your Faction`}</label>
                      <input
                        type="text"
                        readOnly
                        value={`[${factionTag}] ${factionTitle}`}
                      />
                    </div>

                    <div className="faction-modal-field faction-target-picker">
                      <label>
                        {t`Target Faction`}
                        <input
                          type="search"
                          placeholder={t`Search by faction name or tag`}
                          value={napTargetQuery}
                          onInput={(e) => {
                            setNapTargetQuery(e.currentTarget.value);
                            setNapTargetFaction(null);
                            setNapTargetTag('');
                            setTargetTemplate(null);
                            setTargetBBox(null);
                            setTargetTemplateError('');
                          }}
                        />
                      </label>
                      {napTargetMatches.length > 0 && (
                        <label style={{ marginTop: '8px' }}>
                          {t`Matching factions`}
                          <select
                            value={napTargetFaction ? String(napTargetFaction.id) : ''}
                            required
                            onChange={(e) => {
                              const chosen = napTargetMatches.find(
                                (entry) => String(entry.id) === e.currentTarget.value,
                              ) || null;
                              setNapTargetFaction(chosen);
                              setNapTargetTag(chosen ? String(chosen.tag || '').toUpperCase() : '');
                              setTargetTemplate(null);
                              setTargetBBox(null);
                              setTargetTemplateError('');
                            }}
                          >
                            <option value="">{t`Choose a faction`}</option>
                            {napTargetMatches.map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                [{entry.tag}] {entry.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {napTargetFaction && (
                        <small style={{ color: 'var(--link-color, #2563eb)', fontWeight: 600 }}>
                          {t`Selected`}: [{napTargetFaction.tag}] {napTargetFaction.name}
                        </small>
                      )}
                      {napTargetSearching && (
                        <small aria-live="polite">{t`Searching factions...`}</small>
                      )}
                      {napTargetQuery.trim().length >= 2 && !napTargetSearching && !napTargetMatches.length && !napTargetSearchError && (
                        <small>{t`No public factions match that search.`}</small>
                      )}
                      {napTargetSearchError && (
                        <span className="errormessage" role="alert">{napTargetSearchError}</span>
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div className="faction-modal-field">
                        <label>{t`Start Date`}</label>
                        <input
                          type="date"
                          value={napStartDate}
                          required
                          onChange={(e) => setNapStartDate(e.target.value)}
                        />
                      </div>
                      <div className="faction-modal-field">
                        <label>{t`End Date`}</label>
                        <input
                          type="date"
                          value={napEndDate}
                          min={napStartDate}
                          required
                          onChange={(e) => setNapEndDate(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="faction-modal-field">
                      <label>{t`Territory Selection & Auto Template Protection`}</label>
                      <TerritorySelector
                        value={advancedTerritory}
                        onChange={setAdvancedTerritory}
                        activeTemplate={activeTemplate}
                        targetTemplate={targetTemplate}
                        factionTag={factionTag}
                        targetTag={napTargetFaction?.tag || napTargetTag}
                      />
                    </div>

                    <div className="faction-modal-field">
                      {(() => {
                        const cleanTag = (napTargetFaction?.tag || napTargetTag).trim().toUpperCase();
                        const chosenId = Number(napTargetFaction?.id || 0) || null;
                        const matchedTargetPacts = (chosenId || cleanTag.length >= 2)
                          ? allAlliances.filter((pact) => (pact.members || []).some(
                              (m) => (chosenId && Number(m.factionId || m.id) === chosenId)
                                || (cleanTag && String(m.tag || '').toUpperCase() === cleanTag),
                            ))
                          : [];
                        const matchedFactionId = chosenId || matchedTargetPacts
                          .flatMap((pact) => pact.members || [])
                          .find((m) => String(m.tag || '').toUpperCase() === cleanTag)?.id || null;
                        return (
                          <TreatyTermsBuilder
                            terms={napConditions}
                            onChange={setNapConditions}
                            targetFactionId={matchedFactionId}
                            targetPacts={matchedTargetPacts}
                            proposerIdeology={myFactionDetails?.ideology}
                            proposerSubIdeology={myFactionDetails?.subIdeology}
                          />
                        );
                      })()}
                    </div>

                    <div className="faction-modal-actions">
                      <button type="button" className="faction-btn" onClick={() => setShowNewNapModal(false)}>
                        {t`Cancel`}
                      </button>
                      <button
                        type="submit"
                        className="faction-btn primary"
                        disabled={submittingNap || (!napTargetFaction && napTargetTag.trim().length < 2)}
                      >
                        {submittingNap ? t`Submitting...` : t`Submit NAP / Treaty Proposal`}
                      </button>
                    </div>
                  </form>
                </div>
              </div>,
            )}

            {inspectingNap && (
              <NapDetailsModal
                nap={inspectingNap}
                napId={inspectingNap.id}
                onClose={() => setInspectingNap(null)}
              />
            )}

            {showFullscreenTerritoryModal && activeTemplate && typeof document !== 'undefined' && createPortal(
              <div className="territory-fullscreen-overlay">
                <header className="territory-fullscreen-header">
                  <div className="territory-fullscreen-title">
                    <span>⛶</span> {t`NAP Territory Distribution & Protection`}
                  </div>

                  <div className="territory-switcher-tabs" style={{ maxWidth: '600px', margin: 0 }}>
                    <button
                      type="button"
                      className={`territory-tab-btn target ${activeTerritoryTab === 'target' ? 'active' : ''}`}
                      onClick={() => setActiveTerritoryTab('target')}
                    >
                      <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444' }} />
                      1. {t`Target Faction`} [{napTargetTag.trim() || t`TARGET`}]{targetBBox ? ' ✓' : ''}
                    </button>
                    <button
                      type="button"
                      className={`territory-tab-btn my ${activeTerritoryTab === 'my' ? 'active' : ''}`}
                      onClick={() => setActiveTerritoryTab('my')}
                    >
                      <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#3b82f6' }} />
                      2. {t`Your Faction`} [{myFactionDetails?.tag || t`YOU`}]
                      {myBBox ? ' ✓' : ''}
                    </button>
                  </div>

                  <div>
                    <button
                      type="button"
                      className="faction-btn primary"
                      onClick={() => setShowFullscreenTerritoryModal(false)}
                    >
                      ✓ {t`Apply & Return`}
                    </button>
                  </div>
                </header>

                <div className="territory-fullscreen-body">
                  {activeTerritoryTab === 'target' && !targetTemplate && (
                    <p
                      role="status"
                      style={{
                        margin: '8px 16px 0',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        background: 'rgba(245, 158, 11, 0.12)',
                        color: 'var(--main-color, #b45309)',
                      }}
                    >
                      {loadingTargetTemplate
                        ? t`Loading the target template. You can already select its territory using the displayed template.`
                        : targetTemplateError || t`Target template preview is unavailable. The selected coordinates will be checked against the target faction template when you submit.`}
                    </p>
                  )}
                  <div className="territory-top-controls">
                    <div className="territory-floating-toolbar">
                      <button
                        type="button"
                        className={`territory-tool-btn ${selectionTool === 'rect' ? 'active' : ''}`}
                        onClick={() => setSelectionTool('rect')}
                        title={t`Rectangle Tool`}
                      >
                        □
                      </button>
                      <button
                        type="button"
                        className={`territory-tool-btn ${selectionTool === 'lasso' ? 'active' : ''}`}
                        onClick={() => setSelectionTool('lasso')}
                        title={t`Lasso Tool`}
                      >
                        ⬡
                      </button>
                      <span>{t`Drag to select area`}</span>
                      <span className="territory-counter-badge">{getCounterBadgeText()}</span>
                      <span className="territory-help-text">{t`Double-click to apply | Right-click to cancel`}</span>
                    </div>
                  </div>

                  <div className="territory-fullscreen-canvas-box">
                    <canvas
                      ref={lassoCanvasRef}
                      className="lasso-canvas"
                      style={{
                        maxHeight: '75vh',
                        maxWidth: '94vw',
                        cursor: 'crosshair',
                        boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                        imageRendering: 'pixelated',
                      }}
                      onMouseDown={handleCanvasMouseDown}
                      onMouseMove={handleCanvasMouseMove}
                      onMouseUp={handleCanvasMouseUp}
                      onTouchStart={handleCanvasMouseDown}
                      onTouchMove={handleCanvasMouseMove}
                      onTouchEnd={handleCanvasMouseUp}
                      onDoubleClick={handleSelectFullTemplateForCurrentTab}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        handleClearCurrentTab();
                      }}
                    />
                  </div>
                </div>

                <footer className="territory-fullscreen-footer">
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button type="button" className="faction-btn" onClick={handleSelectFullTemplateForCurrentTab}>
                      {t`Select Entire Template for`} {activeTerritoryTab === 'target' ? t`Target` : t`Your Faction`}
                    </button>
                    <button type="button" className="faction-btn" onClick={handleClearCurrentTab}>
                      {t`Clear`} {activeTerritoryTab === 'target' ? t`Target` : t`Your`} {t`Selection`}
                    </button>
                    <button type="button" className="faction-btn" onClick={handleClearBoth}>
                      {t`Reset Both`}
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '16px', fontSize: '0.85rem' }}>
                    <span style={{ color: '#f87171' }}>
                      <strong>{t`Target`} [{napTargetTag.trim() || t`TARGET`}]:</strong>{' '}
                      {targetBBox
                        ? `[${targetBBox.x1}, ${targetBBox.y1}] to [${targetBBox.x2}, ${targetBBox.y2}] (${targetBBox.x2 - targetBBox.x1 + 1}×${targetBBox.y2 - targetBBox.y1 + 1} px)`
                        : t`Full template`}
                    </span>
                    <span style={{ color: '#60a5fa' }}>
                      <strong>{t`Your Faction`} [{myFactionDetails?.tag || t`YOU`}]:</strong>{' '}
                      {myBBox
                        ? `[${myBBox.x1}, ${myBBox.y1}] to [${myBBox.x2}, ${myBBox.y2}] (${myBBox.x2 - myBBox.x1 + 1}×${myBBox.y2 - myBBox.y1 + 1} px)`
                        : t`Full template`}
                    </span>
                  </div>

                  <div>
                    <button
                      type="button"
                      className="faction-btn primary"
                      onClick={() => setShowFullscreenTerritoryModal(false)}
                    >
                      ✓ {t`Save & Return`}
                    </button>
                  </div>
                </footer>
              </div>,
              document.body,
            )}

            {showEditInfoModal && renderModalPortal(
              <div className="faction-modal-overlay" onClick={() => setShowEditInfoModal(false)}>
                <div className="faction-modal-window" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="faction-modal-close" onClick={() => setShowEditInfoModal(false)}>✕</button>
                  <h3>{t`Edit Faction Details`}</h3>
                  <form onSubmit={handleSaveDetails}>
                    <div className="faction-modal-field">
                      <label>{t`Faction Title / Name`}</label>
                      <input
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                    </div>
                    <div className="faction-modal-field">
                      <label>{t`Description`}</label>
                      <textarea
                        rows={4}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                      />
                    </div>
                    <div className="faction-modal-actions">
                      <button type="button" className="faction-btn" onClick={() => setShowEditInfoModal(false)}>
                        {t`Cancel`}
                      </button>
                      <button type="submit" className="faction-btn primary" disabled={savingDetails}>
                        {savingDetails ? t`Saving...` : t`Save Changes`}
                      </button>
                    </div>
                  </form>
                </div>
              </div>,
            )}

            {showDisbandModal && renderModalPortal(
              <div className="faction-modal-overlay" onClick={() => setShowDisbandModal(false)}>
                <div className="faction-modal-window" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="faction-modal-close" onClick={() => setShowDisbandModal(false)}>✕</button>
                  <h3 className="faction-danger-text">{t`Disband Faction`}</h3>

                  {disbandError && (
                    <p className="errormessage" style={{ marginBottom: '14px' }}>
                      <span>{t`Error`}</span>:&nbsp;{disbandError}
                    </p>
                  )}

                  <p style={{ fontSize: '0.9rem', lineHeight: '1.5', margin: '0 0 14px' }}>
                    {t`This will`} <strong>{t`permanently delete`}</strong> {t`the faction`}{' '}
                    <span className="faction-danger-text" style={{ fontWeight: 600 }}>[{factionTag}] {factionTitle}</span>,
                    {t`including all member associations, channel messages, uploaded templates, and non-aggression pacts.`}
                  </p>

                  <form onSubmit={handleDisbandFaction}>
                    <div className="faction-modal-field">
                      <label>
                        {t`To confirm, type your faction name`}: <strong>{factionTitle}</strong>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={factionTitle}
                        value={disbandConfirmName}
                        onChange={(e) => setDisbandConfirmName(e.target.value)}
                      />
                    </div>

                    <div className="faction-modal-actions">
                      <button type="button" className="faction-btn" onClick={() => setShowDisbandModal(false)}>
                        {t`Cancel`}
                      </button>
                      <button
                        type="submit"
                        className="faction-btn danger"
                        disabled={disbanding || disbandConfirmName.trim() !== factionTitle}
                      >
                        {disbanding ? t`Disbanding...` : t`Permanently Delete Faction`}
                      </button>
                    </div>
                  </form>
                </div>
              </div>,
            )}

            {showMemberModal && selectedMember && renderModalPortal(
              <div className="faction-modal-overlay" onClick={() => setShowMemberModal(false)}>
                <div className="faction-modal-window" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="faction-modal-close" onClick={() => setShowMemberModal(false)}>✕</button>
                  <h3>{t`Manage Member Permissions`}</h3>

                  {memberModalError && (
                    <p className="errormessage" style={{ marginBottom: '14px' }}>
                      <span>{t`Error`}</span>:&nbsp;{memberModalError}
                    </p>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', padding: '10px', background: 'var(--control-bg, #f9fafb)', borderRadius: '8px' }}>
                    {resolveAvatarUrl(selectedMember.avatar) ? (
                      <img src={resolveAvatarUrl(selectedMember.avatar)} className="faction-member-avatar" alt="" style={{ width: '40px', height: '40px' }} />
                    ) : (
                      <div className="faction-member-avatar faction-home-avatar-placeholder" style={{ width: '40px', height: '40px' }} />
                    )}
                    <div>
                      <strong style={{ fontSize: '1rem', display: 'block' }}>{selectedMember.name || selectedMember.username}</strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--caption-txt-color, #6b7280)' }}>
                        {t`Current Role`}: {getLocalizedFactionRoleTitle(myCulture.id, selectedMember.role)}
                      </span>
                    </div>
                  </div>

                  <form onSubmit={handleSaveMemberPermissions}>
                    <div className="faction-modal-field">
                      <label>{t`Role / Rank`}</label>
                      <select
                        value={memberRole}
                        onChange={(e) => handleRoleChange(e.target.value)}
                      >
                        <option value="member">{getLocalizedFactionRoleTitle(myCulture.id, 'member')} ({t`Member`})</option>
                        <option value="officer">{getLocalizedFactionRoleTitle(myCulture.id, 'officer')} ({t`Officer`})</option>
                        <option value="deputy">{getLocalizedFactionRoleTitle(myCulture.id, 'deputy')} ({t`Deputy`})</option>
                        <option value="leader">{getLocalizedFactionRoleTitle(myCulture.id, 'leader')} ({t`Leader`})</option>
                      </select>
                      <small style={{ color: 'var(--caption-txt-color, #6b7280)', fontSize: '0.78rem' }}>
                        {t`Changing role automatically updates default permission presets below.`}
                      </small>
                    </div>

                    <div className="faction-modal-field">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <label style={{ margin: 0 }}>{t`Custom Permissions`}</label>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="faction-btn sm"
                            onClick={() => {
                              const allPerms = {};
                              PERMISSION_CONFIG.forEach((p) => { allPerms[p.key] = true; });
                              setMemberPerms(allPerms);
                            }}
                          >
                            {t`Allow All`}
                          </button>
                          <button
                            type="button"
                            className="faction-btn sm"
                            onClick={() => setMemberPerms({})}
                          >
                            {t`Deny All`}
                          </button>
                        </div>
                      </div>

                      <div className="faction-perm-grid">
                        {PERMISSION_CONFIG.map((perm) => (
                          <label key={perm.key} className="faction-perm-item">
                            <input
                              type="checkbox"
                              checked={!!memberPerms[perm.key]}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setMemberPerms((prev) => ({
                                  ...prev,
                                  [perm.key]: checked,
                                }));
                              }}
                            />
                            <div className="faction-perm-text">
                              <strong>{perm.label}</strong>
                              <p>{perm.desc}</p>
                            </div>
                          </label>
                        ))}
                        <label className="faction-perm-item">
                          <input
                            type="checkbox"
                            checked={memberTaxExempt}
                            onChange={(e) => setMemberTaxExempt(e.currentTarget.checked)}
                          />
                          <div className="faction-perm-text">
                            <strong>{t`Tax-Exempt Member`}</strong>
                            <p>{t`Exempt this player from daily faction coin taxes.`}</p>
                          </div>
                        </label>
                      </div>
                    </div>

                    <div className="faction-modal-actions" style={{ justifyContent: 'space-between' }}>
                      <div>
                        {canManageMembers && evaluateFactionKick({
                          actorUserId: currentUserId,
                          targetUserId: selectedMember.id,
                          factionOwnerId: myFactionDetails?.ownerId,
                          actorRole: myFactionDetails?.role,
                          actorPermissions: myFactionDetails?.permissions,
                          targetRole: selectedMember.role,
                        }).ok && (
                          <button
                            type="button"
                            className="faction-btn danger"
                            disabled={savingMemberPerms}
                            onClick={() => handleKickMember(selectedMember)}
                          >
                            {confirmKickUserId === Number(selectedMember.id) ? t`Confirm Kick` : t`Kick Member`}
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '10px' }}>
                        <button
                          type="button"
                          className="faction-btn"
                          onClick={() => {
                            setConfirmKickUserId(null);
                            setShowMemberModal(false);
                          }}
                        >
                          {t`Cancel`}
                        </button>
                        <button type="submit" className="faction-btn primary" disabled={savingMemberPerms}>
                          {savingMemberPerms ? t`Saving...` : t`Save Permissions`}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>,
            )}
            {showIdeologyReformModal && isOwner && myFactionDetails && renderModalPortal(
              <FactionIdeologyReformModal
                faction={myFactionDetails}
                submitting={reformingIdeology}
                errorMessage={ideologyReformError}
                onConfirm={handleConfirmIdeologyReform}
                onClose={() => {
                  if (!reformingIdeology) {
                    setShowIdeologyReformModal(false);
                    setIdeologyReformError('');
                  }
                }}
              />,
            )}
    </>
  );

  const renderPageContent = () => {
    if (!isDiplomacyMode && page === 'directory') {
      return (
        <div key="page-directory">
          <FactionBrowser />
        </div>
      );
    }

    if (page === 'news') {
      return (
        <div key="page-news">
          <DiplomaticNews />
        </div>
      );
    }

    if (!isDiplomacyMode && page === 'stats') {
      return (
        <div key="page-stats">
          <FactionStatisticsView
            factionRanking={factionRanking}
            dailyFactionRanking={dailyFactionRanking}
          />
        </div>
      );
    }

    if (page === 'create') {
      return renderCreatePage();
    }

    return (
      <div key="page-faction-view">
        {canReviewNaps && napsEnabled && (
          <button type="button" className="faction-review-naps" onClick={() => setShowNapReview(true)}>{t`Review NAP proposals`}</button>
        )}

        {safeErrors.map((error) => (
          <p key={error} className="errormessage">
            <span>{t`Error`}</span>:&nbsp;{error}
          </p>
        ))}

        {myFactionDetails ? (
          <div
            key="my-faction-member"
            className="my-faction-container fc-themed-scope"
            data-faction-culture={myCulture.id}
            style={myCultureThemeStyle}
          >
            {(myFactionsList.length > 1 || (maxFactions > 1 && myFactionsList.length > 0)) && (
              <div
                className="faction-subtabs"
                role="tablist"
                aria-label={t`Your Factions`}
                style={{ marginBottom: '6px' }}
              >
                {myFactionsList.map((entry) => {
                  const isActiveEntry = Number(entry.id) === Number(myFactionDetails?.id);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="tab"
                      aria-selected={isActiveEntry}
                      className={isActiveEntry ? 'active' : ''}
                      onClick={() => setSelectedMyFactionId(Number(entry.id))}
                    >
                      {entry.tag ? `[${entry.tag}] ` : ''}{entry.name}
                    </button>
                  );
                })}
                {!isDiplomacyMode && myFactionsList.length < maxFactions && (
                  <button
                    type="button"
                    onClick={changePage('browse')}
                    title={t`Monthly VIP perk: join up to ${maxFactions} factions`}
                  >
                    + {t`Join 2nd Faction`}
                  </button>
                )}
              </div>
            )}
            {!isDedicatedDiplomacyPage && (
              <nav className="faction-subtabs">
                <button
                  type="button"
                  className={effectiveSubTab === 'home' ? 'active' : ''}
                  onClick={() => setSubTab('home')}
                >
                  {t`Home`}
                </button>
                <button
                  type="button"
                  className={effectiveSubTab === 'members' ? 'active' : ''}
                  onClick={() => setSubTab('members')}
                >
                  {t`Members`}
                </button>
                {canManageApplications && (
                  <button
                    type="button"
                    className={effectiveSubTab === 'notifications' ? 'active' : ''}
                    onClick={() => setSubTab('notifications')}
                  >
                    {t`Notifications`}
                    {safeApplicationsList.length > 0
                      ? ` (${safeApplicationsList.length})` : ''}
                  </button>
                )}
                <button
                  type="button"
                  className={effectiveSubTab === 'stats' ? 'active' : ''}
                  onClick={() => setSubTab('stats')}
                >
                  {t`Stats`}
                </button>
                <button
                  type="button"
                  className={effectiveSubTab === 'templates' ? 'active' : ''}
                  onClick={() => setSubTab('templates')}
                >
                  {t`Templates`}
                </button>
                {canAccessConfigTab && (
                  <button
                    type="button"
                    className={effectiveSubTab === 'config' ? 'active' : ''}
                    onClick={() => setSubTab('config')}
                  >
                    {t`Config`}
                  </button>
                )}
              </nav>
            )}

            <ErrorBoundary
              resetKey={`${isDedicatedDiplomacyPage ? 'diplomacy' : effectiveSubTab}:${effectiveDiplomacyTab}:${factionId}`}
            >
              {renderMyFactionPanel()}
            </ErrorBoundary>
          </div>
        ) : isDedicatedDiplomacyPage ? (
          <div key="my-faction-diplomacy-guest" className="my-faction-container">
            <div className="faction-diplomacy-hub">
              {diplomacySubtabsNav}
              {isDiplomacySubtabPublic(effectiveDiplomacyTab) ? (
                <FactionSystemTab
                  tab="alliances"
                  profile
                />
              ) : (
                <div className="faction-empty-state">
                  <p>
                    {t`You need to be a member of a faction to manage NAPs, wars, and treaties.`}
                  </p>
                  <div className="faction-empty-actions">
                    <button
                      type="button"
                      className="faction-leave-btn"
                      onClick={changePage('directory')}
                    >
                      {t`Faction List`}
                    </button>
                    <button
                      type="button"
                      className="faction-leave-btn"
                      disabled={!canCreateFaction}
                      title={!canCreateFaction ? t`Need 50,000 pixels to create` : undefined}
                      onClick={changePage('create')}
                    >
                      {t`Create Faction`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div key="my-faction-empty" className="my-faction-container faction-empty-state">
            <p>{t`You are not a member of any faction yet.`}</p>
            <div className="faction-empty-actions">
              <button
                type="button"
                className="faction-leave-btn"
                onClick={changePage('directory')}
              >
                {t`Faction List`}
              </button>
              <button
                type="button"
                className="faction-leave-btn"
                disabled={!canCreateFaction}
                title={!canCreateFaction ? t`Need 50,000 pixels to create` : undefined}
                onClick={changePage('create')}
              >
                {t`Create Faction`}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={rootClassName}>
      {showNapReview && canReviewNaps && napsEnabled ? (
        <div key="view-nap-review" className="faction-page-body">
          <button type="button" onClick={() => setShowNapReview(false)}>{t`Back`}</button>
          <ErrorBoundary resetKey="nap-review">
            <FactionSystemTab tab="napReview" />
          </ErrorBoundary>
        </div>
      ) : !fetched ? (
        <div key="view-loading" className="faction-page-body">
          <h3>{t`Loading...`}</h3>
        </div>
      ) : (
        <div key="view-main" className="faction-page-body">
          <h2 className="faction-header-title">{headerTitle}</h2>
          {factionTabs}
          <ErrorBoundary resetKey={`${page}:${effectiveSubTab}:${effectiveDiplomacyTab}:${factionId}`}>
            {renderPageContent()}
          </ErrorBoundary>
        </div>
      )}
      {myFactionDetails ? renderModals() : null}
    </div>
  );
};

export default MyFactions;

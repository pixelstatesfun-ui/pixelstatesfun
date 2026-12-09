/*
 * Multiplayer PvP European Single-Zero Roulette Window
 * - First-entry How to Play modal explaining PvP pot rules, weighted payouts,
 *   3% System Treasury commission & VIP room/daily limits.
 * - Lobby with VIP-only room creation (2-6 players) and open table browser.
 * - Live real-time SSE room table: seated players with avatars & clans,
 *   synchronized hidden-bet locking, shared Ethnic Heritage wheel spin,
 *   and continuous in-room replay.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'preact/hooks';
import { useSelector, shallowEqual } from '../../store/react-redux/index.js';
import { t } from 'ttag';

import Avatar from '../Avatar.jsx';
import EthnicRouletteWheel from '../roulette/EthnicRouletteWheel.jsx';
import {
  ROULETTE_BETTING_TIMEOUT_MS,
  ROULETTE_DAILY_LIMIT_SHOP_VIP,
  ROULETTE_DAILY_LIMIT_STANDARD,
  ROULETTE_MAX_BET,
  ROULETTE_MIN_BET,
  ROULETTE_MIN_PLAYERS,
  doesBetWin,
  getRouletteBetKey,
  getRouletteNumberColor,
  selectReadyRouletteParticipants,
} from '../../utils/rouletteRules.js';
import {
  playChipPlace,
  playRouletteLoss,
  playRouletteWin,
} from '../../utils/rouletteSound.js';
import { isDarkStyle } from '../../utils/themeStyle.js';

const HTP_STORAGE_KEY = 'pixelstates_roulette_pvp_htp_seen_v1';
const BET_PRESETS = [25, 50, 100, 250, 500];
const CHIP_DENOMS = ['all', 5, 10, 25, 50, 100, 500];

const FELT_ROWS = [
  { column: 3, nums: [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36] },
  { column: 2, nums: [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35] },
  { column: 1, nums: [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34] },
];

async function fetchRlJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.errors?.[0] || data?.error || data?.message || `HTTP ${res.status}`);
  }
  return data;
}

function formatChipCompact(val) {
  const n = Math.floor(Number(val) || 0);
  if (n >= 1000) {
    const k = n / 1000;
    return Number.isInteger(k) ? `${k}K` : `${k.toFixed(1)}K`;
  }
  return String(n);
}

function formatBetShort(bet, isTr) {
  if (!bet) return '';
  switch (bet.type) {
    case 'straight':
      return `#${bet.value}`;
    case 'red':
      return isTr ? 'Kırmızı' : 'Red';
    case 'black':
      return isTr ? 'Siyah' : 'Black';
    case 'even':
      return isTr ? 'Çift' : 'Even';
    case 'odd':
      return isTr ? 'Tek' : 'Odd';
    case 'low':
      return '1–18';
    case 'high':
      return '19–36';
    case 'dozen':
      return isTr ? `${bet.value}. Düzine` : `D${bet.value}`;
    case 'column':
      return isTr ? `${bet.value}. Sütun` : `C${bet.value}`;
    default:
      return bet.type;
  }
}

const HowToPlayRouletteModal = ({ isTr, onClose }) => (
  <div
    className="bj-htp-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label={isTr ? 'Oyuncular Arası Rulet Nasıl Oynanır' : 'How to Play PvP Roulette'}
  >
    <div className="bj-htp-modal">
      <div className="bj-htp-header">
        <h3>{isTr ? 'Nasıl Oynanır? (Oyuncular Arası Rulet)' : 'How to Play (Multiplayer PvP Roulette)'}</h3>
        <button
          type="button"
          className="bj-htp-close"
          aria-label={t`Close`}
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <ol className="bj-htp-list">
        <li>
          <strong>{isTr ? 'Oyuncular Arası Havuz & Her Tur Hazır:' : 'Player vs. Player Pot & Ready Every Round:'}</strong>{' '}
          {isTr
            ? 'Aynı odada 2–6 oyuncu birbirine karşı oynar. Her tur öncesinde Hazır Ver’e basmanız gerekir; yalnızca hazır veren oyuncular oda bahsini havuza koyup tura katılır.'
            : '2–6 players compete directly against each other. You must ready up before every round; only ready players place the room stake into the pot and join the spin.'}
        </li>
        <li>
          <strong>{isTr ? 'Gizli Tahmin ve Kilitleme:' : 'Hidden Picks & Lock:'}</strong>{' '}
          {isTr
            ? 'Bahis süresinde oda bahsinizi çark masasında istediğiniz sayı, düzine, sütun veya renklere dağıtıp Bahsi Kilitle’ye basın. Rakiplerin tahminleri çark dönene kadar gizli kalır.'
            : 'Allocate your table stake across numbers, dozens, columns, or colors and click Lock Bet. Opponents’ picks stay hidden until the wheel spins.'}
        </li>
        <li>
          <strong>{isTr ? 'Risk Ağırlıklı Kazanç & %3 Kasa Komisyonu:' : 'Risk-Weighted Payouts & 3% Commission:'}</strong>{' '}
          {isTr
            ? 'Herkes kilitlediğinde çark aynı anda tüm oyuncular için döner. İsabet eden oyuncular, havuzun %97’sini isabet oranına göre paylaşır (Tek sayı 36×, Düzine/Sütun 3×, Renk/Tek-Çift 2× ağırlık). Havuzun %3’ü Sistem Kasası’na aktarılır; kimse isabet ettiremezse %97 havuz eşit iade edilir.'
            : 'Once everyone locks, the wheel spins for all players in sync. Winning players share 97% of the pot weighted by bet risk (Straight 36×, Dozen/Column 3×, Even-money 2×). 3% goes to System Treasury; if nobody hits, 97% refunds evenly.'}
        </li>
        <li>
          <strong>{isTr ? 'VIP Oda ve Günlük Limitler:' : 'VIP Rooms & Daily Limits:'}</strong>{' '}
          {isTr
            ? `Yeni oda yalnızca VIP oyuncular tarafından açılabilir. Standart oyuncular günde ${ROULETTE_DAILY_LIMIT_STANDARD} tur, Mağaza VIP alanlar aynı gün toplam ${ROULETTE_DAILY_LIMIT_SHOP_VIP} tura kadar oynayabilir; Admin VIP hesaplarda sınır yoktur.`
            : `Only VIP players can create rooms. Standard players get ${ROULETTE_DAILY_LIMIT_STANDARD} rounds/day, Shop VIP up to ${ROULETTE_DAILY_LIMIT_SHOP_VIP} total rounds/day, and Admin VIP has unlimited play.`}
        </li>
      </ol>

      <div className="bj-htp-footer">
        <button type="button" className="bj-btn bj-btn-gold" onClick={onClose}>
          {isTr ? 'Anladım, Masalara Geç' : 'Got It, Continue'}
        </button>
      </div>
    </div>
  </div>
);

const Roulette = () => {
  const [userId, userName, style] = useSelector((state) => [
    Number(state.user?.id || 0),
    state.user?.name || '',
    state.gui?.style || 'default',
  ], shallowEqual);

  const isDarkMode = isDarkStyle(style);
  const isTr = (window.ssv?.lang || document.documentElement?.lang || '').toLowerCase().startsWith('tr')
    || t`Shop` === 'Mağaza';

  const [statusData, setStatusData] = useState(null);
  const [activeRoom, setActiveRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [betInput, setBetInput] = useState('50');
  const [maxPlayersInput, setMaxPlayersInput] = useState('6');
  const [muted, setMuted] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showHowToPlay, setShowHowToPlay] = useState(() => {
    try {
      return !window.localStorage.getItem(HTP_STORAGE_KEY);
    } catch {
      return true;
    }
  });

  // Draft bet slip during 'betting' phase
  const [selectedChip, setSelectedChip] = useState('all');
  const [draftBetsMap, setDraftBetsMap] = useState({});
  const [draftUndoStack, setDraftUndoStack] = useState([]);

  // Wheel animation sync state per settled round
  const [spinTrigger, setSpinTrigger] = useState(0);
  const [spinTargetNumber, setSpinTargetNumber] = useState(null);
  const [isWheelSpinning, setIsWheelSpinning] = useState(false);
  const [revealedRoundKey, setRevealedRoundKey] = useState('');

  const lastTriggeredRoundKeyRef = useRef('');
  const lastBettingRoundKeyRef = useRef('');
  const activeRoomRef = useRef(null);
  const mutedRef = useRef(muted);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  const closeHowToPlay = useCallback(() => {
    setShowHowToPlay(false);
    try {
      window.localStorage.setItem(HTP_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const loadLobbyStatus = useCallback(async ({ silent = false } = {}) => {
    if (!userName) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await fetchRlJson('/api/factions/roulette/status');
      setStatusData(data);
      if (data.activeRoomId) {
        try {
          const roomRes = await fetchRlJson(`/api/factions/roulette/rooms/${data.activeRoomId}`);
          if (roomRes?.room) {
            setActiveRoom(roomRes.room);
          }
        } catch {
          // Room may have closed
        }
      }
    } catch (err) {
      if (!silent) setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [userName]);

  useEffect(() => {
    loadLobbyStatus();
  }, [loadLobbyStatus]);

  useEffect(() => {
    if (!userName) return undefined;
    const onEcoUpdate = () => {
      if (!isWheelSpinning) {
        loadLobbyStatus({ silent: true });
      }
    };
    window.addEventListener('economyupdate', onEcoUpdate);
    return () => window.removeEventListener('economyupdate', onEcoUpdate);
  }, [userName, isWheelSpinning, loadLobbyStatus]);

  // Periodically refresh open rooms while in lobby
  useEffect(() => {
    if (!userName || activeRoom) return undefined;
    const iv = window.setInterval(() => {
      loadLobbyStatus({ silent: true });
    }, 6000);
    return () => window.clearInterval(iv);
  }, [userName, activeRoom, loadLobbyStatus]);

  // Real-time SSE stream while seated in a room
  const activeRoomId = activeRoom?.id || null;
  useEffect(() => {
    if (!activeRoomId || !userName) return undefined;

    let closed = false;
    const es = new EventSource(`/api/factions/roulette/rooms/${activeRoomId}/stream`);

    const onRoomEvent = (evt) => {
      if (closed) return;
      try {
        const payload = JSON.parse(evt.data);
        if (payload?.closed) {
          setActiveRoom(null);
          loadLobbyStatus({ silent: true });
          return;
        }
        setActiveRoom(payload);
        setError('');
      } catch {
        // ignore malformed frames
      }
    };

    es.addEventListener('room', onRoomEvent);
    es.onerror = () => {
      if (!closed) {
        fetchRlJson(`/api/factions/roulette/rooms/${activeRoomId}`)
          .then((res) => {
            if (!closed && res?.room) setActiveRoom(res.room);
          })
          .catch(() => {});
      }
    };

    return () => {
      closed = true;
      es.removeEventListener('room', onRoomEvent);
      es.close();
    };
  }, [activeRoomId, userName, loadLobbyStatus]);

  // Betting countdown ticker
  useEffect(() => {
    if (activeRoom?.status !== 'betting' || !activeRoom?.round?.bettingDeadlineMs) {
      return undefined;
    }
    setNowMs(Date.now());
    const iv = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(iv);
  }, [activeRoom?.status, activeRoom?.round?.bettingDeadlineMs]);

  // Reset local draft slip when entering a new betting round & trigger wheel on result
  useEffect(() => {
    if (!activeRoom) return;
    const status = activeRoom.status;
    const roundNum = Number(activeRoom.round?.roundNumber || activeRoom.roundNumber || 0);
    const result = activeRoom.round?.result || null;

    const bettingRoundKey = `${activeRoom.id}:${roundNum}`;
    if (status === 'betting' && bettingRoundKey !== lastBettingRoundKeyRef.current) {
      lastBettingRoundKeyRef.current = bettingRoundKey;
      setDraftBetsMap({});
      setDraftUndoStack([]);
      setIsWheelSpinning(false);
      window.dispatchEvent(new CustomEvent('economyupdate'));
    }

    if (status === 'result' && result && Number.isInteger(Number(result.winningNumber))) {
      const roundKey = `${activeRoom.id}:${roundNum}`;
      if (lastTriggeredRoundKeyRef.current !== roundKey) {
        lastTriggeredRoundKeyRef.current = roundKey;
        setSpinTargetNumber(Number(result.winningNumber));
        setIsWheelSpinning(true);
        setSpinTrigger((n) => n + 1);
      }
    }
  }, [activeRoom]);

  const handleSpinVisualComplete = useCallback(() => {
    const rm = activeRoomRef.current;
    const roundNum = Number(rm?.round?.roundNumber || rm?.roundNumber || 0);
    const roundKey = rm ? `${rm.id}:${roundNum}` : '';
    setIsWheelSpinning(false);
    if (roundKey) {
      setRevealedRoundKey(roundKey);
    }
    const result = rm?.round?.result;
    if (result) {
      const myPayout = Number(result.payouts?.[userId] || 0);
      if (myPayout > 0 && !result.noWinners) {
        playRouletteWin(mutedRef.current, myPayout >= Number(rm?.betAmount || 0) * 3);
      } else {
        playRouletteLoss(mutedRef.current);
      }
    }
    window.dispatchEvent(new CustomEvent('economyupdate'));
  }, [userId]);

  const handleCreateRoom = async (evt) => {
    evt.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetchRlJson('/api/factions/roulette/rooms', {
        method: 'POST',
        body: JSON.stringify({
          betAmount: Math.floor(Number(betInput) || 0),
          maxPlayers: Math.floor(Number(maxPlayersInput) || 6),
        }),
      });
      if (res?.room) {
        lastTriggeredRoundKeyRef.current = '';
        lastBettingRoundKeyRef.current = '';
        setDraftBetsMap({});
        setDraftUndoStack([]);
        setActiveRoom(res.room);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (roomId) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetchRlJson(`/api/factions/roulette/rooms/${roomId}/join`, {
        method: 'POST',
      });
      if (res?.room) {
        const roundNum = Number(res.room.round?.roundNumber || res.room.roundNumber || 0);
        lastBettingRoundKeyRef.current = '';
        setDraftBetsMap({});
        setDraftUndoStack([]);
        // Joining a room already sitting on a previous result should not replay an old spin
        if (res.room.status === 'result') {
          const rk = `${res.room.id}:${roundNum}`;
          lastTriggeredRoundKeyRef.current = rk;
          setRevealedRoundKey(rk);
        } else {
          lastTriggeredRoundKeyRef.current = '';
        }
        setActiveRoom(res.room);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom?.id) return;
    setBusy(true);
    setError('');
    try {
      await fetchRlJson(`/api/factions/roulette/rooms/${activeRoom.id}/leave`, {
        method: 'POST',
      });
      lastBettingRoundKeyRef.current = '';
      lastTriggeredRoundKeyRef.current = '';
      setDraftBetsMap({});
      setDraftUndoStack([]);
      setActiveRoom(null);
      setIsWheelSpinning(false);
      await loadLobbyStatus({ silent: true });
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReady = async () => {
    if (!activeRoom?.id) return;
    const me = activeRoom.players?.find((p) => p.userId === userId);
    const nextReady = !me?.ready;
    setBusy(true);
    setError('');
    try {
      const res = await fetchRlJson(`/api/factions/roulette/rooms/${activeRoom.id}/ready`, {
        method: 'POST',
        body: JSON.stringify({ ready: nextReady }),
      });
      if (res?.room) {
        setActiveRoom(res.room);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStartRound = async () => {
    if (!activeRoom?.id) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetchRlJson(`/api/factions/roulette/rooms/${activeRoom.id}/start`, {
        method: 'POST',
      });
      if (res?.room) {
        setActiveRoom(res.room);
      }
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const draftList = useMemo(() => Object.values(draftBetsMap), [draftBetsMap]);
  const draftTotal = useMemo(
    () => draftList.reduce((sum, b) => sum + Number(b.amount || 0), 0),
    [draftList],
  );

  const requiredStake = Number(activeRoom?.round?.betAmount || activeRoom?.betAmount || 0);
  const remainingStake = Math.max(0, requiredStake - draftTotal);

  // Guard against any stale over-allocated draft across room/stake changes
  useEffect(() => {
    if (requiredStake > 0 && draftTotal > requiredStake) {
      setDraftBetsMap({});
      setDraftUndoStack([]);
    }
  }, [requiredStake, draftTotal]);

  const placeDraftChip = useCallback((type, value = null) => {
    if (remainingStake <= 0) {
      setError(
        isTr
          ? 'Masa bahsinin tamamını dağıttınız. Bahsi Kilitle’ye basın veya geri alın.'
          : 'Full table stake allocated. Click Lock Bet or Undo to adjust.',
      );
      return;
    }
    setError('');
    const addAmt = selectedChip === 'all'
      ? remainingStake
      : Math.min(remainingStake, Number(selectedChip) || remainingStake);
    if (addAmt <= 0) return;

    const key = getRouletteBetKey(type, value);
    setDraftBetsMap((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          key,
          type,
          value,
          amount: (existing?.amount || 0) + addAmt,
        },
      };
    });
    setDraftUndoStack((prev) => [...prev, { key, amount: addAmt }]);
    playChipPlace(mutedRef.current);
  }, [remainingStake, selectedChip, isTr]);

  const removeDraftSpot = useCallback((evt, type, value = null) => {
    evt.preventDefault();
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches) {
      return;
    }
    const key = getRouletteBetKey(type, value);
    setDraftBetsMap((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDraftUndoStack((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const handleDraftUndo = useCallback(() => {
    if (!draftUndoStack.length) return;
    setError('');
    const last = draftUndoStack[draftUndoStack.length - 1];
    setDraftUndoStack((prev) => prev.slice(0, -1));
    setDraftBetsMap((prev) => {
      const existing = prev[last.key];
      if (!existing) return prev;
      const left = existing.amount - last.amount;
      if (left <= 0) {
        const next = { ...prev };
        delete next[last.key];
        return next;
      }
      return { ...prev, [last.key]: { ...existing, amount: left } };
    });
  }, [draftUndoStack]);

  const handleDraftClear = useCallback(() => {
    setError('');
    setDraftBetsMap({});
    setDraftUndoStack([]);
  }, []);

  const handleLockBet = async () => {
    if (!activeRoom?.id || busy) return;
    if (!draftList.length || draftTotal <= 0) {
      setError(
        isTr
          ? 'Önce masadan en az bir sayı, renk veya bölge seçin.'
          : 'Select at least one number, color, or outside bet first.',
      );
      return;
    }
    if (draftTotal !== requiredStake) {
      const left = Math.max(0, requiredStake - draftTotal);
      setError(
        isTr
          ? `Kilitlemek için masa bahsinin tamamını (${requiredStake.toLocaleString()} altın) dağıtın — kalan ${left.toLocaleString()} altın.`
          : `Allocate the full table stake (${requiredStake.toLocaleString()} coins) to lock — ${left.toLocaleString()} remaining.`,
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetchRlJson(`/api/factions/roulette/rooms/${activeRoom.id}/bet`, {
        method: 'POST',
        body: JSON.stringify({
          bets: draftList.map((b) => ({
            type: b.type,
            value: b.value,
            amount: b.amount,
          })),
        }),
      });
      if (res?.room) {
        setActiveRoom(res.room);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!userName) {
    return (
      <div className="bj-lobby-wrap">
        <div className="bj-notice is-info">
          {isTr
            ? 'Oyuncular arası Rulet oynamak için önce hesabınıza giriş yapın.'
            : 'Please log in to play multiplayer PvP Roulette.'}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // ACTIVE MULTIPLAYER PVP ROOM VIEW (Zero Header Text Above Room)
  // -------------------------------------------------------------------------
  if (activeRoom) {
    const phase = activeRoom.status || 'waiting';
    const round = activeRoom.round || null;
    const roundNum = Number(round?.roundNumber || activeRoom.roundNumber || 0);
    const roundKey = `${activeRoom.id}:${roundNum}`;
    const players = Array.isArray(activeRoom.players) ? activeRoom.players : [];
    const participants = Array.isArray(round?.participants) ? round.participants : [];
    const lockedUserIds = Array.isArray(round?.lockedUserIds) ? round.lockedUserIds : [];
    const amParticipant = participants.includes(userId);
    const amLocked = lockedUserIds.includes(userId);
    const canEditFelt = phase === 'betting' && amParticipant && !amLocked && !busy;

    const result = round?.result || null;
    const resultRevealed = phase === 'result' && Boolean(result)
      && !isWheelSpinning && revealedRoundKey === roundKey;
    const winningNum = resultRevealed ? Number(result.winningNumber) : null;

    const { readyCount, canStart: hasEnoughReady } = selectReadyRouletteParticipants(
      players,
      ROULETTE_MIN_PLAYERS,
    );
    const myPlayer = players.find((p) => p.userId === userId) || null;
    const myReady = Boolean(myPlayer?.ready);
    const canStartNext = (phase === 'waiting' || (phase === 'result' && !isWheelSpinning))
      && myReady
      && hasEnoughReady;

    const myLockedList = Array.isArray(round?.betsByUser?.[userId])
      ? round.betsByUser[userId]
      : [];

    // Show locked bets once locked or in result; otherwise show editable draft bets
    const displayedMyBetsMap = {};
    if (canEditFelt) {
      Object.assign(displayedMyBetsMap, draftBetsMap);
    } else if (myLockedList.length > 0 && (phase === 'betting' || phase === 'result')) {
      for (let i = 0; i < myLockedList.length; i += 1) {
        const b = myLockedList[i];
        displayedMyBetsMap[b.key || getRouletteBetKey(b.type, b.value)] = b;
      }
    }

    const remainingMs = phase === 'betting' && round?.bettingDeadlineMs
      ? Math.max(0, Number(round.bettingDeadlineMs) - nowMs)
      : 0;
    const timerPct = Math.max(
      0,
      Math.min(100, (remainingMs / ROULETTE_BETTING_TIMEOUT_MS) * 100),
    );
    const potDisplay = phase === 'waiting'
      ? (activeRoom.betAmount * Math.max(readyCount, ROULETTE_MIN_PLAYERS))
      : Number(round?.pot || 0);

    const isWinningSpot = (type, value = null) => (
      winningNum !== null && doesBetWin({ type, value }, winningNum)
    );

    const renderChipMarker = (key) => {
      const bet = displayedMyBetsMap[key];
      if (!bet || bet.amount <= 0) return null;
      return (
        <span className="rl-felt-chip" aria-label={`${bet.amount}`}>
          {formatChipCompact(bet.amount)}
        </span>
      );
    };

    const colorLabel = (clr) => {
      if (clr === 'green') return isTr ? 'Yeşil' : 'Green';
      if (clr === 'red') return isTr ? 'Kırmızı' : 'Red';
      return isTr ? 'Siyah' : 'Black';
    };

    const winnerIds = Array.isArray(result?.winners) ? result.winners : [];
    const winnerNames = winnerIds
      .map((wUid) => players.find((p) => p.userId === wUid)?.name || `#${wUid}`)
      .join(', ');

    const roomHistory = Array.isArray(activeRoom.history) ? activeRoom.history : [];
    const visibleHistory = isWheelSpinning ? roomHistory.slice(1) : roomHistory;

    return (
      <>
        <div className="rl-stage rl-table-stage">
          {/* Minimal Top Strip: Leave icon | Room History | Mute & How-To-Play */}
          <div className="rl-topbar">
            <div className="rl-topbar-left">
              <button
                type="button"
                className="bj-icon-btn"
                title={isTr ? 'Masadan Ayrıl' : 'Leave Table'}
                aria-label={isTr ? 'Masadan Ayrıl' : 'Leave Table'}
                disabled={busy}
                onClick={handleLeaveRoom}
              >
                ←
              </button>
              <div className="rl-meta-line">
                <span className="rl-balance-val">
                  {potDisplay.toLocaleString()} {isTr ? 'altın havuz' : 'coin pot'}
                </span>
                <span className="rl-meta-sep" aria-hidden="true">·</span>
                <span>
                  {phase === 'waiting'
                    ? (isTr
                        ? `${activeRoom.betAmount.toLocaleString()} × ${readyCount}/${players.length} hazır · %3`
                        : `${activeRoom.betAmount.toLocaleString()} × ${readyCount}/${players.length} ready · 3%`)
                    : `${activeRoom.betAmount.toLocaleString()} × ${participants.length || players.length}/${activeRoom.maxPlayers} · %3`}
                </span>
              </div>
            </div>

            <div className="rl-history-strip" aria-label={isTr ? 'Oda Geçmişi' : 'Table History'}>
              {visibleHistory.length === 0 ? (
                <span className="rl-history-empty">
                  {isTr ? 'İlk tur bekleniyor' : 'Awaiting first spin'}
                </span>
              ) : (
                visibleHistory.slice(0, 10).map((h, idx) => (
                  <span
                    key={`${h.roundNumber}-${idx}`}
                    className={`rl-hist-num is-${h.color}${idx === 0 ? ' is-latest' : ''}`}
                  >
                    {h.winningNumber}
                  </span>
                ))
              )}
            </div>

            <div className="rl-topbar-tools">
              <button
                type="button"
                className="bj-icon-btn"
                title={muted ? (isTr ? 'Sesi Aç' : 'Unmute') : (isTr ? 'Sesi Kapat' : 'Mute')}
                aria-label={muted ? 'Unmute' : 'Mute'}
                onClick={() => setMuted((m) => !m)}
              >
                {muted ? '✕' : '♪'}
              </button>
              <button
                type="button"
                className="bj-icon-btn"
                title={isTr ? 'Nasıl Oynanır' : 'How to Play'}
                aria-label={isTr ? 'Nasıl Oynanır' : 'How to Play'}
                onClick={() => setShowHowToPlay(true)}
              >
                ?
              </button>
            </div>
          </div>

          {/* Seated Players PvP Roster (Avatars, Usernames, Clans & Live Status) */}
          <div className="rl-players-strip">
            {players.map((p) => {
              const isSelf = p.userId === userId;
              const isPlayerReady = Boolean(p.ready);
              const isInRound = participants.includes(p.userId);
              const isLocked = phase === 'betting' && isInRound && lockedUserIds.includes(p.userId);
              const payout = resultRevealed && isInRound ? Number(result?.payouts?.[p.userId] || 0) : 0;
              const isWinner = resultRevealed && isInRound && !result?.noWinners && payout > 0;
              const clanLabel = p.faction
                ? (p.faction.tag ? `[${p.faction.tag}]` : p.faction.title)
                : '';
              const revealedPicks = resultRevealed && isInRound && Array.isArray(round?.betsByUser?.[p.userId])
                ? round.betsByUser[p.userId].slice(0, 3).map((b) => formatBetShort(b, isTr)).join(', ')
                : '';

              let statusLine = '';
              let statusTone = '';
              if (phase === 'waiting') {
                statusLine = isPlayerReady
                  ? (isTr ? 'Hazır ✓' : 'Ready ✓')
                  : (isTr ? 'Hazır değil' : 'Not ready');
                statusTone = isPlayerReady ? 'is-ready' : 'is-not-ready';
              } else if (phase === 'betting') {
                if (!isInRound) {
                  statusLine = isTr ? 'İzliyor' : 'Sitting out';
                  statusTone = 'is-spectating';
                } else if (isLocked) {
                  statusLine = isTr ? 'Bahis Kilitli ✓' : 'Bet Locked ✓';
                  statusTone = 'is-locked';
                } else {
                  statusLine = isTr ? 'Seçim yapıyor...' : 'Picking...';
                  statusTone = 'is-picking';
                }
              } else if (isWheelSpinning) {
                statusLine = !isInRound
                  ? (isTr ? 'İzliyor' : 'Sitting out')
                  : (isTr ? 'Çark dönüyor...' : 'Spinning...');
                statusTone = !isInRound ? 'is-spectating' : '';
              } else if (resultRevealed) {
                if (!isInRound) {
                  statusLine = isPlayerReady
                    ? (isTr ? 'Sonraki tur hazır ✓' : 'Ready for next ✓')
                    : (isTr ? 'Bu turu izledi' : 'Sat out');
                  statusTone = isPlayerReady ? 'is-ready' : 'is-spectating';
                } else if (result?.noWinners) {
                  statusLine = `+${payout.toLocaleString()} (${isTr ? 'iade' : 'refund'})`;
                } else if (payout > 0) {
                  statusLine = `+${payout.toLocaleString()} ${isTr ? 'altın' : 'coins'}`;
                  statusTone = 'is-win';
                } else {
                  statusLine = revealedPicks || (isTr ? 'İsabet yok' : 'No hit');
                  statusTone = 'is-loss';
                }
                if (isInRound && isPlayerReady) {
                  statusLine = `${statusLine} · ${isTr ? 'Hazır ✓' : 'Ready ✓'}`;
                }
              }

              const showReadyBorder = (phase === 'waiting' || resultRevealed) && isPlayerReady;
              const isSpectatingNow = (phase === 'betting' || isWheelSpinning) && !isInRound;

              return (
                <div
                  key={p.userId}
                  className={`rl-player-card${isSelf ? ' is-self' : ''}${isLocked ? ' is-locked' : ''}${isWinner ? ' is-winner' : ''}${showReadyBorder ? ' is-ready' : ''}${isSpectatingNow ? ' is-spectating' : ''}`}
                >
                  <div className="rl-player-avatar">
                    <Avatar
                      uid={p.userId}
                      isDarkMode={isDarkMode}
                      avatarId={p.avatarId}
                      vipTier={p.vipTier}
                    />
                  </div>
                  <div className="rl-player-info">
                    <div className="rl-player-name-row">
                      <span className="rl-player-name" title={p.name}>
                        {p.name}{isSelf ? (isTr ? ' (Sen)' : ' (You)') : ''}
                      </span>
                      {clanLabel && <span className="rl-player-clan">{clanLabel}</span>}
                    </div>
                    <span className={`rl-player-status ${statusTone}`}>
                      {statusLine}{isWinner && revealedPicks ? ` · ${revealedPicks}` : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Main 2-Column Casino Felt: Ethnic Wheel Left + Interactive PvP Felt Right */}
          <div className={`rl-main-grid${phase === 'betting' ? ' is-betting-phase' : ''}`}>
            <div className="rl-wheel-col">
              <EthnicRouletteWheel
                spinTrigger={spinTrigger}
                targetNumber={spinTargetNumber}
                isSpinning={isWheelSpinning}
                muted={muted}
                onSpinVisualComplete={handleSpinVisualComplete}
              />

              <div className="rl-outcome-box" aria-live="polite">
                {phase === 'waiting' && (
                  <>
                    <span className="rl-outcome-idle">
                      {readyCount < ROULETTE_MIN_PLAYERS
                        ? (isTr
                            ? `Hazır: ${readyCount}/${players.length} (en az ${ROULETTE_MIN_PLAYERS} hazır gerekir)`
                            : `Ready: ${readyCount}/${players.length} (min ${ROULETTE_MIN_PLAYERS} ready)`)
                        : !myReady
                            ? (isTr
                                ? `${readyCount}/${players.length} hazır — katılmak için Hazır Ver’e basın`
                                : `${readyCount}/${players.length} ready — click Ready Up to join`)
                            : (isTr
                                ? `${readyCount}/${players.length} oyuncu tura hazır`
                                : `${readyCount}/${players.length} players ready`)}
                    </span>
                    <div className="bj-ready-actions rl-ready-actions">
                      <button
                        type="button"
                        className={`bj-btn ${myReady ? 'bj-btn-ready-on' : 'bj-btn-primary'}`}
                        disabled={busy}
                        onClick={handleToggleReady}
                      >
                        {myReady
                          ? (isTr ? 'Hazırım ✓' : 'Ready ✓')
                          : (isTr ? 'Hazır Ver' : 'Ready Up')}
                      </button>
                      <button
                        type="button"
                        className="bj-btn bj-btn-gold rl-start-btn"
                        disabled={busy || !canStartNext}
                        onClick={handleStartRound}
                      >
                        {busy
                          ? (isTr ? 'Başlatılıyor...' : 'Starting...')
                          : (isTr ? 'Turu Başlat' : 'Start Round')}
                      </button>
                    </div>
                  </>
                )}

                {phase === 'betting' && (
                  <>
                    <span className="rl-outcome-spinning">
                      {isTr
                        ? `Bahis Turu · ${lockedUserIds.length}/${participants.length} Kilitli`
                        : `Betting Phase · ${lockedUserIds.length}/${participants.length} Locked`}
                    </span>
                    <div className="bj-timer-bar" aria-hidden="true">
                      <div className="bj-timer-fill" style={{ width: `${timerPct}%` }} />
                    </div>
                    <span className="rl-outcome-sub">
                      {!amParticipant
                        ? (isTr
                            ? 'Bu turda değilsiniz (izleyici) — tur bitince Hazır Ver’e basın.'
                            : 'Sitting out this spin — ready up after it finishes.')
                        : amLocked
                          ? (isTr ? 'Bahsiniz kilitli — diğer oyuncular bekleniyor...' : 'Bet locked — waiting for opponents...')
                          : (isTr
                              ? `Kalan bütçe: ${remainingStake.toLocaleString()} / ${requiredStake.toLocaleString()} altın`
                              : `Remaining stake: ${remainingStake.toLocaleString()} / ${requiredStake.toLocaleString()} coins`)}
                    </span>
                  </>
                )}

                {isWheelSpinning && (
                  <span className="rl-outcome-spinning">
                    {isTr ? 'Tüm oyuncular için çark dönüyor...' : 'Wheel spinning for all players...'}
                  </span>
                )}

                {resultRevealed && result && (
                  <>
                    <div className="rl-outcome-top">
                      <span className={`rl-outcome-num is-${result.color}`}>
                        {result.winningNumber}
                      </span>
                      <span className="rl-outcome-color">
                        {colorLabel(result.color)}
                      </span>
                      <span className="rl-meta-sep" aria-hidden="true">·</span>
                      <span className={`rl-outcome-payout${result.noWinners ? '' : ' is-win'}`}>
                        {result.noWinners
                          ? (isTr ? 'İsabet Yok — İade' : 'No Hits — Refunded')
                          : (isTr ? `Kazanan: ${winnerNames}` : `Winner: ${winnerNames}`)}
                      </span>
                    </div>
                    <div className="rl-outcome-sub">
                      {isTr
                        ? `Dağıtılan: ${Number(result.netPot || 0).toLocaleString()} altın · Kasa (%3): ${Number(result.houseCommission || 0).toLocaleString()} altın`
                        : `Paid: ${Number(result.netPot || 0).toLocaleString()} coins · House (3%): ${Number(result.houseCommission || 0).toLocaleString()} coins`}
                    </div>
                    <div className="rl-outcome-idle">
                      {isTr
                        ? `Sonraki tur hazır: ${readyCount}/${players.length}`
                        : `Ready for next round: ${readyCount}/${players.length}`}
                    </div>
                    <div className="bj-ready-actions rl-ready-actions">
                      <button
                        type="button"
                        className={`bj-btn ${myReady ? 'bj-btn-ready-on' : 'bj-btn-primary'}`}
                        disabled={busy}
                        onClick={handleToggleReady}
                      >
                        {myReady
                          ? (isTr ? 'Hazırım ✓' : 'Ready ✓')
                          : (isTr ? 'Hazır Ver' : 'Ready Up')}
                      </button>
                      <button
                        type="button"
                        className="bj-btn bj-btn-gold rl-start-btn"
                        disabled={busy || !canStartNext}
                        onClick={handleStartRound}
                      >
                        {busy
                          ? (isTr ? 'Başlatılıyor...' : 'Starting...')
                          : (isTr ? 'Yeni Tur Başlat' : 'Start Next Round')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Right Column: Interactive European Felt & Stake Controls */}
            <div className="rl-board-col">
              {phase === 'betting' && (
                <div className="rl-mobile-bet-hud" aria-live="polite">
                  <div className="rl-mobile-bet-hud-row">
                    <span className="rl-outcome-spinning">
                      {isTr
                        ? `Bahis Turu · ${lockedUserIds.length}/${participants.length} Kilitli`
                        : `Betting · ${lockedUserIds.length}/${participants.length} Locked`}
                    </span>
                    <span className="rl-outcome-sub">
                      {!amParticipant
                        ? (isTr ? 'İzleyici' : 'Spectating')
                        : amLocked
                          ? (isTr ? 'Kilitlendi ✓' : 'Locked ✓')
                          : (isTr
                              ? `Kalan: ${remainingStake.toLocaleString()}/${requiredStake.toLocaleString()}`
                              : `Left: ${remainingStake.toLocaleString()}/${requiredStake.toLocaleString()}`)}
                    </span>
                  </div>
                  <div className="bj-timer-bar" aria-hidden="true">
                    <div className="bj-timer-fill" style={{ width: `${timerPct}%` }} />
                  </div>
                </div>
              )}
              <div className={`rl-felt-board${!canEditFelt ? ' is-locked-view' : ''}`}>
                <div className="rl-inside-grid">
                  <button
                    type="button"
                    className={`rl-cell rl-cell-zero${isWinningSpot('straight', 0) ? ' is-hit' : ''}`}
                    disabled={!canEditFelt}
                    onClick={() => placeDraftChip('straight', 0)}
                    onContextMenu={(e) => canEditFelt && removeDraftSpot(e, 'straight', 0)}
                  >
                    <span>0</span>
                    {renderChipMarker('straight:0')}
                  </button>

                  <div className="rl-numbers-block">
                    {FELT_ROWS.map((row) => (
                      <div key={row.column} className="rl-num-row">
                        {row.nums.map((num) => {
                          const clr = getRouletteNumberColor(num);
                          const hit = isWinningSpot('straight', num);
                          return (
                            <button
                              key={num}
                              type="button"
                              className={`rl-cell rl-cell-num is-${clr}${hit ? ' is-hit' : ''}`}
                              disabled={!canEditFelt}
                              onClick={() => placeDraftChip('straight', num)}
                              onContextMenu={(e) => canEditFelt && removeDraftSpot(e, 'straight', num)}
                            >
                              <span>{num}</span>
                              {renderChipMarker(`straight:${num}`)}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          className={`rl-cell rl-cell-col${isWinningSpot('column', row.column) ? ' is-hit' : ''}`}
                          disabled={!canEditFelt}
                          onClick={() => placeDraftChip('column', row.column)}
                          onContextMenu={(e) => canEditFelt && removeDraftSpot(e, 'column', row.column)}
                        >
                          <span>2:1</span>
                          {renderChipMarker(`column:${row.column}`)}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rl-dozens-row">
                  {[
                    { val: 1, label: isTr ? '1. Düzine (1–12)' : '1st 12 (1–12)', short: '1–12' },
                    { val: 2, label: isTr ? '2. Düzine (13–24)' : '2nd 12 (13–24)', short: '13–24' },
                    { val: 3, label: isTr ? '3. Düzine (25–36)' : '3rd 12 (25–36)', short: '25–36' },
                  ].map((d) => (
                    <button
                      key={d.val}
                      type="button"
                      className={`rl-cell rl-cell-outside${isWinningSpot('dozen', d.val) ? ' is-hit' : ''}`}
                      disabled={!canEditFelt}
                      onClick={() => placeDraftChip('dozen', d.val)}
                      onContextMenu={(e) => canEditFelt && removeDraftSpot(e, 'dozen', d.val)}
                    >
                      <span className="rl-label-full">{d.label}</span>
                      <span className="rl-label-short">{d.short}</span>
                      {renderChipMarker(`dozen:${d.val}`)}
                    </button>
                  ))}
                </div>

                <div className="rl-outside-row">
                  {[
                    { type: 'low', label: '1–18', extra: '' },
                    { type: 'even', label: isTr ? 'Çift' : 'Even', extra: '' },
                    { type: 'red', label: isTr ? 'Kırmızı' : 'Red', extra: 'is-red-swatch' },
                    { type: 'black', label: isTr ? 'Siyah' : 'Black', extra: 'is-black-swatch' },
                    { type: 'odd', label: isTr ? 'Tek' : 'Odd', extra: '' },
                    { type: 'high', label: '19–36', extra: '' },
                  ].map((o) => (
                    <button
                      key={o.type}
                      type="button"
                      className={`rl-cell rl-cell-outside ${o.extra}${isWinningSpot(o.type) ? ' is-hit' : ''}`}
                      disabled={!canEditFelt}
                      onClick={() => placeDraftChip(o.type, null)}
                      onContextMenu={(e) => canEditFelt && removeDraftSpot(e, o.type, null)}
                    >
                      <span>{o.label}</span>
                      {renderChipMarker(o.type)}
                    </button>
                  ))}
                </div>
              </div>

              {error && <div className="bj-notice is-error">{error}</div>}

              {/* Chip Allocator & Lock Bet Controls (Active during Betting Phase) */}
              <div className="rl-controls-bar">
                <div className="rl-chips-tray" role="group" aria-label={isTr ? 'Fiş Değeri' : 'Chip Value'}>
                  {CHIP_DENOMS.map((val) => {
                    const isAll = val === 'all';
                    const cls = isAll ? 'rl-chip-all' : `rl-chip-${val}`;
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        className={`rl-chip-btn ${cls}${selectedChip === val ? ' is-selected' : ''}`}
                        disabled={!canEditFelt}
                        onClick={() => setSelectedChip(val)}
                      >
                        <span>{isAll ? (isTr ? 'Tümü' : 'All') : val}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="rl-action-group">
                  <button
                    type="button"
                    className="rl-util-btn"
                    disabled={!canEditFelt || !draftUndoStack.length}
                    onClick={handleDraftUndo}
                  >
                    {isTr ? 'Geri Al' : 'Undo'}
                  </button>
                  <button
                    type="button"
                    className="rl-util-btn"
                    disabled={!canEditFelt || draftTotal === 0}
                    onClick={handleDraftClear}
                  >
                    {isTr ? 'Temizle' : 'Clear'}
                  </button>
                  <button
                    type="button"
                    className={`bj-btn bj-btn-gold rl-spin-btn${canEditFelt && draftTotal !== requiredStake ? ' is-incomplete' : ''}`}
                    disabled={!canEditFelt}
                    onClick={handleLockBet}
                  >
                    {phase === 'betting' && !amParticipant
                      ? (isTr ? 'İzleyici Modu' : 'Spectating')
                      : amLocked && phase === 'betting'
                        ? (isTr ? 'Bahis Kilitlendi ✓' : 'Bet Locked ✓')
                        : phase === 'betting'
                          ? (isTr
                              ? `Bahsi Kilitle (${draftTotal}/${requiredStake})`
                              : `Lock Bet (${draftTotal}/${requiredStake})`)
                          : (isTr ? 'Turu Başlatın' : 'Start Round')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {showHowToPlay && (
          <HowToPlayRouletteModal isTr={isTr} onClose={closeHowToPlay} />
        )}
      </>
    );
  }

  // -------------------------------------------------------------------------
  // MULTIPLAYER ROULETTE LOBBY VIEW
  // -------------------------------------------------------------------------
  const elig = statusData?.eligibility || null;
  const balance = Number(statusData?.balance || 0);
  const rooms = Array.isArray(statusData?.rooms) ? statusData.rooms : [];

  let quotaText = '';
  if (elig) {
    if (elig.isUnlimited) {
      quotaText = isTr ? 'Admin VIP · Sınırsız Tur' : 'Admin VIP · Unlimited';
    } else if (elig.vipMode === 'shop_vip') {
      quotaText = isTr
        ? `Mağaza VIP · Bugün: ${elig.gamesPlayedToday}/${elig.dailyLimit} (Kalan ${elig.remainingGames})`
        : `Shop VIP · Today: ${elig.gamesPlayedToday}/${elig.dailyLimit} (${elig.remainingGames} left)`;
    } else {
      quotaText = isTr
        ? `Standart · Bugün: ${elig.gamesPlayedToday}/${elig.dailyLimit} (Mağaza VIP ile ${ROULETTE_DAILY_LIMIT_SHOP_VIP}'e tamamlanır)`
        : `Standard · Today: ${elig.gamesPlayedToday}/${elig.dailyLimit} (${ROULETTE_DAILY_LIMIT_SHOP_VIP} total with Shop VIP)`;
    }
  }

  return (
    <div className="bj-lobby-wrap">
      <div className="bj-lobby-header">
        <div className="bj-lobby-heading">
          <h2>{isTr ? 'Oyuncular Arası Rulet Masaları' : 'Multiplayer PvP Roulette Tables'}</h2>
          <div className="bj-lobby-meta-line">
            <span className="bj-lobby-meta-strong">
              {balance.toLocaleString()} {isTr ? 'altın' : 'coins'}
            </span>
            {quotaText && (
              <>
                <span className="bj-lobby-meta-sep" aria-hidden="true">·</span>
                <span>{quotaText}</span>
              </>
            )}
            <span className="bj-lobby-meta-sep" aria-hidden="true">·</span>
            <span>{isTr ? '%3 Kasa Komisyonu' : '3% House Commission'}</span>
          </div>
        </div>

        <div className="bj-lobby-actions">
          <button
            type="button"
            className="bj-btn"
            onClick={() => setShowHowToPlay(true)}
          >
            {isTr ? 'Nasıl Oynanır?' : 'How to Play'}
          </button>
          <button
            type="button"
            className="bj-btn"
            disabled={loading || busy}
            onClick={() => loadLobbyStatus()}
          >
            {isTr ? 'Yenile' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div className="bj-notice is-error">{error}</div>}

      {/* VIP Room Creation Card */}
      <div className="bj-create-card">
        <div className="bj-create-head">
          <h3>{isTr ? 'Yeni Rulet Masası Oluştur' : 'Create a Roulette Table'}</h3>
          <span className="bj-create-hint">
            {elig?.canCreateRoom
              ? elig.isUnlimited
                ? (isTr ? 'Admin VIP — Sınırsız oda ve tur hakkı' : 'Admin VIP — Unlimited rooms & rounds')
                : (isTr
                    ? `Mağaza VIP — Günde en fazla ${ROULETTE_DAILY_LIMIT_SHOP_VIP} tura katılabilirsiniz`
                    : `Shop VIP — Up to ${ROULETTE_DAILY_LIMIT_SHOP_VIP} rounds per day`)
              : (isTr
                  ? 'Kendi odasını yalnızca VIP oyuncular oluşturabilir; açık odalara herkes katılabilir.'
                  : 'Only VIP players can create rooms; anyone can join open tables.')}
          </span>
        </div>

        {elig?.canCreateRoom && (
          <form className="bj-create-form" onSubmit={handleCreateRoom}>
            <div className="bj-field">
              <label htmlFor="rl-bet-input">
                {isTr
                  ? `Masa Bahsi (${ROULETTE_MIN_BET}–${ROULETTE_MAX_BET.toLocaleString()} altın)`
                  : `Table Bet (${ROULETTE_MIN_BET}–${ROULETTE_MAX_BET.toLocaleString()} coins)`}
              </label>
              <input
                id="rl-bet-input"
                type="number"
                min={ROULETTE_MIN_BET}
                max={ROULETTE_MAX_BET}
                step="1"
                value={betInput}
                onInput={(e) => setBetInput(e.target.value)}
                disabled={busy}
              />
              <div className="bj-bet-presets">
                {BET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`bj-preset-btn${Number(betInput) === preset ? ' is-active' : ''}`}
                    onClick={() => setBetInput(String(preset))}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="bj-field">
              <label htmlFor="rl-max-players">
                {isTr ? 'Koltuk Sayısı' : 'Seats'}
              </label>
              <select
                id="rl-max-players"
                value={maxPlayersInput}
                onChange={(e) => setMaxPlayersInput(e.target.value)}
                disabled={busy}
              >
                <option value="2">{isTr ? '2 Oyuncu' : '2 Players'}</option>
                <option value="3">{isTr ? '3 Oyuncu' : '3 Players'}</option>
                <option value="4">{isTr ? '4 Oyuncu' : '4 Players'}</option>
                <option value="6">{isTr ? '6 Oyuncu' : '6 Players'}</option>
              </select>
            </div>

            <button
              type="submit"
              className="bj-btn bj-btn-primary"
              disabled={busy || !elig.canPlayAnotherGame || balance < Number(betInput || 0)}
            >
              {busy
                ? (isTr ? 'Oluşturuluyor...' : 'Creating...')
                : (isTr ? 'Oda Oluştur' : 'Create Room')}
            </button>
          </form>
        )}
      </div>

      {/* Open Rooms Browser */}
      <div className="bj-rooms-section">
        <div className="bj-rooms-section-head">
          <h3>{isTr ? 'Açık Rulet Odaları' : 'Open Roulette Tables'}</h3>
        </div>

        {loading && !statusData ? (
          <div className="bj-rooms-empty">{isTr ? 'Masalar yükleniyor...' : 'Loading tables...'}</div>
        ) : rooms.length === 0 ? (
          <div className="bj-rooms-empty">
            {isTr
              ? 'Şu anda açık Rulet odası yok. VIP oyuncular yeni bir masa açabilir.'
              : 'No open Roulette rooms yet. VIP players can open a new table.'}
          </div>
        ) : (
          <div className="bj-rooms-list">
            {rooms.map((rm) => {
              const isFull = rm.playerCount >= rm.maxPlayers;
              const isBetting = rm.status === 'betting';
              const canJoin = !isFull && !isBetting
                && (elig ? elig.canPlayAnotherGame : true)
                && balance >= rm.betAmount;
              const statusText = isBetting
                ? (isTr ? 'Bahis Turu Sürüyor' : 'Betting in Progress')
                : rm.status === 'result'
                  ? (isTr ? 'Yeni Tur Bekleniyor' : 'Between Spins')
                  : (isTr ? 'Oyuncu Bekleniyor' : 'Waiting');

              return (
                <div key={rm.id} className="bj-room-row">
                  <div className="bj-room-row-info">
                    <span className="bj-room-row-title">
                      {isTr ? `${rm.hostName} Rulet Masası` : `${rm.hostName}'s Roulette Table`}
                    </span>
                    <div className="bj-room-row-meta">
                      <span className="bj-room-row-bet">
                        {rm.betAmount.toLocaleString()} {isTr ? 'altın' : 'coins'}
                      </span>
                      <span className="bj-lobby-meta-sep" aria-hidden="true">·</span>
                      <span>{rm.playerCount}/{rm.maxPlayers} {isTr ? 'oyuncu' : 'players'}</span>
                      <span className="bj-lobby-meta-sep" aria-hidden="true">·</span>
                      <span>{statusText}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="bj-btn bj-btn-primary"
                    disabled={busy || !canJoin}
                    onClick={() => handleJoinRoom(rm.id)}
                  >
                    {isFull
                      ? (isTr ? 'Dolu' : 'Full')
                      : isBetting
                        ? (isTr ? 'Turda' : 'Spinning')
                        : (isTr ? 'Katıl' : 'Join')}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showHowToPlay && (
        <HowToPlayRouletteModal isTr={isTr} onClose={closeHowToPlay} />
      )}
    </div>
  );
};

export default Roulette;

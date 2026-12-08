/*
 * Multiplayer PvP Blackjack Window
 * - First-entry How to Play modal explaining rules, 3% commission & VIP limits.
 * - Lobby with VIP-only room creation and open table browser.
 * - Pure full-bleed 4-seat card table (zero text header above the room):
 *   bottom-center self cards, left-center / top-center / right-center opponents
 *   displaying avatar, username, and faction/clan, plus in-room next-hand replay.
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
import EthnicPlayingCard from '../blackjack/EthnicPlayingCard.jsx';
import {
  BLACKJACK_MAX_BET,
  BLACKJACK_MIN_BET,
  BLACKJACK_MIN_PLAYERS,
  BLACKJACK_TURN_TIMEOUT_MS,
  mapRelativeTableSeats,
} from '../../utils/blackjackRules.js';
import {
  playBustTone,
  playCardDeal,
  playCardFlip,
  playTurnChime,
  playWinChord,
} from '../../utils/blackjackSound.js';
import { isDarkStyle } from '../../utils/themeStyle.js';

const HTP_STORAGE_KEY = 'pixelstates_blackjack_htp_seen_v1';
const BET_PRESETS = [25, 50, 100, 250, 500];

async function fetchBjJson(url, options = {}) {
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

const OpponentSeat = ({
  seatClass,
  player,
  hand,
  isTurn,
  isWinner,
  payout,
  phase,
  isDarkMode,
  isTr,
}) => {
  if (!player) {
    return (
      <div className={`bj-seat ${seatClass}`}>
        <div className="bj-empty-seat" aria-hidden="true">✦</div>
      </div>
    );
  }

  const cards = Array.isArray(hand?.cards) ? hand.cards : [];
  const isBust = hand?.status === 'bust' || hand?.isBust;
  const isBlackjack = hand?.status === 'blackjack' || hand?.isBlackjack;
  const clanLabel = player.faction
    ? (player.faction.tag
        ? `[${player.faction.tag}] ${player.faction.title || ''}`.trim()
        : player.faction.title)
    : '';

  let stateText = '';
  let stateTone = '';
  if (phase === 'showdown') {
    if (isWinner) {
      stateText = `${hand?.total ?? ''} · +${Number(payout || 0).toLocaleString()}`;
      stateTone = 'is-win';
    } else if (isBust) {
      stateText = isTr ? `Yandı (${hand?.total ?? ''})` : `Bust (${hand?.total ?? ''})`;
      stateTone = 'is-bust';
    } else if (hand?.total !== null && hand?.total !== undefined) {
      stateText = isBlackjack ? 'Blackjack! 21' : String(hand.total);
    }
  } else if (phase === 'playing') {
    if (isTurn) {
      stateText = isTr ? 'Sıra Onda' : 'Playing';
    } else if (isBust) {
      stateText = isTr ? 'Yandı' : 'Bust';
      stateTone = 'is-bust';
    } else if (hand?.status === 'stand' || hand?.status === 'blackjack') {
      stateText = isTr ? 'Kaldı' : 'Stood';
    } else {
      stateText = isTr ? 'Bekliyor' : 'Waiting';
    }
  }

  return (
    <div className={`bj-seat ${seatClass}`}>
      <div
        className={`bj-opponent-box${isTurn ? ' is-turn' : ''}${isWinner ? ' is-winner' : ''}${isBust ? ' is-bust' : ''}`}
      >
        <div className="bj-opponent-profile">
          <div className="bj-opponent-avatar">
            <Avatar
              uid={player.userId}
              isDarkMode={isDarkMode}
              avatarId={player.avatarId}
              vipTier={player.vipTier}
            />
          </div>
          <div className="bj-opponent-identity">
            <span className="bj-opponent-name" title={player.name}>
              {player.name}
            </span>
            <span
              className={`bj-opponent-clan${clanLabel ? '' : ' is-none'}`}
              title={clanLabel || (isTr ? 'Klansız' : 'No clan')}
            >
              {clanLabel || (isTr ? 'Klansız' : 'No clan')}
            </span>
          </div>
        </div>

        {cards.length > 0 && (
          <div className="bj-hand-fan is-compact">
            {cards.map((card, idx) => (
              <EthnicPlayingCard
                key={card.code || `h-${player.userId}-${idx}`}
                suit={card.suit}
                rank={card.rank}
                hidden={Boolean(card.hidden)}
                compact
              />
            ))}
          </div>
        )}

        {stateText && (
          <span className={`bj-opponent-state ${stateTone}`}>{stateText}</span>
        )}
      </div>
    </div>
  );
};

const HowToPlayModal = ({ isTr, onClose }) => (
  <div
    className="bj-htp-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label={isTr ? 'Blackjack Nasıl Oynanır' : 'How to Play Blackjack'}
  >
    <div className="bj-htp-modal">
      <div className="bj-htp-header">
        <h3>{isTr ? 'Nasıl Oynanır? (Blackjack 21)' : 'How to Play (PvP Blackjack 21)'}</h3>
        <button
          type="button"
          className="bj-htp-close"
          aria-label={t`Close`}
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className="bj-htp-preview" aria-hidden="true">
        <EthnicPlayingCard hidden compact />
        <EthnicPlayingCard suit="spades" rank="A" compact />
        <EthnicPlayingCard suit="hearts" rank="Q" compact />
        <EthnicPlayingCard suit="diamonds" rank="K" compact />
        <EthnicPlayingCard suit="clubs" rank="J" compact />
      </div>

      <ol className="bj-htp-list">
        <li>
          <strong>{isTr ? 'Oyuncular Arası 21:' : 'Player vs. Player 21:'}</strong>{' '}
          {isTr
            ? 'Aynı masada 2–4 oyuncu birbirine karşı oynar. Her elin başında tüm oyuncular oda bahsini havuza koyar ve 2 kart alır.'
            : '2–4 players compete directly against each other. Everyone puts the room bet into the pot and receives 2 cards.'}
        </li>
        <li>
          <strong>{isTr ? 'Kart Değerleri:' : 'Card Values:'}</strong>{' '}
          {isTr
            ? '2–10 kendi değeri, J / Q / K = 10 puan, As (A) ise elinize göre 1 veya 11 puan sayılır. 21’i geçerseniz eliniz yanar.'
            : '2–10 count as face value, J / Q / K = 10, and Ace counts as 1 or 11. Exceeding 21 busts your hand.'}
        </li>
        <li>
          <strong>{isTr ? 'Kart Çek / Kal:' : 'Hit / Stand:'}</strong>{' '}
          {isTr
            ? 'Sıra size geldiğinde yeni kart almak için Kart Çek, elinizi kilitlemek için Kal seçin. İlk 2 kartla 21 yapmak (Blackjack) normal 21’i yener.'
            : 'On your turn, choose Hit to draw a card or Stand to lock your hand. Natural 21 on your first 2 cards beats a 3+ card 21.'}
        </li>
        <li>
          <strong>{isTr ? 'Kazanan ve %3 Kasa Komisyonu:' : 'Winner & 3% House Commission:'}</strong>{' '}
          {isTr
            ? 'Yanmadan 21’e en yakın olan oyuncu havuzu kazanır (beraberlikte havuz eşit bölünür). Her elin havuzundan %3 komisyon Sistem Kasası’na aktarılır.'
            : 'The non-busted hand closest to 21 wins the pot (ties split evenly). Each round routes a 3% commission to the System Treasury.'}
        </li>
        <li>
          <strong>{isTr ? 'VIP Oda ve Günlük Limitler:' : 'VIP Rooms & Daily Limits:'}</strong>{' '}
          {isTr
            ? 'Kendi odalarını yalnızca VIP oyuncular oluşturabilir. Standart oyuncular günde 1 el oynayabilir; 1 elden sonra mağazadan VIP alınınca aynı gün toplam 3 ele tamamlanabilir (3 el dolunca tekrar mağaza VIP alınsa dahi o gün daha fazla oynanamaz). Admin tarafından verilen VIP hesaplarda sınır yoktur.'
            : 'Only VIP players can create rooms. Standard players get 1 hand per day; buying Shop VIP expands today’s total cap to 3 hands (re-buying Shop VIP does not reset the 3-hand daily cap). Admin-granted VIP accounts have unlimited play.'}
        </li>
        <li>
          <strong>{isTr ? 'Aynı Odada Tekrar Oyna:' : 'Continuous Play in Room:'}</strong>{' '}
          {isTr
            ? 'Bir el tamamlandığında odadan çıkmadan Yeni El Başlat ile anında sonraki ele geçebilirsiniz.'
            : 'Once a hand ends, click Start Next Hand to deal again inside the exact same room.'}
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

const Blackjack = () => {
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
  const [maxPlayersInput, setMaxPlayersInput] = useState('4');
  const [muted, setMuted] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showHowToPlay, setShowHowToPlay] = useState(() => {
    try {
      return !window.localStorage.getItem(HTP_STORAGE_KEY);
    } catch {
      return true;
    }
  });

  const prevTurnUidRef = useRef(null);
  const prevPhaseRef = useRef(null);
  const prevSelfCardsRef = useRef(0);
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const closeHowToPlay = useCallback(() => {
    setShowHowToPlay(false);
    try {
      window.localStorage.setItem(HTP_STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const loadLobbyStatus = useCallback(async ({ silent = false } = {}) => {
    if (!userName) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await fetchBjJson('/api/factions/blackjack/status');
      setStatusData(data);
      if (data.activeRoomId) {
        try {
          const roomRes = await fetchBjJson(`/api/factions/blackjack/rooms/${data.activeRoomId}`);
          if (roomRes?.room) {
            setActiveRoom(roomRes.room);
          }
        } catch {
          // Room may have closed; stay in lobby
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
      loadLobbyStatus({ silent: true });
    };
    window.addEventListener('economyupdate', onEcoUpdate);
    return () => window.removeEventListener('economyupdate', onEcoUpdate);
  }, [userName, loadLobbyStatus]);

  // Periodically refresh open rooms while in lobby
  useEffect(() => {
    if (!userName || activeRoom) return undefined;
    const iv = window.setInterval(() => {
      loadLobbyStatus({ silent: true });
    }, 6000);
    return () => window.clearInterval(iv);
  }, [userName, activeRoom, loadLobbyStatus]);

  // Real-time SSE subscription while seated in a room
  const activeRoomId = activeRoom?.id || null;
  useEffect(() => {
    if (!activeRoomId || !userName) return undefined;

    let closed = false;
    const es = new EventSource(`/api/factions/blackjack/rooms/${activeRoomId}/stream`);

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
        // Ignore malformed SSE frames
      }
    };

    es.addEventListener('room', onRoomEvent);
    es.onerror = () => {
      // Browser auto-reconnects SSE; also refresh room snapshot quietly
      if (!closed) {
        fetchBjJson(`/api/factions/blackjack/rooms/${activeRoomId}`)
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

  // Smooth countdown ticker for active turn progress bar
  useEffect(() => {
    if (activeRoom?.status !== 'playing' || !activeRoom?.round?.turnDeadlineMs) {
      return undefined;
    }
    setNowMs(Date.now());
    const iv = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(iv);
  }, [activeRoom?.status, activeRoom?.round?.turnDeadlineMs]);

  // Audio feedback + wallet HUD synchronization on game transitions
  useEffect(() => {
    const round = activeRoom?.round;
    const phase = activeRoom?.status || null;
    const turnUid = round?.currentTurnUserId || null;
    const myHand = round?.hands?.[userId] || null;
    const selfCount = myHand?.cards?.length || 0;

    if (selfCount > prevSelfCardsRef.current) {
      playCardDeal(mutedRef.current);
    }
    if (turnUid === userId && prevTurnUidRef.current !== userId && phase === 'playing') {
      playTurnChime(mutedRef.current);
    }
    if (phase === 'showdown' && prevPhaseRef.current === 'playing') {
      playCardFlip(mutedRef.current);
      const winners = round?.result?.winners || [];
      if (winners.includes(userId) && !round?.result?.allBusted) {
        playWinChord(mutedRef.current);
      } else if (myHand?.isBust) {
        playBustTone(mutedRef.current);
      }
      window.dispatchEvent(new CustomEvent('economyupdate'));
    }
    if (phase === 'playing' && prevPhaseRef.current !== 'playing') {
      window.dispatchEvent(new CustomEvent('economyupdate'));
    }

    prevTurnUidRef.current = turnUid;
    prevPhaseRef.current = phase;
    prevSelfCardsRef.current = selfCount;
  }, [activeRoom, userId]);

  const handleCreateRoom = async (evt) => {
    evt.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetchBjJson('/api/factions/blackjack/rooms', {
        method: 'POST',
        body: JSON.stringify({
          betAmount: Math.floor(Number(betInput) || 0),
          maxPlayers: Math.floor(Number(maxPlayersInput) || 4),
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

  const handleJoinRoom = async (roomId) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetchBjJson(`/api/factions/blackjack/rooms/${roomId}/join`, {
        method: 'POST',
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

  const handleLeaveRoom = async () => {
    if (!activeRoom?.id) return;
    setBusy(true);
    setError('');
    try {
      await fetchBjJson(`/api/factions/blackjack/rooms/${activeRoom.id}/leave`, {
        method: 'POST',
      });
      setActiveRoom(null);
      await loadLobbyStatus({ silent: true });
      window.dispatchEvent(new CustomEvent('economyupdate'));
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
      const res = await fetchBjJson(`/api/factions/blackjack/rooms/${activeRoom.id}/start`, {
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

  const handleAction = async (action) => {
    if (!activeRoom?.id) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetchBjJson(`/api/factions/blackjack/rooms/${activeRoom.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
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

  const seats = useMemo(
    () => mapRelativeTableSeats(activeRoom?.players || [], userId),
    [activeRoom?.players, userId],
  );

  if (!userName) {
    return (
      <div className="bj-lobby-wrap">
        <div className="bj-notice is-info">
          {isTr
            ? 'Blackjack oynamak için önce hesabınıza giriş yapın.'
            : 'Please log in to play multiplayer Blackjack.'}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // ACTIVE ROOM TABLE VIEW (Zero Text Header Above Room)
  // -------------------------------------------------------------------------
  if (activeRoom) {
    const phase = activeRoom.status || 'waiting';
    const round = activeRoom.round || null;
    const hands = round?.hands || {};
    const myHand = hands[userId] || null;
    const myCards = Array.isArray(myHand?.cards) ? myHand.cards : [];
    const isMyTurn = phase === 'playing' && Number(round?.currentTurnUserId) === userId;
    const playerCount = activeRoom.players?.length || 0;
    const canDealNext = (phase === 'waiting' || phase === 'showdown')
      && playerCount >= BLACKJACK_MIN_PLAYERS;

    const result = round?.result || null;
    const winners = Array.isArray(result?.winners) ? result.winners : [];
    const payouts = result?.payouts || {};
    const winnerNames = winners
      .map((wUid) => activeRoom.players?.find((p) => p.userId === wUid)?.name || `#${wUid}`)
      .join(', ');

    const remainingMs = phase === 'playing' && round?.turnDeadlineMs
      ? Math.max(0, Number(round.turnDeadlineMs) - nowMs)
      : 0;
    const timerPct = Math.max(
      0,
      Math.min(100, (remainingMs / BLACKJACK_TURN_TIMEOUT_MS) * 100),
    );

    const potDisplay = phase === 'waiting'
      ? (activeRoom.betAmount * Math.max(playerCount, BLACKJACK_MIN_PLAYERS))
      : Number(round?.pot || 0);

    return (
      <>
        <div className="bj-table-stage">
          <div className="bj-table-rail" aria-hidden="true" />

          {/* Minimal icon-only corner buttons (zero header text above room) */}
          <div className="bj-corner-leave">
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
          </div>
          <div className="bj-corner-tools">
            <button
              type="button"
              className="bj-icon-btn"
              title={muted
                ? (isTr ? 'Sesi Aç' : 'Unmute')
                : (isTr ? 'Sesi Kapat' : 'Mute')}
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

          {/* Opponent 1: Left-Center (Sol orta) */}
          <OpponentSeat
            seatClass="bj-seat-left"
            player={seats.left}
            hand={seats.left ? hands[seats.left.userId] : null}
            isTurn={phase === 'playing' && Number(round?.currentTurnUserId) === seats.left?.userId}
            isWinner={phase === 'showdown' && winners.includes(seats.left?.userId)}
            payout={seats.left ? payouts[seats.left.userId] : 0}
            phase={phase}
            isDarkMode={isDarkMode}
            isTr={isTr}
          />

          {/* Opponent 2: Top-Center (Üst orta) */}
          <OpponentSeat
            seatClass="bj-seat-top"
            player={seats.top}
            hand={seats.top ? hands[seats.top.userId] : null}
            isTurn={phase === 'playing' && Number(round?.currentTurnUserId) === seats.top?.userId}
            isWinner={phase === 'showdown' && winners.includes(seats.top?.userId)}
            payout={seats.top ? payouts[seats.top.userId] : 0}
            phase={phase}
            isDarkMode={isDarkMode}
            isTr={isTr}
          />

          {/* Opponent 3: Right-Center (Sağ orta) */}
          <OpponentSeat
            seatClass="bj-seat-right"
            player={seats.right}
            hand={seats.right ? hands[seats.right.userId] : null}
            isTurn={phase === 'playing' && Number(round?.currentTurnUserId) === seats.right?.userId}
            isWinner={phase === 'showdown' && winners.includes(seats.right?.userId)}
            payout={seats.right ? payouts[seats.right.userId] : 0}
            phase={phase}
            isDarkMode={isDarkMode}
            isTr={isTr}
          />

          {/* Center Felt: Ethnic Deck Stack, Pot, Timer & Showdown/Start */}
          <div className="bj-table-center">
            <div className="bj-center-felt-row">
              <div className="bj-deck-stack" aria-hidden="true">
                <EthnicPlayingCard hidden compact />
                <EthnicPlayingCard hidden compact />
                <EthnicPlayingCard hidden compact />
              </div>
              <div className="bj-pot-readout">
                <span className="bj-pot-value">{potDisplay.toLocaleString()}</span>
                <span className="bj-pot-sub">
                  {activeRoom.betAmount.toLocaleString()} × {playerCount}/{activeRoom.maxPlayers} · %3
                </span>
              </div>
            </div>

            {phase === 'playing' && (
              <div className="bj-timer-bar" aria-hidden="true">
                <div className="bj-timer-fill" style={{ width: `${timerPct}%` }} />
              </div>
            )}

            {phase === 'waiting' && (
              <div className="bj-waiting-box">
                <span className="bj-waiting-text">
                  {playerCount < BLACKJACK_MIN_PLAYERS
                    ? (isTr ? 'Rakip oyuncu bekleniyor (en az 2 oyuncu)...' : 'Waiting for opponent (min 2 players)...')
                    : (isTr ? `${playerCount} oyuncu hazır` : `${playerCount} players ready`)}
                </span>
                <button
                  type="button"
                  className="bj-btn bj-btn-gold"
                  disabled={busy || !canDealNext}
                  onClick={handleStartRound}
                >
                  {busy
                    ? (isTr ? 'Dağıtılıyor...' : 'Dealing...')
                    : (isTr ? 'Eli Başlat' : 'Deal Hand')}
                </button>
              </div>
            )}

            {phase === 'showdown' && result && (
              <div className="bj-showdown-box">
                <div className="bj-showdown-headline">
                  {result.allBusted
                    ? (isTr ? 'Herkes Yandı — İade' : 'All Busted — Returned')
                    : winners.length > 1
                      ? (isTr ? `Berabere: ${winnerNames}` : `Split Pot: ${winnerNames}`)
                      : (isTr ? `Kazanan: ${winnerNames}` : `Winner: ${winnerNames}`)}
                </div>
                <div className="bj-showdown-detail">
                  {isTr
                    ? `Ödeme: ${Number(result.netPot || 0).toLocaleString()} altın · Kasa (%3): ${Number(result.houseCommission || 0).toLocaleString()} altın`
                    : `Payout: ${Number(result.netPot || 0).toLocaleString()} coins · House (3%): ${Number(result.houseCommission || 0).toLocaleString()} coins`}
                </div>
                <button
                  type="button"
                  className="bj-btn bj-btn-gold"
                  disabled={busy || !canDealNext}
                  onClick={handleStartRound}
                >
                  {busy
                    ? (isTr ? 'Başlatılıyor...' : 'Starting...')
                    : (isTr ? 'Yeni El Başlat' : 'Start Next Hand')}
                </button>
              </div>
            )}

            {error && <div className="bj-notice is-error">{error}</div>}
          </div>

          {/* Self Seat: Bottom-Center (Oyuncunun kendi kartları önünde) */}
          <div className="bj-seat bj-seat-bottom">
            {myCards.length > 0 && (
              <>
                <div
                  className={`bj-self-score-line${myHand?.isBust ? ' is-bust' : ''}${myHand?.isBlackjack ? ' is-bj' : ''}`}
                >
                  <span className="bj-self-score-num">
                    {myHand?.isBlackjack
                      ? 'Blackjack! 21'
                      : myHand?.isBust
                        ? (isTr ? `Yandı · ${myHand.total}` : `Bust · ${myHand.total}`)
                        : myHand?.total}
                  </span>
                  {isMyTurn && (
                    <span>{isTr ? '· Sıra Sizde' : '· Your Turn'}</span>
                  )}
                </div>

                <div className="bj-hand-fan">
                  {myCards.map((card, idx) => (
                    <EthnicPlayingCard
                      key={card.code || `self-${idx}`}
                      suit={card.suit}
                      rank={card.rank}
                      isNew={idx === myCards.length - 1}
                    />
                  ))}
                </div>
              </>
            )}

            {phase === 'playing' && (
              <div className="bj-self-controls">
                <button
                  type="button"
                  className="bj-action-btn bj-action-hit"
                  disabled={busy || !isMyTurn}
                  onClick={() => handleAction('hit')}
                >
                  {isTr ? 'Kart Çek' : 'Hit'}
                </button>
                <button
                  type="button"
                  className="bj-action-btn bj-action-stand"
                  disabled={busy || !isMyTurn}
                  onClick={() => handleAction('stand')}
                >
                  {isTr ? 'Kal' : 'Stand'}
                </button>
              </div>
            )}
          </div>
        </div>

        {showHowToPlay && (
          <HowToPlayModal isTr={isTr} onClose={closeHowToPlay} />
        )}
      </>
    );
  }

  // -------------------------------------------------------------------------
  // LOBBY VIEW
  // -------------------------------------------------------------------------
  const elig = statusData?.eligibility || null;
  const balance = Number(statusData?.balance || 0);
  const rooms = Array.isArray(statusData?.rooms) ? statusData.rooms : [];

  let quotaText = '';
  if (elig) {
    if (elig.isUnlimited) {
      quotaText = isTr ? 'Admin VIP · Sınırsız Oyun' : 'Admin VIP · Unlimited';
    } else if (elig.vipMode === 'shop_vip') {
      quotaText = isTr
        ? `Mağaza VIP · Bugün: ${elig.gamesPlayedToday}/${elig.dailyLimit} (Kalan ${elig.remainingGames})`
        : `Shop VIP · Today: ${elig.gamesPlayedToday}/${elig.dailyLimit} (${elig.remainingGames} left)`;
    } else {
      quotaText = isTr
        ? `Standart · Bugün: ${elig.gamesPlayedToday}/${elig.dailyLimit} (Mağaza VIP ile 3'e tamamlanır)`
        : `Standard · Today: ${elig.gamesPlayedToday}/${elig.dailyLimit} (3 total with Shop VIP)`;
    }
  }

  return (
    <div className="bj-lobby-wrap">
      <div className="bj-lobby-header">
        <div className="bj-lobby-heading">
          <h2>{isTr ? 'Blackjack 21 Masaları' : 'PvP Blackjack 21 Tables'}</h2>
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

      {/* VIP Room Creation Panel */}
      <div className="bj-create-card">
        <div className="bj-create-head">
          <h3>{isTr ? 'Yeni Masa Oluştur' : 'Create a Table'}</h3>
          <span className="bj-create-hint">
            {elig?.canCreateRoom
              ? elig.isUnlimited
                ? (isTr ? 'Admin VIP — Sınırsız oda ve el hakkı' : 'Admin VIP — Unlimited tables & hands')
                : (isTr ? 'Mağaza VIP — Günde en fazla 3 oyuna katılabilirsiniz' : 'Shop VIP — Up to 3 games per day')
              : (isTr
                  ? 'Kendi odasını yalnızca VIP oyuncular oluşturabilir; açık odalara herkes katılabilir.'
                  : 'Only VIP players can create rooms; anyone can join open tables.')}
          </span>
        </div>

        {elig?.canCreateRoom && (
          <form className="bj-create-form" onSubmit={handleCreateRoom}>
            <div className="bj-field">
              <label htmlFor="bj-bet-input">
                {isTr
                  ? `Masa Bahsi (${BLACKJACK_MIN_BET}–${BLACKJACK_MAX_BET.toLocaleString()} altın)`
                  : `Table Bet (${BLACKJACK_MIN_BET}–${BLACKJACK_MAX_BET.toLocaleString()} coins)`}
              </label>
              <input
                id="bj-bet-input"
                type="number"
                min={BLACKJACK_MIN_BET}
                max={BLACKJACK_MAX_BET}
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
              <label htmlFor="bj-max-players">
                {isTr ? 'Koltuk Sayısı' : 'Seats'}
              </label>
              <select
                id="bj-max-players"
                value={maxPlayersInput}
                onChange={(e) => setMaxPlayersInput(e.target.value)}
                disabled={busy}
              >
                <option value="2">{isTr ? '2 Oyuncu' : '2 Players'}</option>
                <option value="3">{isTr ? '3 Oyuncu' : '3 Players'}</option>
                <option value="4">{isTr ? '4 Oyuncu' : '4 Players'}</option>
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

      {/* Open Tables List */}
      <div className="bj-rooms-section">
        <div className="bj-rooms-section-head">
          <h3>{isTr ? 'Açık Odalar' : 'Open Tables'}</h3>
        </div>

        {loading && !statusData ? (
          <div className="bj-rooms-empty">{isTr ? 'Masalar yükleniyor...' : 'Loading tables...'}</div>
        ) : rooms.length === 0 ? (
          <div className="bj-rooms-empty">
            {isTr
              ? 'Şu anda açık Blackjack odası yok. VIP oyuncular yukarıdan yeni bir masa açabilir.'
              : 'No open Blackjack rooms yet. VIP players can open a new table above.'}
          </div>
        ) : (
          <div className="bj-rooms-list">
            {rooms.map((rm) => {
              const isFull = rm.playerCount >= rm.maxPlayers;
              const isPlaying = rm.status === 'playing';
              const canJoin = !isFull && !isPlaying
                && (elig ? elig.canPlayAnotherGame : true)
                && balance >= rm.betAmount;
              const statusText = isPlaying
                ? (isTr ? 'El Devam Ediyor' : 'Hand in Progress')
                : rm.status === 'showdown'
                  ? (isTr ? 'Yeni El Bekleniyor' : 'Between Hands')
                  : (isTr ? 'Oyuncu Bekleniyor' : 'Waiting');

              return (
                <div key={rm.id} className="bj-room-row">
                  <div className="bj-room-row-info">
                    <span className="bj-room-row-title">
                      {isTr ? `${rm.hostName} Masası` : `${rm.hostName}'s Table`}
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
                      : isPlaying
                        ? (isTr ? 'Oyunda' : 'In Hand')
                        : (isTr ? 'Katıl' : 'Join')}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showHowToPlay && (
        <HowToPlayModal isTr={isTr} onClose={closeHowToPlay} />
      )}
    </div>
  );
};

export default Blackjack;

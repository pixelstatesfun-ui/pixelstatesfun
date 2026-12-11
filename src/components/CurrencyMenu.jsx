/*
 * In-Game Currency HUD button & popover menu positioned immediately to the right
 * of #menubutton. Displays player coin balance, daily earnings, Personal VIP Shop
 * (1h PrinceVIP/KingVIP/EmperorVIP, no Discord required), Wealth Rankings
 * (richest Factions, Unions, and Players), Faction & Union treasuries,
 * non-withdrawable donations, and leader daily seizure controls.
 */
/* eslint-disable max-len */

import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';
import { t } from 'ttag';
import { useDispatch, useSelector, shallowEqual } from '../store/react-redux/index.js';
import { fetchMe } from '../store/actions/thunks.js';
import { api } from '../utils/utag.js';
import { PIXELS_PER_COIN, VIP_SHOP_ITEMS } from '../utils/economyRules.js';
import {
  CHEST_LIST,
  formatChancePercent,
  getItemByVipShopId,
} from '../utils/inventoryAndChests.js';
import { hasNewlyOpenedWindow } from '../utils/hudVisibility.js';
import { isSystemTreasuryAdmin } from '../utils/systemTreasury.js';
import useLink from './hooks/link.js';

const REFRESH_MS = 20_000;

async function fetchEconomyJson(url, options = {}) {
  const res = await fetch(api`${url}`, {
    credentials: 'include',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || t`Economy request failed.`);
  }
  return data;
}

function getTierLabel(tier) {
  if (tier >= 3) return 'EmperorVIP';
  if (tier >= 2) return 'KingVIP';
  if (tier >= 1) return 'PrinceVIP';
  return '';
}

function formatRemainingMinutes(expiresAt) {
  if (!expiresAt) return '';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return '';
  const mins = Math.max(1, Math.ceil(diffMs / 60_000));
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  }
  return `${mins}m`;
}

const CurrencyMenu = () => {
  const dispatch = useDispatch();
  const link = useLink();
  const [isLoggedIn, userId, windows, alertOpen] = useSelector((state) => [
    Boolean(state.user?.name),
    Number(state.user?.id || 0),
    state.windows?.windows || [],
    Boolean(state.alert?.open),
  ], shallowEqual);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('wallet');
  const [wealthCategory, setWealthCategory] = useState('factions');
  const [economy, setEconomy] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');
  const [treasuryData, setTreasuryData] = useState(null);
  const [treasuryLoading, setTreasuryLoading] = useState(false);
  const [treasuryError, setTreasuryError] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [donateTarget, setDonateTarget] = useState('faction');
  const [donateAmount, setDonateAmount] = useState('10');
  const [busy, setBusy] = useState(false);
  const [buyingItemId, setBuyingItemId] = useState('');
  const [shopSection, setShopSection] = useState('chests');
  const [expandedChestId, setExpandedChestId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const containerRef = useRef(null);
  const seenWindowIdsRef = useRef([]);

  const isTreasuryAdmin = isSystemTreasuryAdmin(userId)
    || Boolean(economy?.isSystemTreasuryAdmin);

  const loadEconomy = useCallback(async () => {
    if (!isLoggedIn) return;
    try {
      const data = await fetchEconomyJson('/api/factions/economy/me');
      setEconomy(data);
    } catch {
      // Silently ignore transient polling errors
    }
  }, [isLoggedIn]);

  const loadLeaderboard = useCallback(async () => {
    if (!isLoggedIn) return;
    setLeaderboardLoading(true);
    setLeaderboardError('');
    try {
      const data = await fetchEconomyJson('/api/factions/economy/leaderboard');
      setLeaderboard(data);
    } catch (err) {
      setLeaderboardError(err.message || t`Could not load wealth rankings.`);
    } finally {
      setLeaderboardLoading(false);
    }
  }, [isLoggedIn]);

  const loadSystemTreasury = useCallback(async () => {
    if (!isLoggedIn || !isSystemTreasuryAdmin(userId)) return;
    setTreasuryLoading(true);
    setTreasuryError('');
    try {
      const data = await fetchEconomyJson('/api/factions/economy/system-treasury');
      setTreasuryData(data);
    } catch (err) {
      setTreasuryError(err.message || t`Could not load system treasury.`);
    } finally {
      setTreasuryLoading(false);
    }
  }, [isLoggedIn, userId]);

  useEffect(() => {
    if (!isLoggedIn) {
      setEconomy(null);
      setLeaderboard(null);
      setTreasuryData(null);
      setOpen(false);
      return undefined;
    }
    void loadEconomy();
    const timer = window.setInterval(loadEconomy, REFRESH_MS);
    const onRefresh = () => {
      void loadEconomy();
      if (open && activeTab === 'wealth') {
        void loadLeaderboard();
      }
      if (open && activeTab === 'treasury' && isSystemTreasuryAdmin(userId)) {
        void loadSystemTreasury();
      }
    };
    window.addEventListener('economyupdate', onRefresh);
    window.addEventListener('economyupdated', onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('economyupdate', onRefresh);
      window.removeEventListener('economyupdated', onRefresh);
    };
  }, [isLoggedIn, userId, loadEconomy, loadLeaderboard, loadSystemTreasury, open, activeTab]);

  useEffect(() => {
    const { hasNewWindow, nextIds } = hasNewlyOpenedWindow(seenWindowIdsRef.current, windows);
    seenWindowIdsRef.current = nextIds;
    if (open && (hasNewWindow || alertOpen)) {
      setOpen(false);
    }
  }, [windows, alertOpen, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onOutsideClick = (evt) => {
      if (containerRef.current && !containerRef.current.contains(evt.target)) {
        setOpen(false);
      }
    };
    const onEsc = (evt) => {
      if (evt.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('touchstart', onOutsideClick, { passive: true });
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('touchstart', onOutsideClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  if (!isLoggedIn) return null;

  const balance = Number(economy?.balance || 0);
  const dailyEarned = Number(economy?.dailyEarned || 0);
  const pixelProgress = Math.max(0, Number(economy?.pixelProgress || 0));
  const pixelsPerCoin = Math.max(1, Number(economy?.pixelsPerCoin || PIXELS_PER_COIN));
  const faction = economy?.faction || null;
  const union = economy?.union || null;
  const vip = economy?.vip || { tier: 0, expiresAt: null, isPermanent: false };
  const shopItems = Array.isArray(economy?.shopItems) && economy.shopItems.length
    ? economy.shopItems
    : VIP_SHOP_ITEMS;

  const handleDonate = async (evt) => {
    evt.preventDefault();
    const amt = Math.floor(Number(donateAmount) || 0);
    if (amt < 1) {
      setError(t`Enter a valid coin amount.`);
      return;
    }
    const targetId = donateTarget === 'union' ? union?.allianceId : faction?.factionId;
    if (!targetId) {
      setError(t`No valid donation recipient available.`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fetchEconomyJson('/api/factions/economy/donate', {
        method: 'POST',
        body: JSON.stringify({
          targetType: donateTarget,
          targetId,
          amount: amt,
        }),
      });
      const donatedStr = amt.toLocaleString();
      setNotice(t`Donated ${donatedStr} coins successfully.`);
      setDonateAmount('10');
      await loadEconomy();
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSeize = async (kind) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const endpoint = kind === 'union'
        ? `/api/factions/economy/union/${union.allianceId}/seize`
        : `/api/factions/economy/faction/${faction.factionId}/seize`;
      const res = await fetchEconomyJson(endpoint, { method: 'POST' });
      const seizedStr = Number(res.seized || 0).toLocaleString();
      setNotice(t`Withdrew ${seizedStr} coins to your personal wallet.`);
      await loadEconomy();
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBuyVip = async (item) => {
    setBusy(true);
    setBuyingItemId(item.id);
    setError('');
    setNotice('');
    try {
      const res = await fetchEconomyJson('/api/factions/economy/shop/buy-vip', {
        method: 'POST',
        body: JSON.stringify({ itemId: item.id }),
      });
      const itemName = item.name;
      const mins = item.durationMinutes;
      if (res.extended) {
        setNotice(mins === 60
          ? t`${itemName} extended by +1 hour!`
          : t`${itemName} extended by +${mins} minutes!`);
      } else {
        setNotice(mins === 60
          ? t`${itemName} activated for 1 hour!`
          : t`${itemName} activated for ${mins} minutes!`);
      }
      await loadEconomy();
      dispatch(fetchMe());
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setBuyingItemId('');
    }
  };

  const handleBuyToInventory = async (itemId, displayName) => {
    setBusy(true);
    setBuyingItemId(`inv:${itemId}`);
    setError('');
    setNotice('');
    try {
      const res = await fetchEconomyJson('/api/factions/shop/buy-item', {
        method: 'POST',
        body: JSON.stringify({ itemId, quantity: 1 }),
      });
      const owned = Number(res.ownedQuantity || 1);
      setNotice(t`${displayName} added to Inventory (x${owned}).`);
      await loadEconomy();
      window.dispatchEvent(new CustomEvent('economyupdate'));
      window.dispatchEvent(new CustomEvent('inventoryupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setBuyingItemId('');
    }
  };

  const isTr = (window.ssv?.lang || document.documentElement?.lang || '').toLowerCase().startsWith('tr')
    || t`Shop` === 'Mağaza';

  const handleTreasuryWithdraw = async (evt) => {
    evt.preventDefault();
    const amt = Math.floor(Number(withdrawAmount) || 0);
    if (amt < 1) {
      setError(t`Enter a valid coin amount.`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetchEconomyJson('/api/factions/economy/system-treasury/withdraw', {
        method: 'POST',
        body: JSON.stringify({ amount: amt }),
      });
      const withdrawnStr = Number(res.withdrawn || amt).toLocaleString();
      setNotice(isTr
        ? `Kasadan ${withdrawnStr} altın kişisel cüzdanınıza çekildi.`
        : t`Withdrew ${withdrawnStr} coins from System Treasury to your wallet.`);
      setWithdrawAmount('');
      await Promise.all([loadEconomy(), loadSystemTreasury()]);
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const formattedBalance = balance.toLocaleString();
  const formattedDaily = dailyEarned.toLocaleString();
  const treasurySnapshot = treasuryData?.systemTreasury || economy?.systemTreasury || null;
  const treasuryBalance = Number(treasurySnapshot?.balance || 0);
  const treasuryCollected = Number(treasurySnapshot?.totalCollected || 0);
  const treasuryPaidOut = Number(treasurySnapshot?.totalPaidOut || 0);
  const treasuryLedger = Array.isArray(treasuryData?.ledger) ? treasuryData.ledger : [];
  const activeVipLabel = getTierLabel(vip.tier);
  const activeVipRemaining = vip.isPermanent ? t`Permanent` : formatRemainingMinutes(vip.expiresAt);
  const wealthRows = wealthCategory === 'unions'
    ? (leaderboard?.unions || [])
    : wealthCategory === 'players'
      ? (leaderboard?.players || [])
      : (leaderboard?.factions || []);

  return (
    <div ref={containerRef} className={`currency-hud-anchor${open ? ' open' : ''}`}>
      <button
        type="button"
        id="currencybutton"
        className={`actionbuttons currency-hud-btn${open ? ' pressed' : ''}`}
        aria-expanded={open}
        aria-label={t`In-Game Currency Wallet`}
        title={t`In-Game Currency (${formattedBalance} coins)`}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            void loadEconomy();
            if (activeTab === 'wealth') {
              void loadLeaderboard();
            } else if (activeTab === 'treasury' && isTreasuryAdmin) {
              void loadSystemTreasury();
            }
          }
        }}
      >
        <svg className="currency-coin-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#f59e0b" stroke="#fde68a" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="6.5" fill="none" stroke="#fef3c7" strokeWidth="1" strokeOpacity="0.65" />
          <path d="M12 7v10M9.8 9.5c0-1 1-1.6 2.2-1.6s2.2.6 2.2 1.5c0 1.2-1.1 1.5-2.2 1.8-1.2.3-2.2.7-2.2 1.8 0 1 1 1.7 2.2 1.7s2.2-.7 2.2-1.7" fill="none" stroke="#fffbeb" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <span className="currency-hud-amount">{formattedBalance}</span>
      </button>

      {open && (
        <div className="currency-popover" role="dialog" aria-label={t`Currency & Treasuries`}>
          <div className="currency-popover-header">
            <div>
              <h4>{t`Wallet & Economy`}</h4>
              <small>
                {t`Earn 1 coin for every 1,000 pixels placed`}
                {' · '}
                {pixelProgress.toLocaleString()}/{pixelsPerCoin.toLocaleString()} px
              </small>
            </div>
            <button
              type="button"
              className="currency-close-btn"
              aria-label={t`Close`}
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="currency-tab-stack">
            <div className="currency-tab-bar" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'wallet'}
                className={`currency-tab-btn${activeTab === 'wallet' ? ' active' : ''}`}
                onClick={() => {
                  setActiveTab('wallet');
                  setError('');
                  setNotice('');
                }}
              >
                {t`Wallet`}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'shop'}
                className={`currency-tab-btn${activeTab === 'shop' ? ' active' : ''}`}
                onClick={() => {
                  setActiveTab('shop');
                  setError('');
                  setNotice('');
                }}
              >
                {t`Shop`}
              </button>
            </div>
            <div
              className={`currency-wealth-tab-row${isTreasuryAdmin ? ' has-treasury-admin' : ''}`}
              role="tablist"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'wealth'}
                className={`currency-tab-btn currency-wealth-tab-btn${activeTab === 'wealth' ? ' active' : ''}`}
                onClick={() => {
                  setActiveTab('wealth');
                  setError('');
                  setNotice('');
                  void loadLeaderboard();
                }}
              >
                {t`Wealth Rankings`}
              </button>
              {isTreasuryAdmin && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'treasury'}
                  className={`currency-tab-btn currency-treasury-tab-btn${activeTab === 'treasury' ? ' active' : ''}`}
                  onClick={() => {
                    setActiveTab('treasury');
                    setError('');
                    setNotice('');
                    void loadSystemTreasury();
                  }}
                >
                  {isTr ? 'Sistem Kasası' : t`System Treasury`}
                </button>
              )}
            </div>
          </div>

          {activeTab !== 'wealth' && activeTab !== 'treasury' && (
            <div className="currency-stats-row">
              <div className="currency-stat-box">
                <span>{t`Your Balance`}</span>
                <strong>{formattedBalance}</strong>
              </div>
              <div className="currency-stat-box">
                <span>{t`Earned Today`}</span>
                <strong>+{formattedDaily}</strong>
              </div>
            </div>
          )}

          {activeTab === 'treasury' && isTreasuryAdmin ? (
            <div className="currency-treasury-panel">
              <div className="currency-treasury-head">
                <div className="currency-treasury-balance-box">
                  <span>{isTr ? 'Sistem Kasası Bakiyesi' : t`System Treasury Balance`}</span>
                  <strong>{treasuryBalance.toLocaleString()}</strong>
                </div>
                <button
                  type="button"
                  className="currency-wealth-refresh"
                  disabled={treasuryLoading}
                  onClick={() => { void loadSystemTreasury(); }}
                >
                  {treasuryLoading ? '...' : t`Refresh`}
                </button>
              </div>

              <div className="currency-treasury-metrics">
                <div className="currency-stat-box">
                  <span>{isTr ? 'Toplam Giriş' : t`Total Collected`}</span>
                  <strong>+{treasuryCollected.toLocaleString()}</strong>
                </div>
                <div className="currency-stat-box">
                  <span>{isTr ? 'Toplam Çıkış' : t`Total Paid Out`}</span>
                  <strong>-{treasuryPaidOut.toLocaleString()}</strong>
                </div>
              </div>

              <form className="currency-treasury-withdraw-form" onSubmit={handleTreasuryWithdraw}>
                <div className="currency-treasury-withdraw-row">
                  <input
                    type="number"
                    min="1"
                    max={Math.max(1, treasuryBalance)}
                    placeholder={isTr ? 'Çekilecek miktar' : t`Amount to withdraw`}
                    value={withdrawAmount}
                    aria-label={isTr ? 'Kasadan çekilecek miktar' : t`Treasury withdrawal amount`}
                    onInput={(e) => setWithdrawAmount(e.currentTarget.value)}
                  />
                  <button
                    type="button"
                    className="currency-treasury-max-btn"
                    disabled={busy || treasuryBalance < 1}
                    onClick={() => setWithdrawAmount(String(treasuryBalance))}
                  >
                    {isTr ? 'Tümü' : t`Max`}
                  </button>
                  <button
                    type="submit"
                    className="currency-treasury-withdraw-btn"
                    disabled={busy || treasuryBalance < 1}
                  >
                    {isTr ? 'Çek' : t`Withdraw`}
                  </button>
                </div>
                <small className="currency-donate-note">
                  {isTr
                    ? 'Çekilen miktar anında kişisel cüzdanınıza aktarılır.'
                    : t`Withdrawn coins are transferred directly to your personal wallet.`}
                </small>
              </form>

              {treasuryError && (
                <p className="currency-feedback error" role="alert">{treasuryError}</p>
              )}

              {treasuryLedger.length > 0 && (
                <div className="currency-treasury-ledger-wrap">
                  <small className="currency-treasury-ledger-title">
                    {isTr ? 'Son Kasa Hareketleri' : t`Recent Treasury Activity`}
                  </small>
                  <ul className="currency-treasury-ledger">
                    {treasuryLedger.map((entry) => {
                      const amt = Number(entry.amount || 0);
                      const isPositive = amt >= 0;
                      return (
                        <li key={entry.id} className="currency-treasury-ledger-row">
                          <span className="currency-treasury-ledger-note" title={entry.note || entry.kind}>
                            {entry.note || entry.kind}
                          </span>
                          <strong className={isPositive ? 'amt-in' : 'amt-out'}>
                            {isPositive ? `+${amt.toLocaleString()}` : amt.toLocaleString()}
                          </strong>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          ) : activeTab === 'wealth' ? (
            <div className="currency-wealth-panel">
              <div className="currency-wealth-controls">
                <div className="currency-wealth-subtabs" role="tablist" aria-label={t`Wealth Rankings`}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={wealthCategory === 'factions'}
                    className={`currency-wealth-subtab${wealthCategory === 'factions' ? ' active' : ''}`}
                    onClick={() => setWealthCategory('factions')}
                  >
                    {t`Factions`}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={wealthCategory === 'unions'}
                    className={`currency-wealth-subtab${wealthCategory === 'unions' ? ' active' : ''}`}
                    onClick={() => setWealthCategory('unions')}
                  >
                    {t`Unions`}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={wealthCategory === 'players'}
                    className={`currency-wealth-subtab${wealthCategory === 'players' ? ' active' : ''}`}
                    onClick={() => setWealthCategory('players')}
                  >
                    {t`Players`}
                  </button>
                </div>
                <button
                  type="button"
                  className="currency-wealth-refresh"
                  disabled={leaderboardLoading}
                  onClick={() => { void loadLeaderboard(); }}
                >
                  {leaderboardLoading ? '...' : t`Refresh`}
                </button>
              </div>

              {leaderboardError && (
                <p className="currency-feedback error" role="alert">{leaderboardError}</p>
              )}

              {leaderboardLoading && !leaderboard ? (
                <p className="currency-wealth-empty">{t`Loading...`}</p>
              ) : wealthRows.length === 0 ? (
                <p className="currency-wealth-empty">{t`No entries yet.`}</p>
              ) : (
                <ol className="currency-wealth-list">
                  {wealthRows.map((entry, idx) => {
                    const rank = idx + 1;
                    const rankClass = rank <= 3 ? ` rank-${rank}` : '';
                    const entryAmount = Number(entry.balance || 0).toLocaleString();
                    if (wealthCategory === 'factions') {
                      return (
                        <li key={`f-${entry.id}`} className="currency-wealth-row">
                          <span className={`currency-wealth-rank${rankClass}`}>#{rank}</span>
                          <button
                            type="button"
                            className="currency-wealth-name-btn"
                            onClick={() => {
                              setOpen(false);
                              link('FACTION', {
                                target: 'blank',
                                args: { name: entry.slug || String(entry.tag || '').toLowerCase() },
                              });
                            }}
                          >
                            <span className="currency-wealth-primary">
                              [{entry.tag}] {entry.name}
                            </span>
                            <small className="currency-wealth-meta">
                              {entry.memberCount} {t`members`} · {t`Tax Rate`}: {entry.taxRate}%
                            </small>
                          </button>
                          <span className="currency-wealth-amount">{entryAmount}</span>
                        </li>
                      );
                    }
                    if (wealthCategory === 'unions') {
                      return (
                        <li key={`u-${entry.id}`} className="currency-wealth-row">
                          <span className={`currency-wealth-rank${rankClass}`}>#{rank}</span>
                          <div className="currency-wealth-name-static">
                            <span className="currency-wealth-primary">
                              {entry.tag ? `[${entry.tag}] ` : ''}{entry.name}
                            </span>
                            <small className="currency-wealth-meta">
                              {entry.memberCount} {t`factions`}
                            </small>
                          </div>
                          <span className="currency-wealth-amount">{entryAmount}</span>
                        </li>
                      );
                    }
                    return (
                      <li key={`p-${entry.id}`} className="currency-wealth-row">
                        <span className={`currency-wealth-rank${rankClass}`}>#{rank}</span>
                        <button
                          type="button"
                          className="currency-wealth-name-btn"
                          onClick={() => {
                            setOpen(false);
                            link('USER', {
                              target: 'blank',
                              args: { username: entry.id },
                            });
                          }}
                        >
                          <span className="currency-wealth-primary">
                            {entry.factionTag ? `[${entry.factionTag}] ` : ''}{entry.name}
                          </span>
                        </button>
                        <span className="currency-wealth-amount">{entryAmount}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          ) : activeTab === 'shop' ? (
            <div className="currency-vip-shop">
              <div className="currency-shop-subtabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopSection === 'chests'}
                  className={`currency-wealth-subtab${shopSection === 'chests' ? ' active' : ''}`}
                  onClick={() => {
                    setShopSection('chests');
                    setError('');
                    setNotice('');
                  }}
                >
                  {t`Treasure Chests`}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopSection === 'vip'}
                  className={`currency-wealth-subtab${shopSection === 'vip' ? ' active' : ''}`}
                  onClick={() => {
                    setShopSection('vip');
                    setError('');
                    setNotice('');
                  }}
                >
                  {t`VIP Passes`}
                </button>
              </div>

              {shopSection === 'chests' ? (
                <div className="currency-chest-shop">
                  <div className="currency-chest-head-note">
                    <small className="currency-vip-shop-note">
                      {t`Purchased chests stack in your Inventory so you can open or trade them anytime.`}
                    </small>
                    <button
                      type="button"
                      className="currency-open-inv-link"
                      onClick={() => {
                        setOpen(false);
                        link('INVENTORY_MARKET', { target: 'parent', reuse: true });
                      }}
                    >
                      {t`Open Inventory`}
                    </button>
                  </div>
                  <div className="currency-chest-list">
                    {CHEST_LIST.map((chest) => {
                      const chestName = isTr ? chest.nameTr : chest.name;
                      const chestDesc = isTr ? chest.descriptionTr : chest.description;
                      const canAfford = balance >= chest.price;
                      const isExpanded = expandedChestId === chest.id;
                      const isBuying = buyingItemId === `inv:${chest.id}`;
                      const chestCost = chest.price;

                      return (
                        <div key={chest.id} className={`currency-chest-card rarity-${chest.rarity}`}>
                          <div className="currency-chest-top">
                            <div className="currency-chest-info">
                              <div className="currency-vip-title-row">
                                <strong className="currency-chest-name">{chestName}</strong>
                                <span className="currency-chest-price">{chestCost} {t`coins`}</span>
                              </div>
                              <small className="currency-vip-meta">{chestDesc}</small>
                            </div>
                            <div className="currency-chest-btns">
                              <button
                                type="button"
                                className={`currency-vip-buy-btn rarity-${chest.rarity}`}
                                disabled={busy || !canAfford}
                                onClick={() => handleBuyToInventory(chest.id, chestName)}
                              >
                                {isBuying ? t`Buying...` : t`Buy (${chestCost})`}
                              </button>
                              <button
                                type="button"
                                className="currency-odds-toggle"
                                onClick={() => setExpandedChestId(isExpanded ? '' : chest.id)}
                              >
                                {isExpanded ? t`Hide Odds` : t`Odds`}
                              </button>
                            </div>
                          </div>
                          {isExpanded && (
                            <ul className="currency-chest-odds">
                              {chest.drops.map((drop) => (
                                <li
                                  key={drop.id}
                                  className={drop.isProfit ? 'drop-profit' : (drop.isLoss ? 'drop-loss' : 'drop-even')}
                                >
                                  <span>{isTr ? drop.labelTr : drop.label}</span>
                                  <strong>%{formatChancePercent(drop.chance)}</strong>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  {vip.tier > 0 && (
                    <div className="currency-vip-active-banner">
                      <span>{t`Active VIP`}:</span>
                      <strong>
                        {activeVipLabel}
                        {activeVipRemaining ? ` · ${activeVipRemaining}` : ''}
                      </strong>
                    </div>
                  )}
                  <small className="currency-vip-shop-note">
                    {t`Activate instantly or store 1-hour VIP passes in your Inventory for later use or trading.`}
                  </small>
                  <div className="currency-vip-list">
                    {shopItems.map((item) => {
                      const isBlockedHigher = vip.tier > item.tier;
                      const isBlockedPerm = vip.isPermanent && vip.tier >= item.tier;
                      const isSameTimed = !vip.isPermanent && vip.tier === item.tier;
                      const canAfford = balance >= item.cost;
                      const disabled = busy || !canAfford || isBlockedHigher || isBlockedPerm;
                      const tierClass = item.tier >= 3 ? 'emperor' : (item.tier === 2 ? 'king' : 'prince');
                      const itemMins = item.durationMinutes;
                      const itemCost = item.cost;
                      const durationLabel = itemMins === 60 ? t`1 hour` : `${itemMins} ${t`min`}`;
                      const invCatalogItem = getItemByVipShopId(item.id);
                      const invName = invCatalogItem
                        ? (isTr ? invCatalogItem.nameTr : invCatalogItem.name)
                        : item.name;

                      let btnLabel = t`Use (${itemCost})`;
                      if (buyingItemId === item.id) {
                        btnLabel = t`Buying...`;
                      } else if (isBlockedPerm) {
                        btnLabel = t`Owned`;
                      } else if (isBlockedHigher) {
                        btnLabel = t`Higher Active`;
                      } else if (isSameTimed) {
                        btnLabel = itemMins === 60
                          ? t`Extend +1h (${itemCost})`
                          : t`Extend +${itemMins}m (${itemCost})`;
                      }

                      return (
                        <div key={item.id} className={`currency-vip-card tier-${tierClass}`}>
                          <div className="currency-vip-info">
                            <div className="currency-vip-title-row">
                              <strong className={`currency-vip-name tier-${tierClass}`}>{item.name}</strong>
                              <span className="currency-vip-duration">{durationLabel}</span>
                            </div>
                            <small className="currency-vip-meta">
                              {t`No Discord verification required`}
                            </small>
                          </div>
                          <div className="currency-vip-actions">
                            <button
                              type="button"
                              className={`currency-vip-buy-btn tier-${tierClass}`}
                              disabled={disabled}
                              onClick={() => handleBuyVip(item)}
                            >
                              {btnLabel}
                            </button>
                            {invCatalogItem && (
                              <button
                                type="button"
                                className="currency-vip-store-btn"
                                disabled={busy || !canAfford}
                                title={t`Store in Inventory`}
                                onClick={() => handleBuyToInventory(invCatalogItem.id, invName)}
                              >
                                {buyingItemId === `inv:${invCatalogItem.id}`
                                  ? '...'
                                  : t`+ Inventory`}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="currency-costs-strip">
                <span>{t`Faction`}: 50</span>
                <span>{t`Union`}: 30</span>
                <span>{t`War`}: 90</span>
                <span>{t`Union War`}: 180</span>
              </div>

              {faction && (
                <div className="currency-entity-card">
                  <div className="currency-entity-head">
                    <strong>[{faction.tag}] {faction.name}</strong>
                    <span className="currency-entity-balance">
                      {Number(faction.balance || 0).toLocaleString()} {t`coins`}
                    </span>
                  </div>
                  <small className="currency-entity-meta">
                    {t`Income Tax`}: {faction.taxRate}%
                    {faction.maxTaxRate !== undefined ? ` (${t`max`} ${faction.maxTaxRate}%)` : ''}
                    {` · ${t`Wealth Tax`}: ${Number(faction.wealthTaxRate || 0)}%`}
                    {faction.myTaxExempt ? ` · ${t`Tax Exempt`}` : ''}
                  </small>
                  {faction.isLeader && (
                    <button
                      type="button"
                      className="currency-seize-btn"
                      disabled={busy || !faction.canSeizeToday}
                      title={faction.seizeReason || undefined}
                      onClick={() => handleSeize('faction')}
                    >
                      {faction.canSeizeToday
                        ? `${t`Withdraw Daily 10%`} (+${Number(faction.seizeAmount || 0).toLocaleString()})`
                        : (faction.seizeReason || t`Daily 10% unavailable`)}
                    </button>
                  )}
                </div>
              )}

              {union && (
                <div className="currency-entity-card">
                  <div className="currency-entity-head">
                    <strong>{t`Union`}: {union.name}</strong>
                    <span className="currency-entity-balance">
                      {Number(union.balance || 0).toLocaleString()} {t`coins`}
                    </span>
                  </div>
                  <small className="currency-entity-meta">
                    {t`Today's 1% Member Dues`}: {Number(union.dailyDuesToday || 0).toLocaleString()}
                  </small>
                  {union.isUnionLeader && (
                    <button
                      type="button"
                      className="currency-seize-btn"
                      disabled={busy || !union.canSeizeToday}
                      title={union.seizeReason || undefined}
                      onClick={() => handleSeize('union')}
                    >
                      {union.canSeizeToday
                        ? `${t`Seize Today's Dues`} (+${Number(union.seizeAmount || 0).toLocaleString()})`
                        : (union.seizeReason || t`No seizable daily dues`)}
                    </button>
                  )}
                </div>
              )}

              {(faction || union) && (
                <form className="currency-donate-form" onSubmit={handleDonate}>
                  <div className="currency-donate-row">
                    <select
                      aria-label={t`Donate recipient`}
                      value={donateTarget}
                      onChange={(e) => setDonateTarget(e.currentTarget.value)}
                    >
                      {faction && <option value="faction">{t`Faction`}: [{faction.tag}]</option>}
                      {union && <option value="union">{t`Union`}: {union.name}</option>}
                    </select>
                    <input
                      type="number"
                      min="1"
                      max={Math.max(1, balance)}
                      value={donateAmount}
                      aria-label={t`Donation amount`}
                      onInput={(e) => setDonateAmount(e.currentTarget.value)}
                    />
                    <button type="submit" disabled={busy || balance < 1}>
                      {t`Donate`}
                    </button>
                  </div>
                  <small className="currency-donate-note">
                    {t`Donations to Factions or Unions cannot be withdrawn.`}
                  </small>
                </form>
              )}
            </>
          )}

          {notice && <p className="currency-feedback success" role="status">{notice}</p>}
          {error && <p className="currency-feedback error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
};

export default CurrencyMenu;

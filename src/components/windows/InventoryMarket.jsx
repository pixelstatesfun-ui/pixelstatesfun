/*
 * Unified Player Inventory & Marketplace Window.
 * Accessible from a single left-side quickaccess button.
 * - Inventory tab: stack chests, VIP passes, and timed boosters; open chests
 *   with live reward reveal; activate VIP passes & boosters; list items for gold.
 * - Marketplace tab: browse/filter/sort active player listings, buy items for gold,
 *   and manage/cancel your own active listings.
 */
/* eslint-disable max-len */

import {
  useCallback, useEffect, useMemo, useState,
} from 'preact/hooks';
import { lazy as preactLazy, Suspense } from 'preact/compat';
import { t } from 'ttag';
import { useDispatch, useSelector, shallowEqual } from '../../store/react-redux/index.js';
import { fetchMe } from '../../store/actions/thunks.js';
import { api } from '../../utils/utag.js';
import {
  CHEST_DEFINITIONS,
  ITEM_CATEGORIES,
  ITEM_LIST,
  formatChancePercent,
  isBoostActive,
} from '../../utils/inventoryAndChests.js';
import { isSystemTreasuryAdmin } from '../../utils/systemTreasury.js';

const Blackjack = preactLazy(
  () => import(/* webpackChunkName: "blackjack" */ './Blackjack.jsx'),
);
const Roulette = preactLazy(
  () => import(/* webpackChunkName: "roulette" */ './Roulette.jsx'),
);

async function fetchInvJson(url, options = {}) {
  const res = await fetch(api`${url}`, {
    credentials: 'include',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || t`Request failed.`);
  }
  return data;
}

function isTurkishUi() {
  const ssvLang = typeof window !== 'undefined' ? (window.ssv?.lang || '') : '';
  const htmlLang = typeof document !== 'undefined' ? (document.documentElement?.lang || '') : '';
  if ((ssvLang || htmlLang).toLowerCase().startsWith('tr')) return true;
  return t`Inventory` === 'Envanter' || t`Shop` === 'Mağaza';
}

function getItemDisplayName(item, tr) {
  if (!item) return '';
  return tr ? (item.nameTr || item.name) : item.name;
}

function getItemDisplayDesc(item, tr) {
  if (!item) return '';
  return tr ? (item.descriptionTr || item.description) : item.description;
}

function formatRemaining(expiresAt) {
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

const ItemGlyph = ({ itemId }) => {
  if (itemId === 'chest_broken') {
    return (
      <svg viewBox="0 0 28 28" className="inv-item-svg" aria-hidden="true">
        <rect x="4" y="8" width="20" height="14" rx="2.5" fill="#785233" stroke="#d6b48a" strokeWidth="1.5" />
        <path d="M4 13.5h20M11 8l2 5.5-1.5 8.5" stroke="#452712" strokeWidth="1.5" fill="none" />
        <rect x="12" y="11.5" width="4" height="4" rx="0.8" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
      </svg>
    );
  }
  if (itemId === 'chest_old_bundle') {
    return (
      <svg viewBox="0 0 28 28" className="inv-item-svg" aria-hidden="true">
        <rect x="3.5" y="8" width="21" height="14.5" rx="3" fill="#92400e" stroke="#fbbf24" strokeWidth="1.6" />
        <path d="M3.5 13.5h21M9 8v14.5M19 8v14.5" stroke="#f59e0b" strokeWidth="1.3" opacity="0.85" />
        <rect x="11.5" y="11.5" width="5" height="4.5" rx="1" fill="#fde68a" stroke="#78350f" strokeWidth="1" />
      </svg>
    );
  }
  if (itemId === 'chest_treasure') {
    return (
      <svg viewBox="0 0 28 28" className="inv-item-svg" aria-hidden="true">
        <path d="M4 11l2-5h16l2 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V11z" fill="#b45309" stroke="#fde047" strokeWidth="1.7" />
        <path d="M4 13h20" stroke="#fef08a" strokeWidth="1.7" />
        <polygon points="14,7.2 15.3,10 18.2,10.3 16,12.2 16.7,15 14,13.5 11.3,15 12,12.2 9.8,10.3 12.7,10" fill="#fef08a" />
      </svg>
    );
  }
  if (itemId === 'boost_cd_10_1h') {
    return (
      <svg viewBox="0 0 28 28" className="inv-item-svg" aria-hidden="true">
        <circle cx="14" cy="14" r="10.5" fill="#0f766e" stroke="#5eead4" strokeWidth="1.6" />
        <path d="M15.5 6.5L9.5 15h4.5l-1.5 6.5L19 13h-4.5l1-6.5z" fill="#ccfbf1" />
      </svg>
    );
  }
  if (itemId === 'boost_brush_13_1h') {
    return (
      <svg viewBox="0 0 28 28" className="inv-item-svg" aria-hidden="true">
        <rect x="4" y="4" width="20" height="20" rx="3" fill="#4338ca" stroke="#a5b4fc" strokeWidth="1.6" />
        <path d="M9 4v20M14 4v20M19 4v20M4 9h20M4 14h20M4 19h20" stroke="#e0e7ff" strokeWidth="1" opacity="0.7" />
        <rect x="10.5" y="10.5" width="7" height="7" rx="1" fill="#facc15" />
      </svg>
    );
  }
  // VIP passes
  const fill = itemId === 'vip_emperor_1h'
    ? '#b45309'
    : (itemId === 'vip_king_1h' ? '#7c3aed' : '#0369a1');
  const stroke = itemId === 'vip_emperor_1h'
    ? '#fde047'
    : (itemId === 'vip_king_1h' ? '#ddd6fe' : '#bae6fd');
  return (
    <svg viewBox="0 0 28 28" className="inv-item-svg" aria-hidden="true">
      <path
        d="M4 20l2-11 4.8 4.2L14 7l3.2 6.2L22 9l2 11H4z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <rect x="5" y="20" width="18" height="3" rx="1" fill={stroke} />
    </svg>
  );
};

const InventoryMarket = () => {
  const dispatch = useDispatch();
  const [isLoggedIn, userId] = useSelector((state) => [
    Boolean(state.user?.name),
    Number(state.user?.id || 0),
  ], shallowEqual);

  const [activeTab, setActiveTab] = useState('inventory');
  const [activeGameTab, setActiveGameTab] = useState('blackjack');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Inventory state
  const [balance, setBalance] = useState(0);
  const [systemTreasuryBalance, setSystemTreasuryBalance] = useState(null);
  const [inventoryItems, setInventoryItems] = useState([]);
  const isTreasuryAdmin = isSystemTreasuryAdmin(userId);
  const [activeBoosts, setActiveBoosts] = useState({
    cdBoostActive: false,
    cdBoostExpires: null,
    brush13Active: false,
    brush13Expires: null,
  });
  const [vip, setVip] = useState({ tier: 0, expiresAt: null, isPermanent: false });
  const [lastReveal, setLastReveal] = useState(null);

  // Inline sell form state
  const [sellItemId, setSellItemId] = useState('');
  const [sellQty, setSellQty] = useState('1');
  const [sellPrice, setSellPrice] = useState('');

  // Marketplace state
  const [listings, setListings] = useState([]);
  const [myListings, setMyListings] = useState([]);
  const [marketFilterItem, setMarketFilterItem] = useState('');
  const [marketSort, setMarketSort] = useState('newest');

  const tr = isTurkishUi();

  const loadInventory = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    try {
      const data = await fetchInvJson('/api/factions/inventory/me');
      setBalance(Number(data.balance || 0));
      setSystemTreasuryBalance(
        data.systemTreasury ? Number(data.systemTreasury.balance || 0) : null,
      );
      setInventoryItems(Array.isArray(data.items) ? data.items : []);
      setActiveBoosts(data.activeBoosts || {
        cdBoostActive: false,
        cdBoostExpires: null,
        brush13Active: false,
        brush13Expires: null,
      });
      setVip(data.vip || { tier: 0, expiresAt: null, isPermanent: false });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn]);

  const loadMarketplace = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (marketFilterItem) params.set('itemId', marketFilterItem);
      if (marketSort) params.set('sort', marketSort);
      const data = await fetchInvJson(`/api/factions/marketplace/listings?${params.toString()}`);
      setListings(Array.isArray(data.listings) ? data.listings : []);
      setMyListings(Array.isArray(data.myListings) ? data.myListings : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, marketFilterItem, marketSort]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    void loadInventory();
    const onRefresh = () => {
      void loadInventory();
      if (activeTab === 'market') {
        void loadMarketplace();
      }
    };
    window.addEventListener('economyupdate', onRefresh);
    window.addEventListener('inventoryupdate', onRefresh);
    return () => {
      window.removeEventListener('economyupdate', onRefresh);
      window.removeEventListener('inventoryupdate', onRefresh);
    };
  }, [isLoggedIn, loadInventory, loadMarketplace, activeTab]);

  useEffect(() => {
    if (isLoggedIn && activeTab === 'market') {
      void loadMarketplace();
    }
  }, [isLoggedIn, activeTab, loadMarketplace]);

  const cdBoostActive = useMemo(
    () => isBoostActive(activeBoosts?.cdBoostExpires),
    [activeBoosts?.cdBoostExpires],
  );
  const brush13Active = useMemo(
    () => isBoostActive(activeBoosts?.brush13Expires),
    [activeBoosts?.brush13Expires],
  );

  const handleOpenChest = async (chestId) => {
    setBusyKey(`open:${chestId}`);
    setError('');
    setNotice('');
    try {
      const res = await fetchInvJson('/api/factions/inventory/open-chest', {
        method: 'POST',
        body: JSON.stringify({ chestId }),
      });
      setLastReveal({
        chestId,
        chest: CHEST_DEFINITIONS[chestId],
        drop: res.drop,
        remainingChests: res.remainingChests,
        rareAnnouncement: res.rareAnnouncement,
      });
      if (res.systemTreasury && Number.isFinite(Number(res.systemTreasury.balance))) {
        setSystemTreasuryBalance(Number(res.systemTreasury.balance));
      }
      if (res.rareAnnouncement) {
        window.dispatchEvent(new CustomEvent('raredropannounced', {
          detail: res.rareAnnouncement,
        }));
      }
      await loadInventory();
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleUseItem = async (entry) => {
    setBusyKey(`use:${entry.itemId}`);
    setError('');
    setNotice('');
    try {
      await fetchInvJson('/api/factions/inventory/use-item', {
        method: 'POST',
        body: JSON.stringify({ itemId: entry.itemId }),
      });
      const label = getItemDisplayName(entry.item, tr);
      setNotice(t`${label} activated!`);
      await loadInventory();
      dispatch(fetchMe());
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleCreateListing = async (evt, entry) => {
    evt.preventDefault();
    const qty = Math.floor(Number(sellQty) || 0);
    const price = Math.floor(Number(sellPrice) || 0);
    if (qty < 1 || qty > entry.quantity) {
      setError(t`Enter a valid quantity.`);
      return;
    }
    if (price < 1) {
      setError(t`Enter a valid gold price.`);
      return;
    }
    setBusyKey(`sell:${entry.itemId}`);
    setError('');
    setNotice('');
    try {
      await fetchInvJson('/api/factions/marketplace/list', {
        method: 'POST',
        body: JSON.stringify({
          itemId: entry.itemId,
          quantity: qty,
          totalPrice: price,
        }),
      });
      const label = getItemDisplayName(entry.item, tr);
      setNotice(t`Listed ${qty}x ${label} on the Marketplace for ${price} coins.`);
      setSellItemId('');
      setSellQty('1');
      setSellPrice('');
      await Promise.all([loadInventory(), loadMarketplace()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleBuyListing = async (listing) => {
    setBusyKey(`buy:${listing.id}`);
    setError('');
    setNotice('');
    try {
      await fetchInvJson('/api/factions/marketplace/buy', {
        method: 'POST',
        body: JSON.stringify({ listingId: listing.id }),
      });
      const label = getItemDisplayName(listing.item, tr);
      const purchasedQty = listing.quantity;
      setNotice(t`Purchased ${purchasedQty}x ${label}! Item added to your Inventory.`);
      await Promise.all([loadInventory(), loadMarketplace()]);
      window.dispatchEvent(new CustomEvent('economyupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleCancelListing = async (listing) => {
    setBusyKey(`cancel:${listing.id}`);
    setError('');
    setNotice('');
    try {
      await fetchInvJson('/api/factions/marketplace/cancel', {
        method: 'POST',
        body: JSON.stringify({ listingId: listing.id }),
      });
      setNotice(t`Listing cancelled and items returned to your Inventory.`);
      await Promise.all([loadInventory(), loadMarketplace()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  if (!isLoggedIn) {
    return (
      <div className="inv-market-window">
        <div className="inv-empty-state">
          <h3>{t`Inventory & Market`}</h3>
          <p>{t`Please log in to access your Inventory and the Player Marketplace.`}</p>
        </div>
      </div>
    );
  }

  const vipLabel = vip.tier >= 3
    ? 'EmperorVIP'
    : (vip.tier === 2 ? 'KingVIP' : (vip.tier === 1 ? 'PrinceVIP' : ''));

  return (
    <div className="inv-market-window">
      <div className="inv-market-header">
        <div className="inv-market-tabs" role="tablist" aria-label={t`Inventory & Market`}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inventory'}
            className={`inv-tab-btn${activeTab === 'inventory' ? ' active' : ''}`}
            onClick={() => {
              setActiveTab('inventory');
              setError('');
              setNotice('');
              void loadInventory();
            }}
          >
            {t`Inventory`}
            {inventoryItems.length > 0 && (
              <span className="inv-tab-count">
                {inventoryItems.reduce((sum, it) => sum + it.quantity, 0)}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'market'}
            className={`inv-tab-btn${activeTab === 'market' ? ' active' : ''}`}
            onClick={() => {
              setActiveTab('market');
              setError('');
              setNotice('');
              void loadMarketplace();
            }}
          >
            {t`Marketplace`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'games'}
            className={`inv-tab-btn${activeTab === 'games' ? ' active' : ''}`}
            onClick={() => {
              setActiveTab('games');
              setError('');
              setNotice('');
            }}
          >
            {t`Games`}
          </button>
        </div>

        <div className="inv-market-wallet">
          {isTreasuryAdmin && systemTreasuryBalance !== null && (
            <>
              <span className="inv-wallet-label">{tr ? 'Sistem Kasası' : t`System Treasury`}</span>
              <strong className="inv-wallet-coins">{systemTreasuryBalance.toLocaleString()}</strong>
            </>
          )}
          <span className="inv-wallet-label">{t`Balance`}</span>
          <strong className="inv-wallet-coins">{balance.toLocaleString()}</strong>
          <button
            type="button"
            className="inv-refresh-btn"
            disabled={loading}
            onClick={() => {
              void loadInventory();
              if (activeTab === 'market') void loadMarketplace();
            }}
          >
            {loading ? '...' : t`Refresh`}
          </button>
        </div>
      </div>

      {activeTab !== 'games' && (vip.tier > 0 || cdBoostActive || brush13Active) && (
        <div className="inv-active-boosts-bar">
          {vip.tier > 0 && (
            <div className="inv-active-boost-chip tier-vip">
              <span>{vipLabel}</span>
              <strong>{vip.isPermanent ? t`Permanent` : formatRemaining(vip.expiresAt)}</strong>
            </div>
          )}
          {cdBoostActive && (
            <div className="inv-active-boost-chip tier-cd">
              <span>{t`-10% Final CD`}</span>
              <strong>{formatRemaining(activeBoosts.cdBoostExpires)}</strong>
            </div>
          )}
          {brush13Active && (
            <div className="inv-active-boost-chip tier-brush">
              <span>{t`13x13 Brush`}</span>
              <strong>{formatRemaining(activeBoosts.brush13Expires)}</strong>
            </div>
          )}
        </div>
      )}

      {notice && <p className="inv-feedback success" role="status">{notice}</p>}
      {error && <p className="inv-feedback error" role="alert">{error}</p>}

      {activeTab === 'games' ? (
        <div className="inv-games-panel">
          <div className="inv-games-subtabs" role="tablist" aria-label={t`Games`}>
            <button
              type="button"
              role="tab"
              aria-selected={activeGameTab === 'blackjack'}
              className={`inv-game-subtab${activeGameTab === 'blackjack' ? ' active' : ''}`}
              onClick={() => setActiveGameTab('blackjack')}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M12 2.5C9.4 6.2 5 9.3 5 13.1c0 2.5 1.9 4.2 4.1 4.2 1.1 0 2-.4 2.5-1.1-.1 1.6-.6 3-1.8 4.1h4.4c-1.2-1.1-1.7-2.5-1.8-4.1.5.7 1.4 1.1 2.5 1.1 2.2 0 4.1-1.7 4.1-4.2 0-3.8-4.4-6.9-7-10.6z" />
              </svg>
              <span>Blackjack</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeGameTab === 'roulette'}
              className={`inv-game-subtab${activeGameTab === 'roulette' ? ' active' : ''}`}
              onClick={() => setActiveGameTab('roulette')}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="4" />
                <path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3.5 3.5M14.9 14.9l3.5 3.5M18.4 5.6l-3.5 3.5M9.1 14.9l-3.5 3.5" />
                <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
              </svg>
              <span>{t`Roulette`}</span>
            </button>
          </div>
          <div className="inv-games-stage">
            <Suspense fallback={<p className="inv-games-loading">{t`Loading...`}</p>}>
              {activeGameTab === 'blackjack' ? <Blackjack /> : <Roulette />}
            </Suspense>
          </div>
        </div>
      ) : activeTab === 'inventory' ? (
        <div className="inv-panel">
          {lastReveal && (
            <div className={`inv-chest-reveal${lastReveal.drop.isProfit ? ' profit' : ''}${lastReveal.drop.rewardType === 'nothing' ? ' empty' : ''}`}>
              <div className="inv-reveal-body">
                <small className="inv-reveal-chest-name">
                  {tr ? lastReveal.chest?.nameTr : lastReveal.chest?.name}
                  {' · '}
                  %{formatChancePercent(lastReveal.drop.chance)}
                </small>
                <strong className="inv-reveal-reward">
                  {lastReveal.drop.rewardType === 'nothing'
                    ? t`Empty chest — better luck next time!`
                    : (tr ? lastReveal.drop.labelTr : lastReveal.drop.label)}
                </strong>
              </div>
              <div className="inv-reveal-actions">
                {lastReveal.remainingChests > 0 && (
                  <button
                    type="button"
                    className="inv-btn-primary"
                    disabled={Boolean(busyKey)}
                    onClick={() => handleOpenChest(lastReveal.chestId)}
                  >
                    {(() => {
                      const remainingChests = lastReveal.remainingChests;
                      return busyKey === `open:${lastReveal.chestId}`
                        ? t`Opening...`
                        : t`Open Another (${remainingChests})`;
                    })()}
                  </button>
                )}
                <button
                  type="button"
                  className="inv-btn-ghost"
                  onClick={() => setLastReveal(null)}
                >
                  {t`Close`}
                </button>
              </div>
            </div>
          )}

          {inventoryItems.length === 0 ? (
            <div className="inv-empty-state">
              <h4>{t`Your inventory is empty`}</h4>
              <p>{t`Buy treasure chests or stackable VIP passes from the Shop, or purchase items from other players in the Marketplace.`}</p>
            </div>
          ) : (
            <div className="inv-grid">
              {inventoryItems.map((entry) => {
                const { item, itemId, quantity } = entry;
                const isChest = item.category === ITEM_CATEGORIES.CHEST;
                const isCdBlocked = itemId === 'boost_cd_10_1h' && cdBoostActive;
                const isSelling = sellItemId === itemId;
                const displayName = getItemDisplayName(item, tr);
                const displayDesc = getItemDisplayDesc(item, tr);

                return (
                  <div key={itemId} className={`inv-card rarity-${item.rarity || 'common'}`}>
                    <div className="inv-card-top">
                      <div className="inv-card-icon">
                        <ItemGlyph itemId={itemId} />
                      </div>
                      <div className="inv-card-meta">
                        <div className="inv-card-title-row">
                          <strong>{displayName}</strong>
                          <span className="inv-card-qty">×{quantity}</span>
                        </div>
                        <small>{displayDesc}</small>
                      </div>
                    </div>

                    <div className="inv-card-actions">
                      {isChest ? (
                        <button
                          type="button"
                          className="inv-btn-primary"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleOpenChest(itemId)}
                        >
                          {busyKey === `open:${itemId}` ? t`Opening...` : t`Open`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="inv-btn-primary"
                          disabled={Boolean(busyKey) || isCdBlocked}
                          title={isCdBlocked ? t`A 10% cooldown reducer is already active.` : undefined}
                          onClick={() => handleUseItem(entry)}
                        >
                          {busyKey === `use:${itemId}`
                            ? t`Using...`
                            : (isCdBlocked ? t`Already Active` : t`Use`)}
                        </button>
                      )}
                      <button
                        type="button"
                        className="inv-btn-secondary"
                        disabled={Boolean(busyKey)}
                        onClick={() => {
                          if (isSelling) {
                            setSellItemId('');
                          } else {
                            setSellItemId(itemId);
                            setSellQty('1');
                            setSellPrice(String(item.referenceValue || 50));
                          }
                        }}
                      >
                        {isSelling ? t`Cancel` : t`Sell on Market`}
                      </button>
                    </div>

                    {isSelling && (
                      <form
                        className="inv-sell-form"
                        onSubmit={(evt) => handleCreateListing(evt, entry)}
                      >
                        <label>
                          <span>{t`Qty`}</span>
                          <input
                            type="number"
                            min="1"
                            max={quantity}
                            value={sellQty}
                            onInput={(e) => setSellQty(e.currentTarget.value)}
                          />
                        </label>
                        <label>
                          <span>{t`Total Gold`}</span>
                          <input
                            type="number"
                            min="1"
                            max="10000000"
                            value={sellPrice}
                            onInput={(e) => setSellPrice(e.currentTarget.value)}
                          />
                        </label>
                        <button
                          type="submit"
                          className="inv-btn-confirm"
                          disabled={Boolean(busyKey)}
                        >
                          {busyKey === `sell:${itemId}` ? '...' : t`List`}
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="market-panel">
          <div className="market-controls">
            <select
              aria-label={t`Filter by item`}
              value={marketFilterItem}
              onChange={(e) => setMarketFilterItem(e.currentTarget.value)}
            >
              <option value="">{t`All Items`}</option>
              {ITEM_LIST.map((it) => (
                <option key={it.id} value={it.id}>
                  {getItemDisplayName(it, tr)}
                </option>
              ))}
            </select>
            <select
              aria-label={t`Sort listings`}
              value={marketSort}
              onChange={(e) => setMarketSort(e.currentTarget.value)}
            >
              <option value="newest">{t`Newest`}</option>
              <option value="price_asc">{t`Lowest Price`}</option>
              <option value="price_desc">{t`Highest Price`}</option>
              <option value="unit_asc">{t`Best Unit Price`}</option>
            </select>
          </div>

          {myListings.length > 0 && (
            <div className="market-section">
              <h4>{t`My Active Listings`} ({myListings.length})</h4>
              <div className="market-list">
                {myListings.map((listing) => (
                  <div key={`mine-${listing.id}`} className="market-row mine">
                    <div className="market-row-item">
                      <ItemGlyph itemId={listing.itemId} />
                      <div>
                        <strong>
                          {getItemDisplayName(listing.item, tr)} ×{listing.quantity}
                        </strong>
                        <small>{listing.totalPrice.toLocaleString()} {t`coins`}</small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="inv-btn-danger"
                      disabled={Boolean(busyKey)}
                      onClick={() => handleCancelListing(listing)}
                    >
                      {busyKey === `cancel:${listing.id}` ? '...' : t`Cancel`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="market-section">
            <h4>{t`Active Listings`}</h4>
            {listings.length === 0 ? (
              <div className="inv-empty-state">
                <p>{t`No active listings right now. Sell items from your Inventory tab to create the first offer.`}</p>
              </div>
            ) : (
              <div className="market-list">
                {listings.map((listing) => {
                  const isMine = listing.isMine || listing.sellerId === userId;
                  const canAfford = balance >= listing.totalPrice;
                  const unitPrice = listing.quantity > 1
                    ? Math.round((listing.totalPrice / listing.quantity) * 10) / 10
                    : null;

                  return (
                    <div key={listing.id} className={`market-row rarity-${listing.item?.rarity || 'common'}`}>
                      <div className="market-row-item">
                        <ItemGlyph itemId={listing.itemId} />
                        <div>
                          <strong>
                            {getItemDisplayName(listing.item, tr)} ×{listing.quantity}
                          </strong>
                          <small>
                            {t`Seller`}: {listing.sellerName}
                            {unitPrice !== null ? ` · ${unitPrice.toLocaleString()}/${t`ea`}` : ''}
                          </small>
                        </div>
                      </div>
                      <div className="market-row-buy">
                        <strong className="market-price">
                          {listing.totalPrice.toLocaleString()}
                        </strong>
                        {isMine ? (
                          <button
                            type="button"
                            className="inv-btn-danger"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleCancelListing(listing)}
                          >
                            {busyKey === `cancel:${listing.id}` ? '...' : t`Cancel`}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="inv-btn-primary"
                            disabled={Boolean(busyKey) || !canAfford}
                            onClick={() => handleBuyListing(listing)}
                          >
                            {busyKey === `buy:${listing.id}` ? t`Buying...` : t`Buy`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default InventoryMarket;

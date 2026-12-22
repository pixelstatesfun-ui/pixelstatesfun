/*
 * Player Profile Showcase: Biography, Achievements, and Badges.
 * Used in editable mode inside UserArea and read-only mode inside User.
 */

import { useState, useEffect, useCallback, useMemo } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';

import useLink from './hooks/link.js';
import { api, cdn } from '../utils/utag.js';
import {
  MAX_PINNED_ACHIEVEMENTS,
  MAX_PINNED_BADGES,
  MAX_PROFILE_BIO_LENGTH,
} from '../utils/profileAchievements.js';
import {
  FACTION_IDEOLOGIES,
  IDEOLOGY_BY_ID,
  getCultureById,
  getCultureThemeStyle,
  getGovernmentById,
  getIdeologyById,
  getLocalizedFactionRankTitle,
  getLocalizedFactionRoleTitle,
  getSubIdeologyById,
} from '../utils/factionGovernance.js';
import FactionGovernanceEmblem from './FactionGovernanceEmblem.jsx';

function getAchievementMeta(id) {
  switch (id) {
    case 'pixels_100':
      return {
        title: t`First Steps`,
        desc: t`Place 100 pixels on the canvas`,
      };
    case 'pixels_10k':
      return {
        title: t`Cartographer`,
        desc: t`Place 10,000 pixels on the canvas`,
      };
    case 'pixels_100k':
      return {
        title: t`Master Painter`,
        desc: t`Place 100,000 pixels on the canvas`,
      };
    case 'pixels_500k':
      return {
        title: t`Grand Architect`,
        desc: t`Place 500,000 pixels on the canvas`,
      };
    case 'pixels_1m':
      return {
        title: t`Pixel Legend`,
        desc: t`Place 1,000,000 pixels on the canvas`,
      };
    case 'daily_1k':
      return {
        title: t`Daily Sprinter`,
        desc: t`Place 1,000 pixels in a single day`,
      };
    case 'coins_100':
      return {
        title: t`Coin Collector`,
        desc: t`Hold 100 coins in your balance`,
      };
    case 'coins_1000':
      return {
        title: t`Treasury Baron`,
        desc: t`Hold 1,000 coins in your balance`,
      };
    case 'faction_member':
      return {
        title: t`Faction Citizen`,
        desc: t`Join a faction`,
      };
    case 'faction_leader':
      return {
        title: t`State Founder`,
        desc: t`Found or lead a faction`,
      };
    case 'war_veteran':
      return {
        title: t`War Veteran`,
        desc: t`Participate in a faction war`,
      };
    case 'veteran_30d':
      return {
        title: t`Seasoned Citizen`,
        desc: t`Account active for 30 days`,
      };
    case 'veteran_180d':
      return {
        title: t`Old Guard`,
        desc: t`Account active for 180 days`,
      };
    case 'royal_patron':
      return {
        title: t`Royal Patron`,
        desc: t`Support PixelStates as a VIP member`,
      };
    case 'badge_collector':
      return {
        title: t`Badge Collector`,
        desc: t`Earn 3 or more profile badges`,
      };
    default:
      return { title: id, desc: '' };
  }
}

function getRarityLabel(rarity) {
  switch (rarity) {
    case 'legendary':
      return t`Legendary`;
    case 'epic':
      return t`Epic`;
    case 'rare':
      return t`Rare`;
    case 'uncommon':
      return t`Uncommon`;
    default:
      return t`Common`;
  }
}

const ProfileShowcase = ({
  uid,
  editable = false,
  fallbackBadges = [],
}) => {
  const link = useLink();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Bio editor state
  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');

  // Personal ideology editor state
  const [editingIdeology, setEditingIdeology] = useState(false);
  const [ideologyDraft, setIdeologyDraft] = useState('');
  const [subIdeologyDraft, setSubIdeologyDraft] = useState('');

  // Showcase manager drawer state
  const [manageMode, setManageMode] = useState(null); // null | 'achievements' | 'badges'
  const [pinnedAchDraft, setPinnedAchDraft] = useState([]);
  const [pinnedBadgeDraft, setPinnedBadgeDraft] = useState([]);
  const [showAllPublicBadges, setShowAllPublicBadges] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!editable && !uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const endpoint = editable
        ? api`/api/factions/profile/me`
        : api`/api/factions/profile/${uid}`;
      const res = await fetch(endpoint, { credentials: 'include' });
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const json = await res.json();
      setData(json);
      setBioDraft(json.bio || '');
      setIdeologyDraft(json.ideology || '');
      setSubIdeologyDraft(json.subIdeology || '');
      setPinnedAchDraft(Array.isArray(json.pinnedAchievements) ? json.pinnedAchievements : []);
      setPinnedBadgeDraft(Array.isArray(json.pinnedBadges) ? json.pinnedBadges : []);
    } catch {
      // Fall back gracefully to existing badges if endpoint unreachable
    } finally {
      setLoading(false);
    }
  }, [editable, uid]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const saveShowcaseUpdate = useCallback(async (patch, successText) => {
    setSaving(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await fetch(api`/api/factions/profile/me`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || t`Failed to save profile changes.`);
        return false;
      }
      setData(json);
      setBioDraft(json.bio || '');
      setIdeologyDraft(json.ideology || '');
      setSubIdeologyDraft(json.subIdeology || '');
      setPinnedAchDraft(Array.isArray(json.pinnedAchievements) ? json.pinnedAchievements : []);
      setPinnedBadgeDraft(Array.isArray(json.pinnedBadges) ? json.pinnedBadges : []);
      if (successText) {
        setStatusMsg(successText);
      }
      return true;
    } catch {
      setError(t`Network error while saving profile.`);
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const handleSaveBio = useCallback(async (evt) => {
    evt.preventDefault();
    const ok = await saveShowcaseUpdate(
      { bio: bioDraft },
      t`Biography updated.`,
    );
    if (ok) {
      setEditingBio(false);
    }
  }, [bioDraft, saveShowcaseUpdate]);

  const handleSelectPersonalIdeology = useCallback((nextId) => {
    setIdeologyDraft(nextId);
    const ideoObj = IDEOLOGY_BY_ID[nextId];
    if (!ideoObj) {
      setSubIdeologyDraft('');
      return;
    }
    const existingSub = ideoObj.subIdeologies.find((s) => s.id === subIdeologyDraft);
    setSubIdeologyDraft(existingSub ? existingSub.id : (ideoObj.subIdeologies[0]?.id || ''));
  }, [subIdeologyDraft]);

  const handleSaveIdeology = useCallback(async () => {
    const ok = await saveShowcaseUpdate(
      {
        ideology: ideologyDraft || null,
        subIdeology: ideologyDraft ? (subIdeologyDraft || null) : null,
      },
      ideologyDraft ? t`Personal ideology updated.` : t`Personal ideology cleared.`,
    );
    if (ok) {
      setEditingIdeology(false);
    }
  }, [ideologyDraft, subIdeologyDraft, saveShowcaseUpdate]);

  const handleClearIdeology = useCallback(async () => {
    const ok = await saveShowcaseUpdate(
      { ideology: null, subIdeology: null },
      t`Personal ideology cleared.`,
    );
    if (ok) {
      setEditingIdeology(false);
    }
  }, [saveShowcaseUpdate]);

  const togglePinAchievement = useCallback((achId) => {
    setPinnedAchDraft((prev) => {
      if (prev.includes(achId)) {
        return prev.filter((id) => id !== achId);
      }
      if (prev.length >= MAX_PINNED_ACHIEVEMENTS) {
        return prev;
      }
      return [...prev, achId];
    });
  }, []);

  const togglePinBadge = useCallback((badgeId) => {
    const numId = Number(badgeId);
    setPinnedBadgeDraft((prev) => {
      if (prev.includes(numId)) {
        return prev.filter((id) => id !== numId);
      }
      if (prev.length >= MAX_PINNED_BADGES) {
        return prev;
      }
      return [...prev, numId];
    });
  }, []);

  const handleSavePinnedAchievements = useCallback(async () => {
    const ok = await saveShowcaseUpdate(
      { pinnedAchievements: pinnedAchDraft },
      t`Achievement showcase saved.`,
    );
    if (ok) {
      setManageMode(null);
    }
  }, [pinnedAchDraft, saveShowcaseUpdate]);

  const handleSavePinnedBadges = useCallback(async () => {
    const ok = await saveShowcaseUpdate(
      { pinnedBadges: pinnedBadgeDraft },
      t`Badge showcase saved.`,
    );
    if (ok) {
      setManageMode(null);
    }
  }, [pinnedBadgeDraft, saveShowcaseUpdate]);

  const allBadges = useMemo(() => {
    if (data && Array.isArray(data.badges) && data.badges.length > 0) {
      return data.badges;
    }
    return Array.isArray(fallbackBadges) ? fallbackBadges : [];
  }, [data, fallbackBadges]);

  const displayedBadges = useMemo(() => {
    if (showAllPublicBadges) {
      return allBadges;
    }
    if (data && Array.isArray(data.showcasedBadges) && data.showcasedBadges.length > 0) {
      return data.showcasedBadges;
    }
    return allBadges.slice(0, MAX_PINNED_BADGES);
  }, [data, allBadges, showAllPublicBadges]);

  const showcasedAchievements = data?.showcasedAchievements || [];
  const allAchievements = data?.achievements || [];
  const unlockedCount = Number(data?.unlockedCount || 0);
  const totalCount = Number(data?.totalCount || allAchievements.length || 0);
  const bio = data?.bio || '';

  const openBadgeDetail = useCallback((evt, badge) => {
    evt.stopPropagation();
    link('BADGE_DISPLAY', {
      reuse: true,
      target: 'blank',
      args: { id: badge.id },
      title: badge.name,
      width: 300,
      height: 580,
    });
  }, [link]);

  if (data?.isPrivate && !editable) {
    return null;
  }

  const primaryFaction = data?.primaryFaction || null;
  const primaryCulture = primaryFaction ? getCultureById(primaryFaction.culture) : null;
  const primaryIdeology = primaryFaction ? getIdeologyById(primaryFaction.ideology) : null;
  const primarySubIdeology = primaryFaction
    ? getSubIdeologyById(primaryIdeology.id, primaryFaction.subIdeology)
    : null;
  const primaryGovernment = primaryFaction ? getGovernmentById(primaryFaction.governmentType) : null;

  const personalIdeologyId = data?.ideology && IDEOLOGY_BY_ID[data.ideology] ? data.ideology : null;
  const personalIdeology = personalIdeologyId ? IDEOLOGY_BY_ID[personalIdeologyId] : null;
  const personalSubIdeology = personalIdeology && data?.subIdeology
    ? getSubIdeologyById(personalIdeology.id, data.subIdeology)
    : null;
  const draftIdeologyObj = ideologyDraft && IDEOLOGY_BY_ID[ideologyDraft]
    ? IDEOLOGY_BY_ID[ideologyDraft]
    : null;
  const draftSubIdeologyObj = draftIdeologyObj && subIdeologyDraft
    ? getSubIdeologyById(draftIdeologyObj.id, subIdeologyDraft)
    : null;

  return (
    <div className="ps-showcase">
      {error && (
        <p className="ps-showcase-msg ps-showcase-msg-error" role="alert">
          {error}
        </p>
      )}
      {statusMsg && (
        <p className="ps-showcase-msg ps-showcase-msg-ok" role="status">
          {statusMsg}
        </p>
      )}

      {/* Personal Ideology Card (shown to everyone when set; editable on own profile) */}
      {(editable || personalIdeology) && (
        <div
          className={`ps-section ps-personal-ideology-card${personalIdeology ? ' has-ideology' : ''}`}
          style={personalIdeology ? { '--ps-ideo-accent': personalIdeology.accent } : undefined}
        >
          <div className="ps-section-head">
            <h3 className="ps-section-title">{t`Personal Ideology`}</h3>
            {editable && !editingIdeology && (
              <button
                type="button"
                className="ps-link-btn"
                onClick={() => {
                  setError('');
                  setStatusMsg('');
                  setIdeologyDraft(personalIdeology?.id || FACTION_IDEOLOGIES[0].id);
                  setSubIdeologyDraft(
                    personalSubIdeology?.id
                    || (personalIdeology || FACTION_IDEOLOGIES[0]).subIdeologies[0]?.id
                    || '',
                  );
                  setEditingIdeology(true);
                }}
              >
                {personalIdeology ? t`Change Ideology` : t`Choose Ideology`}
              </button>
            )}
          </div>

          {editingIdeology ? (
            <div className="ps-ideo-editor">
              <div className="ps-ideo-grid" role="radiogroup" aria-label={t`Personal Ideology`}>
                {FACTION_IDEOLOGIES.map((ideo) => {
                  const isSelected = ideo.id === ideologyDraft;
                  return (
                    <button
                      key={ideo.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      className={`ps-ideo-option${isSelected ? ' is-selected' : ''}`}
                      style={{ '--ps-ideo-accent': ideo.accent }}
                      disabled={saving}
                      onClick={() => handleSelectPersonalIdeology(ideo.id)}
                    >
                      <span className="ps-ideo-option-thumb">
                        <img
                          src={ideo.portraitUrl}
                          alt=""
                          loading="lazy"
                          style={{ objectPosition: ideo.portraitPosition }}
                        />
                      </span>
                      <span className="ps-ideo-option-copy">
                        <span className="ps-ideo-option-head">
                          <FactionGovernanceEmblem
                            emblemId={ideo.emblemId}
                            size={14}
                            color={ideo.accent}
                          />
                          <strong>{ideo.name}</strong>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {draftIdeologyObj && (
                <div className="ps-ideo-sub-block">
                  <div className="ps-ideo-sub-head">
                    <span className="ps-ideo-sub-label">{t`Branch / Sub-Ideology`}</span>
                    <span className="ps-ideo-sub-current">
                      {draftSubIdeologyObj ? draftSubIdeologyObj.name : t`General`}
                    </span>
                  </div>
                  <div className="ps-ideo-sub-list" role="radiogroup" aria-label={t`Sub-Ideology`}>
                    {draftIdeologyObj.subIdeologies.map((sub) => {
                      const isActive = sub.id === subIdeologyDraft;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          role="radio"
                          aria-checked={isActive}
                          className={`ps-ideo-sub-btn${isActive ? ' is-selected' : ''}`}
                          disabled={saving}
                          onClick={() => setSubIdeologyDraft(sub.id)}
                        >
                          {sub.name}
                        </button>
                      );
                    })}
                  </div>
                  {draftSubIdeologyObj?.description && (
                    <p className="ps-ideo-sub-desc">{draftSubIdeologyObj.description}</p>
                  )}
                </div>
              )}

              <div className="ps-ideo-editor-footer">
                {personalIdeology ? (
                  <button
                    type="button"
                    className="ps-link-btn ps-ideo-clear-btn"
                    disabled={saving}
                    onClick={handleClearIdeology}
                  >
                    {t`Remove`}
                  </button>
                ) : <span />}
                <div className="ps-btn-row">
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    disabled={saving}
                    onClick={() => {
                      setEditingIdeology(false);
                      setIdeologyDraft(personalIdeology?.id || '');
                      setSubIdeologyDraft(personalSubIdeology?.id || '');
                    }}
                  >
                    {t`Cancel`}
                  </button>
                  <button
                    type="button"
                    className="ps-btn-primary"
                    disabled={saving || !ideologyDraft}
                    onClick={handleSaveIdeology}
                  >
                    {saving ? t`Saving...` : t`Save Ideology`}
                  </button>
                </div>
              </div>
            </div>
          ) : personalIdeology ? (
            <div className="ps-ideo-display">
              <div className="ps-ideo-portrait">
                <img
                  src={personalIdeology.portraitUrl}
                  alt={personalIdeology.name}
                  style={{ objectPosition: personalIdeology.portraitPosition }}
                />
                <span className="ps-ideo-portrait-emblem" style={{ color: personalIdeology.accent }}>
                  <FactionGovernanceEmblem emblemId={personalIdeology.emblemId} size={16} />
                </span>
              </div>
              <div className="ps-ideo-identity">
                <div className="ps-ideo-title-row">
                  <strong>{personalIdeology.name}</strong>
                  {personalSubIdeology && (
                    <>
                      <span aria-hidden="true" className="ps-ideo-sep">·</span>
                      <span className="ps-ideo-sub-name">{personalSubIdeology.name}</span>
                    </>
                  )}
                </div>
                <p className="ps-ideo-desc">
                  {personalSubIdeology?.description || personalIdeology.tagline}
                </p>
              </div>
            </div>
          ) : (
            <p className="ps-empty-note">
              {t`No personal ideology chosen yet. Pick your political alignment to display it on your profile.`}
            </p>
          )}
        </div>
      )}

      {/* Faction Allegiance & Governance Card */}
      {primaryFaction && primaryCulture && primaryIdeology && primaryGovernment && (
        <div
          className="ps-section ps-faction-governance-card fc-themed-scope"
          data-faction-culture={primaryCulture.id}
          style={getCultureThemeStyle(primaryCulture.id)}
        >
          <div className="ps-faction-gov-head">
            <div className="ps-faction-gov-emblem" style={{ color: primaryIdeology.accent }}>
              <FactionGovernanceEmblem emblemId={primaryIdeology.emblemId} size={22} />
            </div>
            <div className="ps-faction-gov-identity">
              <div className="ps-faction-gov-title-row">
                <strong>
                  {primaryFaction.tag ? `[${primaryFaction.tag}] ` : ''}
                  {primaryFaction.name}
                </strong>
                <span className="ps-faction-gov-role">
                  {getLocalizedFactionRoleTitle(primaryCulture.id, primaryFaction.role)}
                </span>
              </div>
              <div className="ps-faction-gov-meta">
                <span>{getLocalizedFactionRankTitle(primaryCulture.id, primaryFaction.rankCode, primaryFaction.rankTitle)}</span>
                <span aria-hidden="true">·</span>
                <span>{primaryCulture.name}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {primaryIdeology.name}
                  {primarySubIdeology ? ` (${primarySubIdeology.name})` : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>{primaryGovernment.name}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Biography Section */}
      {(editable || bio) && (
        <div className="ps-section ps-bio-section">
          <div className="ps-section-head">
            <h3 className="ps-section-title">{t`Biography`}</h3>
            {editable && !editingBio && (
              <button
                type="button"
                className="ps-link-btn"
                onClick={() => {
                  setError('');
                  setStatusMsg('');
                  setBioDraft(bio);
                  setEditingBio(true);
                }}
              >
                {bio ? t`Edit Bio` : t`Add Bio`}
              </button>
            )}
          </div>

          {editingBio ? (
            <form className="ps-bio-form" onSubmit={handleSaveBio}>
              <textarea
                className="ps-bio-textarea"
                rows={3}
                maxLength={MAX_PROFILE_BIO_LENGTH}
                value={bioDraft}
                placeholder={t`Tell other players about yourself, your faction, or your pixel art...`}
                onInput={(evt) => setBioDraft(evt.currentTarget.value)}
                disabled={saving}
              />
              <div className="ps-bio-footer">
                <span className="ps-char-count">
                  {bioDraft.length} / {MAX_PROFILE_BIO_LENGTH}
                </span>
                <div className="ps-btn-row">
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    disabled={saving}
                    onClick={() => {
                      setEditingBio(false);
                      setBioDraft(bio);
                    }}
                  >
                    {t`Cancel`}
                  </button>
                  <button
                    type="submit"
                    className="ps-btn-primary"
                    disabled={saving}
                  >
                    {saving ? t`Saving...` : t`Save Bio`}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className={`ps-bio-body${bio ? '' : ' is-empty'}`}>
              {bio || t`No biography written yet.`}
            </div>
          )}
        </div>
      )}

      {/* Achievements Showcase */}
      {(editable || showcasedAchievements.length > 0) && (
        <div className="ps-section ps-achievements-section">
          <div className="ps-section-head">
            <div className="ps-section-title-group">
              <h3 className="ps-section-title">{t`Achievements`}</h3>
              {totalCount > 0 && (
                <span className="ps-section-meta">
                  {unlockedCount} / {totalCount}
                </span>
              )}
            </div>
            {editable && (
              <button
                type="button"
                className="ps-link-btn"
                onClick={() => {
                  setError('');
                  setStatusMsg('');
                  if (manageMode === 'achievements') {
                    setManageMode(null);
                  } else {
                    setPinnedAchDraft(
                      Array.isArray(data?.pinnedAchievements) ? data.pinnedAchievements : [],
                    );
                    setManageMode('achievements');
                  }
                }}
              >
                {manageMode === 'achievements' ? t`Close` : t`All & Pin`}
              </button>
            )}
          </div>

          {loading && !data ? (
            <p className="ps-empty-note">{t`Loading achievements...`}</p>
          ) : showcasedAchievements.length > 0 ? (
            <div className="ps-achievement-grid">
              {showcasedAchievements.map((ach) => {
                const meta = getAchievementMeta(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`ps-ach-tile rarity-${ach.rarity}`}
                    title={`${meta.title} — ${meta.desc}`}
                  >
                    <span className="ps-ach-symbol" aria-hidden="true">
                      {ach.symbol}
                    </span>
                    <div className="ps-ach-info">
                      <strong className="ps-ach-name">{meta.title}</strong>
                      <span className="ps-ach-desc">{meta.desc}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="ps-empty-note">
              {t`Place pixels, join factions, and explore the canvas to unlock achievements.`}
            </p>
          )}

          {editable && manageMode === 'achievements' && (
            <div className="ps-manage-drawer">
              <div className="ps-manage-head">
                <span className="ps-manage-hint">
                  {t`Select up to ${MAX_PINNED_ACHIEVEMENTS} unlocked achievements to showcase on your profile`}:
                  {' '}
                  <strong>{pinnedAchDraft.length}/{MAX_PINNED_ACHIEVEMENTS}</strong>
                </span>
                <button
                  type="button"
                  className="ps-btn-primary"
                  disabled={saving}
                  onClick={handleSavePinnedAchievements}
                >
                  {saving ? t`Saving...` : t`Save Showcase`}
                </button>
              </div>
              <div className="ps-ach-catalog">
                {allAchievements.map((ach) => {
                  const meta = getAchievementMeta(ach.id);
                  const isPinned = pinnedAchDraft.includes(ach.id);
                  const canPinMore = isPinned || pinnedAchDraft.length < MAX_PINNED_ACHIEVEMENTS;
                  return (
                    <div
                      key={ach.id}
                      className={`ps-ach-row rarity-${ach.rarity}${
                        ach.unlocked ? ' is-unlocked' : ' is-locked'
                      }${isPinned ? ' is-pinned' : ''}`}
                    >
                      <span className="ps-ach-symbol" aria-hidden="true">
                        {ach.symbol}
                      </span>
                      <div className="ps-ach-row-main">
                        <div className="ps-ach-row-top">
                          <strong className="ps-ach-name">{meta.title}</strong>
                          <span className={`ps-rarity-label rarity-${ach.rarity}`}>
                            {getRarityLabel(ach.rarity)}
                          </span>
                        </div>
                        <span className="ps-ach-desc">{meta.desc}</span>
                        {!ach.unlocked && (
                          <div className="ps-ach-progress">
                            <div className="ps-ach-progress-bar">
                              <div
                                className="ps-ach-progress-fill"
                                style={{ width: `${ach.progressPct}%` }}
                              />
                            </div>
                            <span className="ps-ach-progress-text">
                              {Number(ach.current || 0).toLocaleString()}
                              {' / '}
                              {Number(ach.target || 0).toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="ps-ach-row-action">
                        {ach.unlocked ? (
                          <button
                            type="button"
                            className={isPinned ? 'ps-pin-btn active' : 'ps-pin-btn'}
                            disabled={saving || !canPinMore}
                            onClick={() => togglePinAchievement(ach.id)}
                          >
                            {isPinned ? t`Pinned` : t`Pin`}
                          </button>
                        ) : (
                          <span className="ps-locked-label">{t`Locked`}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Badges Showcase */}
      {(editable || allBadges.length > 0) && (
        <div className="ps-section ps-badges-section">
          <div className="ps-section-head">
            <div className="ps-section-title-group">
              <h3 className="ps-section-title">{t`Badges`}</h3>
              {allBadges.length > 0 && (
                <span className="ps-section-meta">{allBadges.length}</span>
              )}
            </div>
            <div className="ps-btn-row">
              {allBadges.length > displayedBadges.length && !showAllPublicBadges && (
                <button
                  type="button"
                  className="ps-link-btn"
                  onClick={() => setShowAllPublicBadges(true)}
                >
                  {t`Show All`}
                </button>
              )}
              {showAllPublicBadges && allBadges.length > MAX_PINNED_BADGES && (
                <button
                  type="button"
                  className="ps-link-btn"
                  onClick={() => setShowAllPublicBadges(false)}
                >
                  {t`Show Featured`}
                </button>
              )}
              {editable && allBadges.length > 0 && (
                <button
                  type="button"
                  className="ps-link-btn"
                  onClick={() => {
                    setError('');
                    setStatusMsg('');
                    if (manageMode === 'badges') {
                      setManageMode(null);
                    } else {
                      setPinnedBadgeDraft(
                        Array.isArray(data?.pinnedBadges) ? data.pinnedBadges : [],
                      );
                      setManageMode('badges');
                    }
                  }}
                >
                  {manageMode === 'badges' ? t`Close` : t`Pin Badges`}
                </button>
              )}
            </div>
          </div>

          {displayedBadges.length > 0 ? (
            <div className="ps-badge-showcase">
              {displayedBadges.map((badge) => {
                const shortname = String(badge.name || '').toLowerCase().split(' ').join('');
                return (
                  <button
                    key={badge.id || badge.ts}
                    type="button"
                    className="ps-badge-card"
                    title={badge.description || badge.name}
                    onClick={(evt) => openBadgeDetail(evt, badge)}
                  >
                    <img
                      className={`profilebadge-img ${shortname}`}
                      src={cdn`/badges/thumb/${shortname}.webp`}
                      alt=""
                      onError={(evt) => {
                        evt.currentTarget.style.display = 'none';
                      }}
                    />
                    <span className="ps-badge-name">{badge.name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="ps-empty-note">{t`No badges earned yet.`}</p>
          )}

          {editable && manageMode === 'badges' && allBadges.length > 0 && (
            <div className="ps-manage-drawer">
              <div className="ps-manage-head">
                <span className="ps-manage-hint">
                  {t`Select up to ${MAX_PINNED_BADGES} badges to feature on your profile`}:
                  {' '}
                  <strong>{pinnedBadgeDraft.length}/{MAX_PINNED_BADGES}</strong>
                </span>
                <button
                  type="button"
                  className="ps-btn-primary"
                  disabled={saving}
                  onClick={handleSavePinnedBadges}
                >
                  {saving ? t`Saving...` : t`Save Badges`}
                </button>
              </div>
              <div className="ps-badge-picker">
                {allBadges.map((badge) => {
                  const numId = Number(badge.id);
                  const shortname = String(badge.name || '').toLowerCase().split(' ').join('');
                  const isPinned = pinnedBadgeDraft.includes(numId);
                  const canPinMore = isPinned || pinnedBadgeDraft.length < MAX_PINNED_BADGES;
                  return (
                    <button
                      key={badge.id}
                      type="button"
                      className={`ps-badge-pick-item${isPinned ? ' is-pinned' : ''}`}
                      disabled={saving || !canPinMore}
                      onClick={() => togglePinBadge(numId)}
                    >
                      <img
                        className={`profilebadge-img ${shortname}`}
                        src={cdn`/badges/thumb/${shortname}.webp`}
                        alt=""
                        onError={(evt) => {
                          evt.currentTarget.style.display = 'none';
                        }}
                      />
                      <span className="ps-badge-name">{badge.name}</span>
                      <span className="ps-badge-pick-state">
                        {isPinned ? t`Pinned` : t`Pin`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default memo(ProfileShowcase);

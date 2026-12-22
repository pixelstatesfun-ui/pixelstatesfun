/*
 * Shared Faction Profile loader & controller.
 * Used identically by Faction List (FactionBrowser), Faction Statistics,
 * Diplomatic News, and standalone Faction windows so every faction link opens
 * the exact same up-to-date profile menu with Join/Apply/NAP/Members/Stats.
 */
/* eslint-disable max-len */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { useSelector } from '../../store/react-redux/index.js';
import { t } from 'ttag';
import { api } from '../../utils/utag.js';
import { mergeFactionProfileNaps } from '../../utils/diplomacyRules.js';
import FactionProfileView from './FactionProfileView.jsx';

async function requestJson(route, options = {}) {
  const response = await fetch(api`${route}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || t`Request failed.`);
  return result;
}

const FactionProfilePanel = ({
  factionId = null,
  factionName = null,
  onBack = null,
  backLabel = null,
}) => {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [myFaction, setMyFaction] = useState(null);
  const [myFactions, setMyFactions] = useState([]);
  const [maxFactions, setMaxFactions] = useState(1);
  const [myPermissions, setMyPermissions] = useState(null);
  const [naps, setNaps] = useState([]);
  const [napsEnabled, setNapsEnabled] = useState(false);
  const [submittedApplications, setSubmittedApplications] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const userId = useSelector((state) => state.user.id);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setProfile(null);
    setMyFaction(null);
    setMyFactions([]);
    setMaxFactions(1);
    setMyPermissions(null);
    setNaps([]);
    setError('');

    try {
      let resolvedId = Number.isInteger(Number(factionId)) && Number(factionId) > 0
        ? Number(factionId)
        : null;

      if (!resolvedId && factionName) {
        const params = new URLSearchParams({ name: String(factionName).trim() });
        const resolved = await requestJson(`/api/factions/resolve?${params}`);
        if (resolved?.id) {
          resolvedId = Number(resolved.id);
        }
      }

      if (!resolvedId) {
        throw new Error(t`Faction not found.`);
      }

      const [profileResult, napStatusResult] = await Promise.all([
        requestJson(`/api/factions/${resolvedId}/profile`),
        requestJson('/api/factions/naps/status').catch(() => ({ enabled: false })),
      ]);

      const enabled = Boolean(napStatusResult?.enabled);
      setNapsEnabled(enabled);
      setProfile(profileResult.faction || null);

      if (!userId) return;
      const mineResult = await requestJson('/api/factions/mine').catch(() => ({ factions: [], maxFactions: 1 }));
      const ownList = Array.isArray(mineResult.factions) ? mineResult.factions : [];
      setMyFactions(ownList);
      setMaxFactions(Math.max(1, Number(mineResult.maxFactions) || 1));
      const own = ownList.find((item) => Number(item.id) !== Number(resolvedId))
        || ownList[0]
        || null;
      if (!own) return;
      setMyFaction(own);

      const [ownResult, napResult] = await Promise.all([
        requestJson(`/api/factions/my?factionId=${own.id}`).catch(() => null),
        requestJson(`/api/factions/${own.id}/naps/mine`).catch(() => ({ naps: [] })),
      ]);
      setMyPermissions(ownResult?.faction?.permissions || null);
      setNaps(napResult?.naps || []);
    } catch (requestError) {
      setError(requestError.message || t`Failed to load faction profile.`);
    } finally {
      setLoading(false);
    }
  }, [factionId, factionName, userId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const onNapUpdate = () => {
      loadProfile();
    };
    window.addEventListener('factionnapupdate', onNapUpdate);
    return () => window.removeEventListener('factionnapupdate', onNapUpdate);
  }, [loadProfile]);

  const performNapAction = useCallback(async (nap) => {
    if (!napsEnabled || !myPermissions?.manageNaps || !myFaction || !profile || busy) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(`/api/factions/${myFaction.id}/naps/${nap.id}`, {
        method: 'DELETE',
      });
      window.dispatchEvent(new Event('factionnapupdate'));
      await loadProfile();
    } catch (requestError) {
      setError(requestError.message);
    }
    setBusy(false);
  }, [busy, loadProfile, myFaction, myPermissions, napsEnabled, profile]);

  const proposeNap = useCallback(async () => {
    if (!napsEnabled || !myFaction || !profile || busy) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(`/api/factions/${myFaction.id}/naps/request`, {
        method: 'POST',
        body: JSON.stringify({
          otherFactionId: profile.id,
          terms: [{
            type: 'no_attack',
            description: t`Mutual non-aggression pact.`,
          }],
        }),
      });
      window.dispatchEvent(new Event('factionnapupdate'));
      await loadProfile();
    } catch (requestError) {
      setError(requestError.message);
    }
    setBusy(false);
  }, [busy, loadProfile, myFaction, napsEnabled, profile]);

  const submitApplication = useCallback(async (faction) => {
    setBusy(true);
    setError('');
    try {
      if (faction.openJoin) {
        await requestJson('/api/factions/join', {
          method: 'POST',
          body: JSON.stringify({ factionId: faction.id }),
        });
        setMyFactions((current) => (
          current.some((item) => Number(item.id) === Number(faction.id))
            ? current
            : [...current, faction]
        ));
        setMyFaction((current) => current || faction);
        window.dispatchEvent(new Event('factionmembershipchange'));
        setError(t`You joined the faction.`);
      } else {
        await requestJson('/api/factions/apply', {
          method: 'POST',
          body: JSON.stringify({ factionId: faction.id, message: '' }),
        });
        setSubmittedApplications((current) => ({
          ...current,
          [faction.id]: true,
        }));
        setError(t`Application submitted. The faction admins have been notified.`);
      }
    } catch (requestError) {
      setError(requestError.message);
    }
    setBusy(false);
  }, []);

  if (loading) {
    return (
      <section className="faction-browser faction-unified-infobox">
        {onBack && (
          <button type="button" className="faction-back" onClick={onBack}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="m14.5 5-7 7 7 7" />
            </svg>
            {backLabel || t`Back`}
          </button>
        )}
        <div className="fstats-loading-box" role="status">
          {t`Loading faction profile...`}
        </div>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="faction-browser faction-unified-infobox">
        {onBack && (
          <button type="button" className="faction-back" onClick={onBack}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="m14.5 5-7 7 7 7" />
            </svg>
            {backLabel || t`Back`}
          </button>
        )}
        <p className="faction-browser-message" role="alert">
          {error || t`Faction not found.`}
        </p>
      </section>
    );
  }

  const canManageNaps = Boolean(myPermissions?.manageNaps);
  const sameFaction = myFactions.some((item) => Number(item?.id) === Number(profile.id));
  const canJoinOrApply = !sameFaction && myFactions.length < maxFactions;
  const canProposeNap = napsEnabled && canManageNaps && Boolean(myFaction) && !sameFaction;
  const profileNaps = mergeFactionProfileNaps(
    profile.naps,
    naps,
    profile.id,
    myFaction?.id,
  );

  return (
    <FactionProfileView
      profile={profile}
      onBack={onBack}
      backLabel={backLabel || t`Back to list`}
      userId={userId}
      myFaction={myFaction}
      myFactions={myFactions}
      canJoinOrApply={canJoinOrApply}
      busy={busy}
      applicationSent={Boolean(submittedApplications[profile.id])}
      onJoinOrApply={submitApplication}
      canProposeNap={canProposeNap}
      onProposeNap={proposeNap}
      napsEnabled={napsEnabled}
      profileNaps={profileNaps}
      canManageNaps={canManageNaps}
      onNapAction={performNapAction}
      error={error}
    />
  );
};

export default FactionProfilePanel;

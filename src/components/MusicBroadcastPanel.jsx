/*
 * Reusable Faction & Union Leader Music Broadcast control panel.
 * Allows Faction Leaders to stream YouTube/Spotify tracks or playlists to their
 * entire faction, and Union Leaders to broadcast to all member factions
 * (automatically silencing any active member Faction broadcasts so tracks never mix).
 */
/* eslint-disable max-len */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { t } from 'ttag';
import { api } from '../utils/utag.js';
import { parseMusicUrl } from '../utils/musicRules.js';

const MusicBroadcastPanel = ({ scope = 'faction', scopeId = null, isLeader = false }) => {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [broadcast, setBroadcast] = useState(null);
  const [unionActive, setUnionActive] = useState(null);
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadState = useCallback(async () => {
    if (!scopeId) return;
    setLoading(true);
    try {
      const res = await fetch(api`/api/factions/music/active`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      const targetBc = scope === 'union' ? data.unionBroadcast : data.factionBroadcast;
      setBroadcast(targetBc || null);
      setUnionActive(data.unionBroadcast?.isPlaying ? data.unionBroadcast : null);
      if (targetBc?.url) setUrlInput((prev) => prev || targetBc.url);
      if (targetBc?.title) setTitleInput((prev) => prev || targetBc.title);
    } catch {
      // Non-fatal load error
    } finally {
      setLoading(false);
    }
  }, [scope, scopeId]);

  useEffect(() => {
    void loadState();
    const onUpdate = () => { void loadState(); };
    window.addEventListener('musicbroadcastupdate', onUpdate);
    return () => {
      window.removeEventListener('musicbroadcastupdate', onUpdate);
    };
  }, [loadState]);

  if (!scopeId) return null;

  const isUnionScope = scope === 'union';
  const silencedByUnion = !isUnionScope && Boolean(unionActive?.isPlaying);
  const parsedDraft = urlInput.trim() ? parseMusicUrl(urlInput.trim()) : null;
  const endpoint = isUnionScope
    ? `/api/factions/music/union/${scopeId}`
    : `/api/factions/music/faction/${scopeId}`;

  const submitBroadcast = async (playing) => {
    setError('');
    setNotice('');
    if (playing && !parsedDraft) {
      setError(t`Enter a valid YouTube or Spotify track or playlist link.`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(api`${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isPlaying: playing,
          url: playing ? urlInput.trim() : '',
          title: playing ? titleInput.trim() : '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t`Failed to update music broadcast.`);
      }
      let nextNotice = t`Music broadcast stopped.`;
      if (playing) {
        nextNotice = isUnionScope
          ? t`Union broadcast started! Active faction broadcasts have been silenced.`
          : t`Faction broadcast started for all members!`;
      }
      setNotice(nextNotice);
      await loadState();
      window.dispatchEvent(new CustomEvent('musicbroadcastupdate'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const heading = isUnionScope ? t`Union Music Broadcast` : t`Faction Music Broadcast`;
  const unionOwnerName = unionActive?.allianceName || t`Union`;

  return (
    <div className="music-broadcast-panel">
      <div className="music-broadcast-head">
        <strong>{heading}</strong>
        <span className={`music-broadcast-status${broadcast?.isPlaying ? ' live' : ''}`}>
          {loading
            ? t`Loading...`
            : silencedByUnion
              ? t`Silenced by Union`
              : (broadcast?.isPlaying ? t`Live` : t`Stopped`)}
        </span>
      </div>

      {silencedByUnion && (
        <p className="music-broadcast-warn">
          {t`Union "${unionOwnerName}" is currently broadcasting music. Faction music is paused so tracks do not mix.`}
        </p>
      )}

      {broadcast?.isPlaying && !silencedByUnion && (
        <p className="music-broadcast-now">
          {t`Now playing`}:{' '}
          <strong>{broadcast.title || broadcast.url}</strong>
          {broadcast.startedByName ? ` · ${broadcast.startedByName}` : ''}
        </p>
      )}

      <small className="music-broadcast-hint">
        {isUnionScope
          ? t`Only the Union Leader can broadcast YouTube or Spotify links to all member factions. Starting Union music automatically silences Faction broadcasts.`
          : t`Only the Faction Leader can broadcast YouTube or Spotify links to all faction members. Members can opt out anytime in Settings → Sound.`}
      </small>

      {isLeader && (
        <div className="music-broadcast-controls">
          <div className="music-broadcast-inputs">
            <input
              type="url"
              value={urlInput}
              maxLength={500}
              disabled={busy || silencedByUnion}
              aria-label={t`YouTube or Spotify link`}
              placeholder={t`https://open.spotify.com/... or https://youtu.be/...`}
              onInput={(e) => setUrlInput(e.currentTarget.value)}
            />
            <input
              type="text"
              value={titleInput}
              maxLength={100}
              disabled={busy || silencedByUnion}
              aria-label={t`Optional broadcast title`}
              placeholder={t`Optional label (e.g. Battle March)`}
              onInput={(e) => setTitleInput(e.currentTarget.value)}
            />
          </div>
          <div className="music-broadcast-actions">
            <button
              type="button"
              className="faction-btn primary sm"
              disabled={busy || silencedByUnion || !parsedDraft}
              onClick={() => submitBroadcast(true)}
            >
              {broadcast?.isPlaying ? t`Update Broadcast` : t`Start Broadcast`}
            </button>
            {broadcast?.isPlaying && (
              <button
                type="button"
                className="faction-btn danger sm"
                disabled={busy}
                onClick={() => submitBroadcast(false)}
              >
                {t`Stop`}
              </button>
            )}
          </div>
        </div>
      )}

      {notice && <p className="music-broadcast-feedback success" role="status">{notice}</p>}
      {error && <p className="music-broadcast-feedback error" role="alert">{error}</p>}
    </div>
  );
};

export default MusicBroadcastPanel;

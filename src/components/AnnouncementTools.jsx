/*
 * Announcement Management panel for staff (trial mod, mod, admin).
 * Every role has its own cooldown between publishes, see announcementRules.js.
 */
/* eslint-disable jsx-a11y/media-has-caption */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';

import { useSelector } from '../store/react-redux/index.js';
import { api } from '../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../utils/media/utils.js';
import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_CONTENT_MAX,
  ANNOUNCEMENT_MAX_MEDIA,
  ANNOUNCEMENT_MEDIA_CAPTION_MAX,
  ANNOUNCEMENT_MEDIA_URL_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  canManageAnnouncements,
  getAnnouncementCooldownMs,
  normalizeAnnouncementMediaItem,
  parseAnnouncementMediaJson,
  sortAnnouncements,
  validateAnnouncementInput,
} from '../utils/announcementRules.js';
import AnnouncementCard, {
  getCategoryLabel,
  resolveAnnouncementMediaUrl,
} from './AnnouncementCard.jsx';
import FileUpload from './FileUpload.jsx';

const INITIAL_FORM = {
  title: '',
  content: '',
  category: 'general',
  pinned: false,
  active: true,
  media: [],
};

function mediaItemFromUploadedFile(fileInfo) {
  if (!fileInfo || typeof fileInfo !== 'object') return null;
  const mediaId = fileInfo.shortId && fileInfo.extension
    ? `${fileInfo.shortId}:${fileInfo.extension}`
    : (fileInfo.mediaId || '');
  const name = fileInfo.name || fileInfo.originalFilename || 'media';
  const [fullUrl, thumbUrl] = getUrlsFromMediaIdAndName(mediaId, name);
  if (!fullUrl) return null;
  return normalizeAnnouncementMediaItem({
    url: fullUrl,
    thumbUrl: thumbUrl && thumbUrl !== fullUrl ? thumbUrl : undefined,
    mimeType: fileInfo.mimeType || '',
    mediaId,
    caption: '',
  });
}

function getMediaTypeLabel(type) {
  switch (type) {
    case 'video':
      return t`Video`;
    case 'youtube':
      return t`YouTube`;
    default:
      return t`Photo`;
  }
}

/*
 * Small wrapper around the announcements API.
 * Throws an Error with the message sent by the server.
 */
async function requestAnnouncements(method, path = '', body = null) {
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(api`/api/factions/announcements${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.errors?.[0] || data?.error || t`Request failed.`);
  }
  return data;
}

/* seconds left until `until` (timestamp), updates every second */
function useCountdown(until) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

function AnnouncementTools({ onChanged = null }) {
  const userlvl = useSelector((state) => state.user.userlvl);
  const isStaff = canManageAnnouncements(userlvl);
  const cooldownMs = getAnnouncementCooldownMs(userlvl);

  const [cooldownUntil, setCooldownUntil] = useState(0);
  const cooldownLeft = useCountdown(cooldownUntil);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [uploaderResetKey, setUploaderResetKey] = useState(0);
  const mediaUploadRef = useRef(null);

  const loadAnnouncements = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    setError('');
    try {
      const data = await requestAnnouncements('GET', '/admin');
      setItems(sortAnnouncements(data?.announcements || []));
    } catch (err) {
      setError(err?.message || t`Failed to load announcements.`);
    } finally {
      setLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  const resetForm = useCallback(() => {
    setForm(INITIAL_FORM);
    setEditingId(null);
    setMediaUrlInput('');
    setUploaderResetKey((prev) => prev + 1);
  }, []);

  const handleUploadErrors = useCallback((errs) => {
    if (Array.isArray(errs) && errs.length > 0) {
      setError(errs.filter(Boolean).join(' '));
    } else if (typeof errs === 'string' && errs) {
      setError(errs);
    }
  }, []);

  const mergeMediaItems = useCallback((baseList, incomingList) => {
    const merged = [...baseList];
    const seen = new Set(merged.map((entry) => entry.url));
    for (let i = 0; i < incomingList.length; i += 1) {
      const item = incomingList[i];
      if (item && !seen.has(item.url) && merged.length < ANNOUNCEMENT_MAX_MEDIA) {
        seen.add(item.url);
        merged.push(item);
      }
    }
    return merged;
  }, []);

  const flushPendingUploads = useCallback(async () => {
    if (typeof mediaUploadRef.current !== 'function') {
      return [];
    }
    const uploadedFiles = await mediaUploadRef.current();
    if (!Array.isArray(uploadedFiles) || uploadedFiles.length === 0) {
      return [];
    }
    return uploadedFiles
      .map(mediaItemFromUploadedFile)
      .filter(Boolean);
  }, []);

  const handleAttachUploadedFiles = async () => {
    if (submitting || uploadingMedia) return;
    if (form.media.length >= ANNOUNCEMENT_MAX_MEDIA) {
      const limit = ANNOUNCEMENT_MAX_MEDIA;
      setError(t`You can attach up to ${limit} media items per announcement.`);
      return;
    }
    setError('');
    setUploadingMedia(true);
    try {
      const added = await flushPendingUploads();
      if (added.length === 0) {
        setError(t`Select a photo or video file first, then click Attach Files.`);
        return;
      }
      setForm((prev) => ({
        ...prev,
        media: mergeMediaItems(prev.media, added),
      }));
    } catch (err) {
      setError(err?.message || t`Failed to upload media file.`);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddMediaUrl = () => {
    if (submitting || uploadingMedia) return;
    const raw = mediaUrlInput.trim();
    if (!raw) return;
    setError('');

    if (form.media.length >= ANNOUNCEMENT_MAX_MEDIA) {
      const limit = ANNOUNCEMENT_MAX_MEDIA;
      setError(t`You can attach up to ${limit} media items per announcement.`);
      return;
    }
    const normalized = normalizeAnnouncementMediaItem({ url: raw });
    if (!normalized) {
      setError(t`Enter a valid HTTPS image/video URL or YouTube link.`);
      return;
    }
    if (form.media.some((entry) => entry.url === normalized.url)) {
      setError(t`That media item is already attached.`);
      return;
    }
    setForm((prev) => ({
      ...prev,
      media: [...prev.media, normalized],
    }));
    setMediaUrlInput('');
  };

  const handleCaptionChange = (index, value) => {
    setForm((prev) => ({
      ...prev,
      media: prev.media.map((entry, i) => (
        i === index ? { ...entry, caption: value } : entry
      )),
    }));
  };

  const handleMoveMedia = (index, direction) => {
    setForm((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.media.length) return prev;
      const nextMedia = [...prev.media];
      const [moved] = nextMedia.splice(index, 1);
      nextMedia.splice(target, 0, moved);
      return { ...prev, media: nextMedia };
    });
  };

  const handleRemoveMedia = (index) => {
    setForm((prev) => ({
      ...prev,
      media: prev.media.filter((_, i) => i !== index),
    }));
  };

  const handleSubmit = async (evt) => {
    evt.preventDefault();
    if (submitting || uploadingMedia) return;
    setError('');
    setFeedback('');

    setSubmitting(true);
    try {
      // Automatically upload any files still queued in FileUpload so staff
      // don't lose selected photos if they click Publish directly.
      let combinedMedia = form.media;
      const pendingUploaded = await flushPendingUploads();
      if (pendingUploaded.length > 0) {
        combinedMedia = mergeMediaItems(form.media, pendingUploaded);
        setForm((prev) => ({ ...prev, media: combinedMedia }));
      }

      const checked = validateAnnouncementInput({
        ...form,
        media: combinedMedia,
      });
      if (!checked.ok) {
        setError(checked.error);
        return;
      }

      const isEdit = editingId !== null;
      if (isEdit) {
        await requestAnnouncements('PUT', `/${editingId}`, checked.value);
      } else {
        await requestAnnouncements('POST', '', checked.value);
      }
      setCooldownUntil(Date.now() + cooldownMs);
      await loadAnnouncements();
      if (typeof onChanged === 'function') onChanged();
      resetForm();
      setFeedback(
        isEdit
          ? t`Announcement updated.`
          : t`Announcement published.`,
      );
    } catch (err) {
      setError(err?.message || t`Failed to save announcement.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (item) => {
    setEditingId(item.id);
    setForm({
      title: item.title || '',
      content: item.content || '',
      category: item.category || 'general',
      pinned: Boolean(item.pinned),
      active: Boolean(item.active),
      media: parseAnnouncementMediaJson(item.media),
    });
    setMediaUrlInput('');
    setUploaderResetKey((prev) => prev + 1);
    setError('');
    setFeedback('');
    setConfirmDeleteId(null);
  };

  const handleQuickUpdate = async (item, patch) => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await requestAnnouncements('PUT', `/${item.id}`, patch);
      // everything except hiding starts the cooldown on the server
      if (!(Object.keys(patch).length === 1 && patch.active === false)) {
        setCooldownUntil(Date.now() + cooldownMs);
      }
      await loadAnnouncements();
      if (typeof onChanged === 'function') onChanged();
    } catch (err) {
      setError(err?.message || t`Failed to update announcement.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await requestAnnouncements('DELETE', `/${id}`);
      if (editingId === id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      await loadAnnouncements();
      if (typeof onChanged === 'function') onChanged();
      setFeedback(t`Announcement deleted.`);
    } catch (err) {
      setError(err?.message || t`Failed to delete announcement.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewEntryPopup = () => {
    window.dispatchEvent(new CustomEvent('pixelstates:open-announcements-preview', {
      detail: { announcements: items },
    }));
  };

  if (!isStaff) {
    return (
      <div className="content">
        <h1>{t`Not Allowed`}</h1>
      </div>
    );
  }

  const mediaCount = form.media.length;
  const remainingMediaSlots = Math.max(0, ANNOUNCEMENT_MAX_MEDIA - mediaCount);
  const busy = submitting || uploadingMedia;

  return (
    <div className="content margin-container announcements-admin-wrap">
      <div className="announcements-admin-head">
        <div>
          <h3>{t`Announcements`}</h3>
          <p className="announcements-admin-subtitle">
            {t`Publish announcements shown automatically to players upon entering the game. Cooldown between posts: Trial Mod 1 minute, Moderator 30 seconds, Admin 5 seconds.`}
          </p>
        </div>
        <button
          type="button"
          className="announcements-btn-secondary"
          onClick={handlePreviewEntryPopup}
        >
          {t`Preview Entry Popup`}
        </button>
      </div>

      {error && (
        <div className="announcements-alert is-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="announcements-alert-close"
            onClick={() => setError('')}
            aria-label={t`Dismiss error`}
          >
            ✕
          </button>
        </div>
      )}

      {feedback && (
        <div className="announcements-alert is-success" role="status">
          <span>{feedback}</span>
          <button
            type="button"
            className="announcements-alert-close"
            onClick={() => setFeedback('')}
            aria-label={t`Dismiss message`}
          >
            ✕
          </button>
        </div>
      )}

      <form className="announcements-editor-form" onSubmit={handleSubmit} noValidate>
        <h4>
          {editingId !== null
            ? t`Edit Announcement`
            : t`New Announcement`}
        </h4>

        <div className="announcements-form-row">
          <label className="announcements-field announcements-field-title">
            <span>{t`Title`}</span>
            <input
              type="text"
              maxLength={ANNOUNCEMENT_TITLE_MAX}
              placeholder={t`e.g. Season 2 Map Update`}
              value={form.title}
              onInput={(evt) => setForm((prev) => ({
                ...prev,
                title: evt.currentTarget.value,
              }))}
              disabled={busy}
              required
            />
          </label>

          <label className="announcements-field announcements-field-category">
            <span>{t`Category`}</span>
            <select
              value={form.category}
              onChange={(evt) => setForm((prev) => ({
                ...prev,
                category: evt.currentTarget.value,
              }))}
              disabled={busy}
            >
              {ANNOUNCEMENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {getCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="announcements-field">
          <span>
            {t`Message`} ({form.content.length}/{ANNOUNCEMENT_CONTENT_MAX})
          </span>
          <textarea
            rows={5}
            maxLength={ANNOUNCEMENT_CONTENT_MAX}
            placeholder={t`Write the announcement details players will see when they enter the game...`}
            value={form.content}
            onInput={(evt) => setForm((prev) => ({
              ...prev,
              content: evt.currentTarget.value,
            }))}
            disabled={busy}
            required
          />
        </label>

        <div className="announcements-media-editor">
          <div className="announcements-media-editor-head">
            <span className="announcements-media-editor-title">
              {t`Photos & Media`} ({mediaCount}/{ANNOUNCEMENT_MAX_MEDIA})
            </span>
            <span className="announcements-media-editor-hint">
              {t`Upload photos/videos or paste an HTTPS image, video, or YouTube URL.`}
            </span>
          </div>

          {remainingMediaSlots > 0 && (
            <div className="announcements-media-inputs">
              <div className="announcements-media-upload-row">
                <FileUpload
                  key={`ann-upload-${uploaderResetKey}`}
                  acceptedTypes="image/*,video/*"
                  maxFiles={remainingMediaSlots}
                  uploadRef={mediaUploadRef}
                  printErrors={handleUploadErrors}
                />
                <button
                  type="button"
                  className="announcements-btn-secondary"
                  onClick={handleAttachUploadedFiles}
                  disabled={busy}
                >
                  {uploadingMedia ? t`Uploading...` : t`Attach Files`}
                </button>
              </div>

              <div className="announcements-media-url-row">
                <input
                  type="url"
                  maxLength={ANNOUNCEMENT_MEDIA_URL_MAX}
                  placeholder={t`https://... (image, video, or YouTube link)`}
                  value={mediaUrlInput}
                  onInput={(evt) => setMediaUrlInput(evt.currentTarget.value)}
                  onKeyDown={(evt) => {
                    if (evt.key === 'Enter') {
                      evt.preventDefault();
                      handleAddMediaUrl();
                    }
                  }}
                  disabled={busy}
                  aria-label={t`External media URL`}
                />
                <button
                  type="button"
                  className="announcements-btn-secondary"
                  onClick={handleAddMediaUrl}
                  disabled={busy || !mediaUrlInput.trim()}
                >
                  {t`Add Link`}
                </button>
              </div>
            </div>
          )}

          {mediaCount > 0 && (
            <div className="announcements-media-draft-list">
              {form.media.map((item, idx) => {
                const previewUrl = resolveAnnouncementMediaUrl(
                  item.thumbUrl || item.url,
                );
                return (
                  <div
                    key={`${item.url}-${idx}`}
                    className="announcements-media-draft-card"
                  >
                    <div className="announcements-media-draft-thumb">
                      {item.type === 'video' && !item.thumbUrl ? (
                        <video
                          src={resolveAnnouncementMediaUrl(item.url)}
                          muted
                          playsInline
                          preload="metadata"
                        />
                      ) : (
                        <img
                          src={previewUrl}
                          alt={item.caption || getMediaTypeLabel(item.type)}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <span className={`announcements-media-type-tag is-${item.type}`}>
                        {getMediaTypeLabel(item.type)}
                      </span>
                    </div>

                    <div className="announcements-media-draft-meta">
                      <input
                        type="text"
                        maxLength={ANNOUNCEMENT_MEDIA_CAPTION_MAX}
                        placeholder={t`Optional caption...`}
                        value={item.caption || ''}
                        onInput={(evt) => handleCaptionChange(idx, evt.currentTarget.value)}
                        disabled={busy}
                        aria-label={t`Media caption`}
                      />
                      <div className="announcements-media-draft-actions">
                        <button
                          type="button"
                          className="announcements-btn-secondary"
                          onClick={() => handleMoveMedia(idx, -1)}
                          disabled={busy || idx === 0}
                          aria-label={t`Move media left`}
                          title={t`Move left`}
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          className="announcements-btn-secondary"
                          onClick={() => handleMoveMedia(idx, 1)}
                          disabled={busy || idx === mediaCount - 1}
                          aria-label={t`Move media right`}
                          title={t`Move right`}
                        >
                          →
                        </button>
                        <button
                          type="button"
                          className="announcements-btn-danger-outline"
                          onClick={() => handleRemoveMedia(idx)}
                          disabled={busy}
                          aria-label={t`Remove media`}
                          title={t`Remove`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="announcements-form-options">
          <label className="announcements-checkbox">
            <input
              type="checkbox"
              checked={form.pinned}
              onChange={(evt) => setForm((prev) => ({
                ...prev,
                pinned: evt.currentTarget.checked,
              }))}
              disabled={busy}
            />
            <span>{t`Pin to top`}</span>
          </label>

          <label className="announcements-checkbox">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(evt) => setForm((prev) => ({
                ...prev,
                active: evt.currentTarget.checked,
              }))}
              disabled={busy}
            />
            <span>{t`Show on game entry`}</span>
          </label>
        </div>

        <div className="announcements-form-actions">
          <button
            type="submit"
            className="announcements-btn-primary"
            disabled={busy || cooldownLeft > 0}
          >
            {cooldownLeft > 0
              ? t`Wait ${cooldownLeft}s`
              : editingId !== null
                ? (submitting ? t`Saving...` : t`Save Changes`)
                : (submitting ? t`Publishing...` : t`Publish Announcement`)}
          </button>
          {editingId !== null && (
            <button
              type="button"
              className="announcements-btn-secondary"
              onClick={resetForm}
              disabled={busy}
            >
              {t`Cancel`}
            </button>
          )}
        </div>
      </form>

      <div className="announcements-admin-list-head">
        <h4>{t`All Announcements`} ({items.length})</h4>
        <button
          type="button"
          className="announcements-btn-secondary"
          onClick={loadAnnouncements}
          disabled={loading || busy}
        >
          {t`Refresh`}
        </button>
      </div>

      {loading ? (
        <div className="announcements-empty-state">{t`Loading announcements...`}</div>
      ) : items.length === 0 ? (
        <div className="announcements-empty-state">
          {t`No announcements have been created yet.`}
        </div>
      ) : (
        <div className="announcements-admin-list">
          {items.map((item) => (
            <div key={item.id} className="announcements-admin-item">
              <AnnouncementCard announcement={item} showStatus />
              {item.canEdit && (
                <div className="announcements-admin-item-actions">
                  <button
                    type="button"
                    className="announcements-btn-secondary"
                    aria-label={`${t`Edit`} ${item.title}`}
                    onClick={() => handleEdit(item)}
                    disabled={busy}
                  >
                    {t`Edit`}
                  </button>
                  <button
                    type="button"
                    className="announcements-btn-secondary"
                    aria-label={`${item.pinned ? t`Unpin` : t`Pin`} ${item.title}`}
                    onClick={() => handleQuickUpdate(item, { pinned: !item.pinned })}
                    disabled={busy}
                  >
                    {item.pinned ? t`Unpin` : t`Pin`}
                  </button>
                  <button
                    type="button"
                    className="announcements-btn-secondary"
                    aria-label={`${item.active ? t`Hide` : t`Publish`} ${item.title}`}
                    onClick={() => handleQuickUpdate(item, { active: !item.active })}
                    disabled={busy}
                  >
                    {item.active ? t`Hide` : t`Publish`}
                  </button>

                  {confirmDeleteId === item.id ? (
                    <span className="announcements-delete-confirm">
                      <button
                        type="button"
                        className="announcements-btn-danger"
                        aria-label={`${t`Confirm Delete`} ${item.title}`}
                        onClick={() => handleDelete(item.id)}
                        disabled={busy}
                      >
                        {t`Confirm Delete`}
                      </button>
                      <button
                        type="button"
                        className="announcements-btn-secondary"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={busy}
                      >
                        {t`Cancel`}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="announcements-btn-danger-outline"
                      aria-label={`${t`Delete`} ${item.title}`}
                      onClick={() => setConfirmDeleteId(item.id)}
                      disabled={busy}
                    >
                      {t`Delete`}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default memo(AnnouncementTools);

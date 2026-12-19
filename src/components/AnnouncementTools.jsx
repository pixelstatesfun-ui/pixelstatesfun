/*
 * Admin-only Announcement Management panel.
 * Strictly restricted to administrators (userlvl >= USERLVL.ADMIN).
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';

import { useSelector } from '../store/react-redux/index.js';
import { api } from '../utils/utag.js';
import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_CONTENT_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  canManageAnnouncements,
  sortAnnouncements,
  validateAnnouncementInput,
} from '../utils/announcementRules.js';
import AnnouncementCard, { getCategoryLabel } from './AnnouncementCard.jsx';

const INITIAL_FORM = {
  title: '',
  content: '',
  category: 'general',
  pinned: false,
  active: true,
};

function AnnouncementTools({ onChanged = null }) {
  const userlvl = useSelector((state) => state.user.userlvl);
  const isAdmin = canManageAnnouncements(userlvl);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const loadAnnouncements = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(api`/api/factions/announcements/admin`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || t`Failed to load announcements.`);
      }
      setItems(sortAnnouncements(data?.announcements || []));
    } catch (err) {
      setError(err?.message || t`Failed to load announcements.`);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  const resetForm = useCallback(() => {
    setForm(INITIAL_FORM);
    setEditingId(null);
  }, []);

  const handleSubmit = async (evt) => {
    evt.preventDefault();
    if (submitting) return;
    setError('');
    setFeedback('');

    const checked = validateAnnouncementInput(form);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }

    setSubmitting(true);
    try {
      const isEdit = editingId !== null;
      const endpoint = isEdit
        ? api`/api/factions/announcements/${editingId}`
        : api`/api/factions/announcements`;
      const res = await fetch(endpoint, {
        method: isEdit ? 'PUT' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(checked.value),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || t`Failed to save announcement.`);
      }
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
    });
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
      const res = await fetch(api`/api/factions/announcements/${item.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || t`Failed to update announcement.`);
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
      const res = await fetch(api`/api/factions/announcements/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || t`Failed to delete announcement.`);
      }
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

  if (!isAdmin) {
    return (
      <div className="content">
        <h1>{t`Not Allowed`}</h1>
      </div>
    );
  }

  return (
    <div className="content margin-container announcements-admin-wrap">
      <div className="announcements-admin-head">
        <div>
          <h3>{t`Announcements`}</h3>
          <p className="announcements-admin-subtitle">
            {t`Publish announcements shown automatically to players upon entering the game. Only admins can manage announcements.`}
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
              disabled={submitting}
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
              disabled={submitting}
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
            disabled={submitting}
            required
          />
        </label>

        <div className="announcements-form-options">
          <label className="announcements-checkbox">
            <input
              type="checkbox"
              checked={form.pinned}
              onChange={(evt) => setForm((prev) => ({
                ...prev,
                pinned: evt.currentTarget.checked,
              }))}
              disabled={submitting}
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
              disabled={submitting}
            />
            <span>{t`Show on game entry`}</span>
          </label>
        </div>

        <div className="announcements-form-actions">
          <button
            type="submit"
            className="announcements-btn-primary"
            disabled={submitting}
          >
            {editingId !== null
              ? (submitting ? t`Saving...` : t`Save Changes`)
              : (submitting ? t`Publishing...` : t`Publish Announcement`)}
          </button>
          {editingId !== null && (
            <button
              type="button"
              className="announcements-btn-secondary"
              onClick={resetForm}
              disabled={submitting}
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
          disabled={loading || submitting}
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
              <div className="announcements-admin-item-actions">
                <button
                  type="button"
                  className="announcements-btn-secondary"
                  aria-label={`${t`Edit`} ${item.title}`}
                  onClick={() => handleEdit(item)}
                  disabled={submitting}
                >
                  {t`Edit`}
                </button>
                <button
                  type="button"
                  className="announcements-btn-secondary"
                  aria-label={`${item.pinned ? t`Unpin` : t`Pin`} ${item.title}`}
                  onClick={() => handleQuickUpdate(item, { pinned: !item.pinned })}
                  disabled={submitting}
                >
                  {item.pinned ? t`Unpin` : t`Pin`}
                </button>
                <button
                  type="button"
                  className="announcements-btn-secondary"
                  aria-label={`${item.active ? t`Hide` : t`Publish`} ${item.title}`}
                  onClick={() => handleQuickUpdate(item, { active: !item.active })}
                  disabled={submitting}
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
                      disabled={submitting}
                    >
                      {t`Confirm Delete`}
                    </button>
                    <button
                      type="button"
                      className="announcements-btn-secondary"
                      onClick={() => setConfirmDeleteId(null)}
                      disabled={submitting}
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
                    disabled={submitting}
                  >
                    {t`Delete`}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default memo(AnnouncementTools);

/*
 * Reusable safe announcement card used in Entry Modal, Announcements Window,
 * and Admin management preview. Never uses raw HTML injection.
 */

import { memo } from 'preact/compat';
import { t } from 'ttag';

import {
  normalizeAnnouncementCategory,
  splitAnnouncementParagraphs,
} from '../utils/announcementRules.js';

export function getCategoryLabel(category) {
  switch (normalizeAnnouncementCategory(category)) {
    case 'update':
      return t`Update`;
    case 'event':
      return t`Event`;
    case 'important':
      return t`Important`;
    case 'maintenance':
      return t`Maintenance`;
    default:
      return t`General`;
  }
}

export function formatAnnouncementDate(ts) {
  const num = Number(ts);
  if (!Number.isFinite(num) || num <= 0) return '';
  try {
    return new Date(num).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function AnnouncementCard({ announcement, showStatus = false }) {
  if (!announcement) return null;
  const category = normalizeAnnouncementCategory(announcement.category);
  const paragraphs = splitAnnouncementParagraphs(announcement.content);
  const formattedDate = formatAnnouncementDate(announcement.createdAt);

  return (
    <article
      className={
        `announcement-card is-cat-${category}`
        + `${announcement.pinned ? ' is-pinned' : ''}`
        + `${announcement.active === false ? ' is-inactive' : ''}`
      }
    >
      <header className="announcement-card-head">
        <div className="announcement-card-badges">
          <span className={`announcement-cat-badge is-cat-${category}`}>
            {getCategoryLabel(category)}
          </span>
          {announcement.pinned && (
            <span className="announcement-pin-badge">
              {t`Pinned`}
            </span>
          )}
          {showStatus && (
            <span
              className={`announcement-status-badge ${announcement.active ? 'is-live' : 'is-hidden'}`}
            >
              {announcement.active ? t`Live` : t`Hidden`}
            </span>
          )}
        </div>
        {(formattedDate || announcement.authorName) && (
          <div className="announcement-card-meta">
            {announcement.authorName && (
              <span className="announcement-card-author">{announcement.authorName}</span>
            )}
            {formattedDate && (
              <time className="announcement-card-date">{formattedDate}</time>
            )}
          </div>
        )}
      </header>

      <h3 className="announcement-card-title">{announcement.title}</h3>

      <div className="announcement-card-body">
        {paragraphs.map((paragraph, idx) => (
          <p key={`${announcement.id}-p-${idx}`}>{paragraph}</p>
        ))}
      </div>
    </article>
  );
}

export default memo(AnnouncementCard);

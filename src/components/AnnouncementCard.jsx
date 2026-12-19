/*
 * Reusable safe announcement card used in Entry Modal, Announcements Window,
 * and staff management preview. Never uses raw HTML injection.
 *
 * The card color shows the role of the author (trial mod: lime gradient,
 * mod: green gradient, admin: red gradient) and it is signed with
 * "By <name> (<role>)". On holidays it gets a garland and snow.
 */

import { memo } from 'preact/compat';
import { t } from 'ttag';

import {
  normalizeAnnouncementCategory,
  splitAnnouncementParagraphs,
} from '../utils/announcementRules.js';
import useSeason from './hooks/useSeason.js';
import Snowflakes from './Snowflakes.jsx';

export function getRoleLabel(role) {
  switch (role) {
    case 'admin':
      return t`Admin`;
    case 'mod':
      return t`Moderator`;
    case 'trialmod':
      return t`Trial Mod`;
    default:
      return '';
  }
}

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
  const season = useSeason();
  const role = announcement.authorRole || '';
  const roleLabel = getRoleLabel(role);

  const classes = [
    'announcement-card',
    `is-cat-${category}`,
    role && `is-role-${role}`,
    announcement.pinned && 'is-pinned',
    announcement.active === false && 'is-inactive',
    season?.garland && 'is-festive',
  ].filter(Boolean).join(' ');

  return (
    <article className={classes}>
      {season?.garland && (
        <>
          <div className="garland is-top" aria-hidden="true" />
          <div className="garland is-bottom" aria-hidden="true" />
        </>
      )}
      {season?.snow && <Snowflakes count={9} />}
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
        {formattedDate && (
          <div className="announcement-card-meta">
            <time className="announcement-card-date">{formattedDate}</time>
          </div>
        )}
      </header>

      <h3 className="announcement-card-title">{announcement.title}</h3>

      <div className="announcement-card-body">
        {paragraphs.map((paragraph, idx) => (
          <p key={`${announcement.id}-p-${idx}`}>{paragraph}</p>
        ))}
      </div>

      {announcement.authorName && (
        <footer className="announcement-card-signature">
          <span>{t`By`}</span>
          <strong className="announcement-card-author">{announcement.authorName}</strong>
          {roleLabel && (
            <span className="announcement-role-tag">({roleLabel})</span>
          )}
        </footer>
      )}
    </article>
  );
}

export default memo(AnnouncementCard);

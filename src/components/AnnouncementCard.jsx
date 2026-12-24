/*
 * Reusable safe announcement card used in Entry Modal, Announcements Window,
 * and staff management preview. Never uses raw HTML injection.
 *
 * The card color shows the role of the author (trial mod: lime gradient,
 * mod: green gradient, admin: red gradient) and it is signed with
 * "By <name> (<role>)". On holidays it gets a garland and snow.
 */
/* eslint-disable jsx-a11y/media-has-caption */

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { createPortal, memo } from 'preact/compat';
import { t } from 'ttag';

import { api, cdn } from '../utils/utag.js';
import {
  normalizeAnnouncementCategory,
  parseAnnouncementMediaJson,
  splitAnnouncementParagraphs,
} from '../utils/announcementRules.js';
import useSeason from './hooks/useSeason.js';
import Snowflakes from './Snowflakes.jsx';

export function resolveAnnouncementMediaUrl(url) {
  if (typeof url !== 'string' || !url) return '';
  if (url.startsWith('/api/')) return api`${url}`;
  if (url.startsWith('/')) return cdn`${url}`;
  return url;
}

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
  const [lightboxIndex, setLightboxIndex] = useState(null);

  const mediaItems = useMemo(
    () => parseAnnouncementMediaJson(announcement?.media),
    [announcement?.media],
  );
  const photoItems = useMemo(
    () => mediaItems.filter((item) => item.type === 'image'),
    [mediaItems],
  );

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null);
  }, []);

  const stepLightbox = useCallback((delta) => {
    setLightboxIndex((prev) => {
      if (prev === null || photoItems.length <= 1) return prev;
      return (prev + delta + photoItems.length) % photoItems.length;
    });
  }, [photoItems.length]);

  useEffect(() => {
    if (lightboxIndex === null) return undefined;
    const onKeyDown = (evt) => {
      if (evt.key === 'Escape') {
        evt.preventDefault();
        evt.stopPropagation();
        closeLightbox();
      } else if (evt.key === 'ArrowRight') {
        evt.preventDefault();
        stepLightbox(1);
      } else if (evt.key === 'ArrowLeft') {
        evt.preventDefault();
        stepLightbox(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxIndex, closeLightbox, stepLightbox]);

  const season = useSeason();

  if (!announcement) return null;
  const category = normalizeAnnouncementCategory(announcement.category);
  const paragraphs = splitAnnouncementParagraphs(announcement.content);
  const formattedDate = formatAnnouncementDate(announcement.createdAt);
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

  const activePhoto = lightboxIndex !== null ? photoItems[lightboxIndex] : null;
  const activePhotoPos = lightboxIndex !== null ? lightboxIndex + 1 : 0;
  const totalPhotos = photoItems.length;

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

      {mediaItems.length > 0 && (
        <div
          className={`announcement-media-gallery ${
            mediaItems.length === 1 ? 'is-single' : 'is-grid'
          }`}
        >
          {mediaItems.map((item, idx) => {
            const mediaSrc = resolveAnnouncementMediaUrl(item.url);
            const posterSrc = item.thumbUrl
              ? resolveAnnouncementMediaUrl(item.thumbUrl)
              : '';
            const altText = item.caption || announcement.title;

            if (item.type === 'image') {
              const photoIdx = photoItems.indexOf(item);
              return (
                <figure
                  key={`${announcement.id}-m-${idx}`}
                  className="announcement-media-item is-image"
                >
                  <button
                    type="button"
                    className="announcement-media-photo-btn"
                    onClick={() => {
                      if (photoIdx >= 0) setLightboxIndex(photoIdx);
                    }}
                    aria-label={t`View full photo`}
                    title={t`Click to zoom`}
                  >
                    <img
                      className="announcement-media-img"
                      src={mediaSrc}
                      alt={altText}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                  {item.caption && (
                    <figcaption className="announcement-media-caption">
                      {item.caption}
                    </figcaption>
                  )}
                </figure>
              );
            }

            if (item.type === 'video') {
              return (
                <figure
                  key={`${announcement.id}-m-${idx}`}
                  className="announcement-media-item is-video"
                >
                  <video
                    className="announcement-media-video"
                    src={mediaSrc}
                    poster={posterSrc || undefined}
                    controls
                    playsInline
                    preload="metadata"
                  />
                  {item.caption && (
                    <figcaption className="announcement-media-caption">
                      {item.caption}
                    </figcaption>
                  )}
                </figure>
              );
            }

            if (item.type === 'youtube') {
              return (
                <figure
                  key={`${announcement.id}-m-${idx}`}
                  className="announcement-media-item is-youtube"
                >
                  <div className="announcement-media-embed-wrap">
                    <iframe
                      className="announcement-media-iframe"
                      src={item.url}
                      title={altText}
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      sandbox="allow-scripts allow-same-origin allow-presentation"
                      referrerPolicy="strict-origin-when-cross-origin"
                    />
                  </div>
                  {item.caption && (
                    <figcaption className="announcement-media-caption">
                      {item.caption}
                    </figcaption>
                  )}
                </figure>
              );
            }

            return null;
          })}
        </div>
      )}

      {announcement.authorName && (
        <footer className="announcement-card-signature">
          <span>{t`By`}</span>
          <strong className="announcement-card-author">{announcement.authorName}</strong>
          {roleLabel && (
            <span className="announcement-role-tag">({roleLabel})</span>
          )}
        </footer>
      )}

      {activePhoto && typeof document !== 'undefined' && createPortal(
        <div
          className="announcement-lightbox-backdrop"
          role="presentation"
          onClick={(evt) => {
            if (evt.target === evt.currentTarget) closeLightbox();
          }}
        >
          <div
            className="announcement-lightbox-content"
            role="dialog"
            aria-modal="true"
            aria-label={activePhoto.caption || announcement.title}
          >
            <button
              type="button"
              className="announcement-lightbox-close"
              onClick={closeLightbox}
              aria-label={t`Close photo viewer`}
            >
              ✕
            </button>
            {totalPhotos > 1 && (
              <>
                <button
                  type="button"
                  className="announcement-lightbox-nav is-prev"
                  onClick={() => stepLightbox(-1)}
                  aria-label={t`Previous photo`}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="announcement-lightbox-nav is-next"
                  onClick={() => stepLightbox(1)}
                  aria-label={t`Next photo`}
                >
                  ›
                </button>
              </>
            )}
            <img
              className="announcement-lightbox-img"
              src={resolveAnnouncementMediaUrl(activePhoto.url)}
              alt={activePhoto.caption || announcement.title}
              referrerPolicy="no-referrer"
            />
            {(activePhoto.caption || totalPhotos > 1) && (
              <div className="announcement-lightbox-bar">
                <span className="announcement-lightbox-caption">
                  {activePhoto.caption || announcement.title}
                </span>
                {totalPhotos > 1 && (
                  <span className="announcement-lightbox-counter">
                    {activePhotoPos} / {totalPhotos}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </article>
  );
}

export default memo(AnnouncementCard);

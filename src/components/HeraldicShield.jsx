/*
 * Shared EU4-inspired scalloped gold-framed heraldic shield crest with
 * clipped flag image, embossed metallic bezel, and fallback faction tag.
 */
/* eslint-disable max-len */

import { useId } from 'preact/hooks';
import { cdn } from '../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../utils/media/utils.js';

export function resolveFactionEmblemUrl(faction) {
  if (!faction) return null;
  if (faction.flagUrl) {
    if (faction.flagUrl.startsWith('/') || faction.flagUrl.startsWith('http') || faction.flagUrl.startsWith('data:')) {
      return faction.flagUrl;
    }
    return cdn`${faction.flagUrl}`;
  }
  if (faction.avatarId) {
    if (faction.avatarId.startsWith('/') || faction.avatarId.startsWith('http') || faction.avatarId.startsWith('data:')) {
      return faction.avatarId;
    }
    const [url] = getUrlsFromMediaIdAndName(faction.avatarId, 'avatar');
    return url ? cdn`${url}` : null;
  }
  return null;
}

const OUTER_SHIELD_PATH = 'M50 3 C57 3 62 9 67 12 C73 15 80 14 85 18 C89 22 88 28 92 31 C96 34 96 42 94 49 C92 61 88 73 79 82 C70 91 58 96 50 99 C42 96 30 91 21 82 C12 73 8 61 6 49 C4 42 4 34 8 31 C12 28 11 22 15 18 C20 14 27 15 33 12 C38 9 43 3 50 3 Z';
const INNER_SHIELD_PATH = 'M50 11 C55 11 59 16 64 19 C69 21 75 20 79 23 C82 26 81 31 84 34 C87 37 87 43 86 49 C84 59 80 69 73 77 C66 84 57 88 50 91 C43 88 34 84 27 77 C20 69 16 59 14 49 C13 43 13 37 16 34 C19 31 18 26 21 23 C25 20 31 21 36 19 C41 16 45 11 50 11 Z';

const HeraldicShield = ({
  faction,
  variant = 'peace',
  side = 'left',
  ariaLabel = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `herald-clip-${uid}`;
  const metalGradId = `herald-metal-${uid}`;
  const sheenGradId = `herald-sheen-${uid}`;
  const innerShadeId = `herald-shade-${uid}`;
  const fallbackGradId = `herald-fallback-${uid}`;

  const emblemUrl = resolveFactionEmblemUrl(faction);
  const factionName = faction?.name || 'Faction';
  const tagText = (faction?.tag || faction?.name?.slice(0, 3) || '???').toUpperCase().slice(0, 4);
  const isLeft = side === 'left' || side === 'attacker';

  return (
    <div
      className={`herald-shield is-${variant} is-${side}`}
      title={`${factionName}${faction?.rank ? ` (${faction.rank})` : ''}`}
      aria-label={ariaLabel || factionName}
    >
      <svg
        className="herald-shield-svg"
        viewBox="0 0 100 104"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={INNER_SHIELD_PATH} />
          </clipPath>
          <linearGradient id={metalGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f5de9a" />
            <stop offset="28%" stopColor="#c79b44" />
            <stop offset="56%" stopColor="#8a6321" />
            <stop offset="82%" stopColor="#e2be68" />
            <stop offset="100%" stopColor="#5d4112" />
          </linearGradient>
          <linearGradient id={sheenGradId} x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,248,220,0.42)" />
            <stop offset="32%" stopColor="rgba(255,255,255,0.06)" />
            <stop offset="72%" stopColor="rgba(0,0,0,0.18)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.52)" />
          </linearGradient>
          <radialGradient id={innerShadeId} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.18)" />
            <stop offset="65%" stopColor="rgba(0,0,0,0)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.46)" />
          </radialGradient>
          <linearGradient id={fallbackGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isLeft ? '#7f1d1d' : '#1e3a8a'} />
            <stop offset="55%" stopColor={isLeft ? '#991b1b' : '#1d4ed8'} />
            <stop offset="100%" stopColor={isLeft ? '#450a0a' : '#172554'} />
          </linearGradient>
        </defs>

        {/* Outer metallic drop shadow rim */}
        <path
          d={OUTER_SHIELD_PATH}
          fill="#1b1408"
          transform="translate(0 2.5)"
          opacity="0.72"
        />

        {/* Sculpted gold scalloped shield frame */}
        <path
          d={OUTER_SHIELD_PATH}
          fill={`url(#${metalGradId})`}
          stroke="#2b1e0a"
          strokeWidth="1.6"
        />

        {/* Top crest scroll detail */}
        <path
          d="M42 10 Q50 3 58 10"
          fill="none"
          stroke="#fff0be"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.82"
        />

        {/* Inner recessed edge */}
        <path
          d={INNER_SHIELD_PATH}
          fill="#111111"
          stroke="#3b290d"
          strokeWidth="2.2"
        />

        {/* Clipped flag / fallback heraldry */}
        <g clipPath={`url(#${clipId})`}>
          {emblemUrl ? (
            <image
              href={emblemUrl}
              x="10"
              y="10"
              width="80"
              height="82"
              preserveAspectRatio="xMidYMid slice"
            />
          ) : (
            <>
              <rect x="10" y="10" width="80" height="82" fill={`url(#${fallbackGradId})`} />
              <path
                d="M10 49 H90 M50 10 V92"
                stroke="rgba(245, 222, 154, 0.32)"
                strokeWidth="7"
              />
              <text
                x="50"
                y="56"
                textAnchor="middle"
                fill="#f8e7b5"
                fontSize={tagText.length > 3 ? '18' : '22'}
                fontWeight="800"
                fontFamily="Georgia, serif"
                letterSpacing="1"
              >
                {tagText}
              </text>
            </>
          )}
          {/* Embossed curved parchment/metal shading */}
          <rect x="10" y="10" width="80" height="82" fill={`url(#${innerShadeId})`} />
          <rect x="10" y="10" width="80" height="82" fill={`url(#${sheenGradId})`} />
          {/* Diagonal woven-flag highlight crease */}
          <path
            d="M10 34 C32 22 68 42 90 28 L90 39 C68 53 32 33 10 45 Z"
            fill="rgba(255,255,255,0.09)"
          />
        </g>

        {/* Crisp inner bevel ring */}
        <path
          d={INNER_SHIELD_PATH}
          fill="none"
          stroke="rgba(255, 232, 165, 0.65)"
          strokeWidth="1"
        />

        {/* Subtle brass rivets */}
        <circle cx="50" cy="6.8" r="1.4" fill="#fff2c4" opacity="0.85" />
        <circle cx="17.5" cy="21" r="1.15" fill="#fff2c4" opacity="0.7" />
        <circle cx="82.5" cy="21" r="1.15" fill="#fff2c4" opacity="0.7" />
        <circle cx="50" cy="95" r="1.2" fill="#e8c876" opacity="0.75" />
      </svg>
    </div>
  );
};

export default HeraldicShield;

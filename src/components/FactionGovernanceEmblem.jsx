/*
 * Bespoke vector heraldic & ideological emblems for Faction Cultures,
 * Ideologies, and Government Types. Pure inline SVG — zero external asset failures.
 */

/* eslint-disable camelcase */

const EMBLEM_PATHS = {
  // Cultures (15)
  fleur_crown: (
    <>
      <path d="M12 3c1.6 2.2 2.4 4.2 2.4 6.2 0 1.3-.5 2.4-1.3 3.2h3.4c.3-1.4 1.3-2.5 2.7-2.8-.1 2.2-.9 4-2.5 5H14v2.6h2.4v2H7.6v-2H10v-2.6H7.3c-1.6-1-2.4-2.8-2.5-5 1.4.3 2.4 1.4 2.7 2.8h3.4c-.8-.8-1.3-1.9-1.3-3.2C9.6 7.2 10.4 5.2 12 3Z" />
      <rect x="6.5" y="19.5" width="11" height="1.8" rx="0.9" />
    </>
  ),
  crowned_lion: (
    <>
      <path d="M5 8.5 7.8 11 12 6l4.2 5L19 8.5l-1.2 6.8H6.2L5 8.5Z" />
      <path d="M6.5 16.5h11v2.2c0 1.4-2.5 2.8-5.5 2.8s-5.5-1.4-5.5-2.8v-2.2Z" />
      <circle cx="12" cy="4.2" r="1.3" />
    </>
  ),
  apostolic_cross: (
    <>
      <path d="M11 3h2v3h3.2v2H13v2.5h4.5v2H13V19h2.5v2h-7v-2H11v-6.5H6.5v-2H11V8H7.8V6H11V3Z" />
    </>
  ),
  imperial_eagle: (
    <>
      <path d="M12 4.5 13.8 7h4.9l-2.6 3 2.1 2.2-4 .5L12 19.5l-2.2-6.8-4-.5 2.1-2.2-2.6-3h4.9L12 4.5Z" />
      <path d="M9.4 18.8h5.2l1.2 2H8.2l1.2-2Z" />
    </>
  ),
  double_eagle: (
    <>
      <path d="M8.5 5.2 10.6 7l1.4-1.8L13.4 7l2.1-1.8L17 8.4l3 .8-2.8 3.2 1.6 2.4-4.2-.2L12 20l-2.6-5.4-4.2.2 1.6-2.4L4 9.2l3-.8 1.5-3.2Z" />
      <circle cx="12" cy="11.6" r="1.7" fill="currentColor" opacity="0.35" />
    </>
  ),
  sol_de_mayo: (
    <>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.2 13.1 6h-2.2L12 2.2Zm0 19.6L10.9 18h2.2L12 21.8ZM2.2 12 6 10.9v2.2L2.2 12Zm19.6 0L18 13.1v-2.2L21.8 12ZM5.1 5.1l3.4 1.9-1.5 1.5-1.9-3.4Zm13.8 13.8-3.4-1.9 1.5-1.5 1.9 3.4Zm0-13.8-1.9 3.4-1.5-1.5 3.4-1.9ZM5.1 18.9l1.9-3.4 1.5 1.5-3.4 1.9Z" />
    </>
  ),
  slavic_star: (
    <>
      <path d="M12 2.5 14.3 8l5.7.6-4.3 3.8 1.3 5.6L12 15l-5 3 1.3-5.6L4 8.6 9.7 8 12 2.5Z" />
      <circle cx="12" cy="11.5" r="2" fill="currentColor" opacity="0.28" />
    </>
  ),
  crescent_star: (
    <>
      <path d="M13.5 4.2a7.8 7.8 0 1 0 5.6 13.2 6.2 6.2 0 1 1-5.6-13.2Z" />
      <path d="m17.3 7.5.9 1.9 2.1.3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.4 2.1-.3.9-1.9Z" />
    </>
  ),
  ottoman_crescent: (
    <>
      <path d="M11.6 3.8a8.2 8.2 0 1 0 6.8 12.8 6.4 6.4 0 1 1-6.8-12.8Z" />
      <path d="m17.6 8.2.8 1.8 2 .2-1.5 1.3.4 2-1.7-1-1.8 1 .4-2-1.4-1.3 1.9-.2.9-1.8Z" />
    </>
  ),
  persian_sun: (
    <>
      <path d="M12 4.2c3.8 0 6.8 3 6.8 6.8H5.2c0-3.8 3-6.8 6.8-6.8Z" />
      <path d="M4 13.5h16v2.2c0 2.5-3.6 4.5-8 4.5s-8-2-8-4.5v-2.2Z" />
      <path d="M12 1.8v1.6M6.2 4.3l1.1 1.1M17.8 4.3l-1.1 1.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  ),
  steppe_tamga: (
    <>
      <path d="M12 3.2 18.5 9.8 15.8 12.4 13.2 9.8V20.5h-2.4V9.8L8.2 12.4 5.5 9.8 12 3.2Z" />
      <path d="M6 16.5h12v2H6v-2Z" />
    </>
  ),
  jade_dragon: (
    <>
      <path d="M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6Zm0 3a5.8 5.8 0 1 1 0 11.6 5.8 5.8 0 0 1 0-11.6Z" />
      <path d="M9.5 9.5h5v5h-5v-5Z" />
    </>
  ),
  rising_mon: (
    <>
      <circle cx="12" cy="12" r="4.6" />
      <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3.4 2.4" />
    </>
  ),
  dharma_chakra: (
    <>
      <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 3.8v16.4M3.8 12h16.4M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8" stroke="currentColor" strokeWidth="1.5" />
    </>
  ),
  sun_feather: (
    <>
      <path d="M12 3c3.2 2.6 5 6.3 5 10.6 0 2.1-.6 3.9-1.7 5.2L13 16.5V21h-2v-4.5l-2.3 2.3C7.6 17.5 7 15.7 7 13.6 7 9.3 8.8 5.6 12 3Z" />
    </>
  ),
  armenian_eternity: (
    <>
      <circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="1.9" />
      <path
        d="M12 4.4c1.9.6 3.1 2.2 2.9 4.2M17.4 6.6c.9 1.8.6 3.8-.9 5.1M19.6 12c-.6 1.9-2.2 3.1-4.2 2.9M17.4 17.4c-1.8.9-3.8.6-5.1-.9M12 19.6c-1.9-.6-3.1-2.2-2.9-4.2M6.6 17.4c-.9-1.8-.6-3.8.9-5.1M4.4 12c.6-1.9 2.2-3.1 4.2-2.9M6.6 6.6c1.8-.9 3.8-.6 5.1.9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </>
  ),

  // Ideologies (6)
  crown: (
    <>
      <path d="M3.5 8.5 7.5 12 12 5.5 16.5 12l4-3.5L19 17.5H5L3.5 8.5Z" />
      <rect x="5" y="18.8" width="14" height="2" rx="1" />
    </>
  ),
  olive_sun: (
    <>
      <path d="M12 3.2 19 7v2H5V7l7-3.8Z" />
      <path d="M6.8 10.5h2v6.5h-2v-6.5Zm4.2 0h2v6.5h-2v-6.5Zm4.2 0h2v6.5h-2v-6.5Z" />
      <rect x="4.5" y="18.2" width="15" height="2.2" rx="0.8" />
    </>
  ),
  gear_wheat: (
    <>
      <path d="M12 3.2 13.8 8l5.1.3-3.9 3.2 1.3 4.9L12 13.8l-4.3 2.6L9 11.5 5.1 8.3 10.2 8 12 3.2Z" />
      <path d="M5 17.8c2.2 1.8 4.6 2.6 7 2.6s4.8-.8 7-2.6l-1.4-1.5c-1.7 1.3-3.6 1.9-5.6 1.9s-3.9-.6-5.6-1.9L5 17.8Z" />
    </>
  ),
  rose_gear: (
    <>
      <circle cx="12" cy="11.5" r="5.2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="3.2 2" />
      <circle cx="12" cy="11.5" r="2.6" />
      <path d="M11 16.8h2V21h-2v-4.2ZM7.5 19.2c1.4-.9 2.9-1.4 4.5-1.4s3.1.5 4.5 1.4l-1 1.6c-1.1-.7-2.3-1-3.5-1s-2.4.3-3.5 1l-1-1.6Z" />
    </>
  ),
  circle_a: (
    <>
      <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 5.2 17 18.2h-2.3l-1-2.8h-3.4l-1 2.8H7L12 5.2Zm0 4.2-1.1 3.7h2.2L12 9.4Z" />
    </>
  ),
  iron_bastion: (
    <>
      <path d="M5.5 4.5h13v9.2c0 3.7-2.8 6.4-6.5 7.5-3.7-1.1-6.5-3.8-6.5-7.5V4.5Z" fill="none" stroke="currentColor" strokeWidth="2.1" />
      <path d="M12 7.2 14.5 11h-1.5v5.8h-2V11H9.5L12 7.2Z" />
    </>
  ),

  // Governments (4)
  monarchy: (
    <>
      <path d="M3.5 8.5 7.5 12 12 5.5 16.5 12l4-3.5L19 17.5H5L3.5 8.5Z" />
      <rect x="5" y="18.8" width="14" height="2" rx="1" />
    </>
  ),
  democracy: (
    <>
      <path d="M12 3.2 19 7v2H5V7l7-3.8Z" />
      <path d="M6.8 10.5h2v6.5h-2v-6.5Zm4.2 0h2v6.5h-2v-6.5Zm4.2 0h2v6.5h-2v-6.5Z" />
      <rect x="4.5" y="18.2" width="15" height="2.2" rx="0.8" />
    </>
  ),
  commune: (
    <>
      <circle cx="12" cy="8.2" r="2.6" />
      <circle cx="6.8" cy="13.6" r="2.2" />
      <circle cx="17.2" cy="13.6" r="2.2" />
      <path d="M4.5 19.5c.8-2 2.4-3.1 4.6-3.1 1 0 2 .3 2.9.9.9-.6 1.9-.9 2.9-.9 2.2 0 3.8 1.1 4.6 3.1H4.5Z" />
    </>
  ),
  tyranny: (
    <>
      <path d="M12 3 19.5 6.4v5.8c0 4.5-3.1 7.6-7.5 9-4.4-1.4-7.5-4.5-7.5-9V6.4L12 3Z" fill="none" stroke="currentColor" strokeWidth="2.1" />
      <path d="M9 10h6v2h-2v5h-2v-5H9v-2Z" />
    </>
  ),
};

const FactionGovernanceEmblem = ({
  emblemId = 'crown',
  size = 20,
  color = 'currentColor',
  className = '',
  title = '',
}) => {
  const glyph = EMBLEM_PATHS[emblemId] || EMBLEM_PATHS.crown;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={color}
      className={`fc-emblem-svg ${className}`.trim()}
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {glyph}
    </svg>
  );
};

export default FactionGovernanceEmblem;

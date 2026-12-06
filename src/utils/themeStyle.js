/*
 * Theme style normalization and legacy migration helpers.
 */

export const REMOVED_STYLE_ALIASES = Object.freeze({
  arkeros: 'pixelstates',
  arkerite: 'pixelstates',
  otag: 'oriental',
  'otağ': 'oriental',
});

export function normalizeStyleName(style, availableStyles = null) {
  const raw = typeof style === 'string' ? style.trim() : '';
  if (!raw) {
    return 'default';
  }
  const normalized = REMOVED_STYLE_ALIASES[raw.toLowerCase()] || raw;
  if (
    availableStyles
    && normalized !== 'default'
    && !Object.prototype.hasOwnProperty.call(availableStyles, normalized)
  ) {
    return Object.prototype.hasOwnProperty.call(availableStyles, 'pixelstates')
      ? 'pixelstates'
      : 'default';
  }
  return normalized;
}

/*
 * Zoom-aware cache busting helpers for 2D canvas WebP tiles.
 *
 * The server tile pyramid (src/core/tileserver.js) updates closer zoom levels
 * more frequently than distant zoom levels (ranging from ~6s at zoom max-1 to
 * ~27h at zoom 0). Some reverse proxies / CDNs serve `/tiles/*.webp` with very
 * long `Expires` / `Cache-Control: max-age` headers (e.g. nginx `expires max;`),
 * which causes normal browsers to freeze zoomed-out tiles at the player's very
 * first visit while Incognito mode displays the real server progression.
 *
 * Appending a deterministic zoom-scoped time bucket to tile URLs ensures:
 *  - Existing browsers with long-cached `?v=20261004-world-land` tiles
 *    immediately fetch fresh tiles without requiring manual cache clearing.
 *  - Normal browsers match Incognito's gradual past-to-present zoom progression.
 *  - Within each zoom bucket, repeated tile requests still hit browser cache.
 */

import { TILE_CACHE_VERSION } from '../core/constants.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * Returns the browser cache bucket duration (in ms) for a given tile zoom level.
 * Uses `invZoom = maxTiledZoom - zoom` so it scales cleanly to any canvas size.
 */
export function getTileRefreshIntervalMs(zoom, maxTiledZoom = 8) {
  const safeMax = Math.max(1, Math.floor(Number(maxTiledZoom) || 8));
  const safeZoom = Math.max(0, Math.floor(Number(zoom) || 0));
  const invZoom = Math.max(1, safeMax - safeZoom);

  if (invZoom <= 1) return 1 * MINUTE; // ~6s on server
  if (invZoom === 2) return 2 * MINUTE; // ~24s on server
  if (invZoom === 3) return 3 * MINUTE; // ~96s on server
  if (invZoom === 4) return 5 * MINUTE; // ~6.4m on server
  if (invZoom === 5) return 10 * MINUTE; // ~25.6m on server
  if (invZoom === 6) return 20 * MINUTE; // ~1.7h on server
  return 30 * MINUTE; // zoom 0-1 (~6.8h - ~27.3h on server)
}

/**
 * Computes the deterministic integer time bucket for a tile zoom level.
 */
export function getTileCacheBucket(zoom, maxTiledZoom = 8, now = Date.now()) {
  const intervalMs = getTileRefreshIntervalMs(zoom, maxTiledZoom);
  const safeNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  return Math.floor(Math.max(0, safeNow) / intervalMs);
}

/**
 * Builds a cache-busted tile URL with a deterministic zoom-scoped version param.
 */
export function buildVersionedTileUrl(
  baseUrl,
  zoom,
  maxTiledZoom = 8,
  now = Date.now(),
) {
  const url = String(baseUrl || '');
  if (!url) return url;
  const safeZoom = Math.max(0, Math.floor(Number(zoom) || 0));
  const bucket = getTileCacheBucket(safeZoom, maxTiledZoom, now);
  const versionParam = `${TILE_CACHE_VERSION}-z${safeZoom}-${bucket}`;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(versionParam)}`;
}

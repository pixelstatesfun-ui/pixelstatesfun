/*
 * Production Active Pixel Zones renderer, state store, unique contributor counter,
 * and automatic area screenshot + war-zone expansion capture.
 * 100% compatible with both Renderer2D (live PixelStates) and Fire.jsx window.
 */

import { worldToScreen } from '../core/utils.js';
import { TILE_SIZE } from '../core/constants.js';

const MAX_MARKER_SCALE = 0.25;
const MAX_VISIBLE_MARKERS = 150;
const MIN_ZONE_PIXELS = 1;
const DEFAULT_ZONE_RADIUS = 16;
const ZONE_SIZE = 32;
const ZONE_MERGE_MARGIN = 24;
// Longer fire visibility: 10 minutes
const ZONE_TIMEOUT = 10 * 60 * 1000;
const MAX_SNAPSHOT_HISTORY = 3;
const MAX_CACHED_ZONE_SNAPSHOTS = 16;
const MAX_LOCAL_ZONES = 120;
const SNAPSHOT_EXPANSION_COOLDOWN_MS = 400;

const syncedActivityByCanvas = new Map();
const localZonesByCanvas = new Map();
const snapshotsByCanvas = new Map();
const pendingSnapshots = new Set();
let snapshotProvider = null;
let activeSnapshotConsumers = 0;
let zonesVersion = 0;
let nextLocalZoneId = 1;

function getCanvasSnapshots(canvasId) {
  const id = String(canvasId);
  let map = snapshotsByCanvas.get(id);
  if (!map) {
    map = new Map();
    snapshotsByCanvas.set(id, map);
  }
  return map;
}

function getBoundsMetrics(zone) {
  const minX = Math.floor(
    Number.isFinite(zone.minX) ? zone.minX : zone.x - DEFAULT_ZONE_RADIUS,
  );
  const minY = Math.floor(
    Number.isFinite(zone.minY) ? zone.minY : zone.y - DEFAULT_ZONE_RADIUS,
  );
  const maxX = Math.ceil(
    Number.isFinite(zone.maxX) ? zone.maxX : zone.x + DEFAULT_ZONE_RADIUS,
  );
  const maxY = Math.ceil(
    Number.isFinite(zone.maxY) ? zone.maxY : zone.y + DEFAULT_ZONE_RADIUS,
  );
  const width = Math.max(1, maxX - minX + 1);
  const height = Math.max(1, maxY - minY + 1);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    area: width * height,
  };
}

function hasBoundsExpanded(prevBounds, nextBounds) {
  if (!prevBounds) return true;
  return (
    nextBounds.minX < prevBounds.minX
    || nextBounds.minY < prevBounds.minY
    || nextBounds.maxX > prevBounds.maxX
    || nextBounds.maxY > prevBounds.maxY
  );
}

function normalizeSnapshotPayload(payload) {
  if (!payload) return null;
  if (typeof payload === 'string') {
    return {
      dataUrl: payload,
      imageWidth: 1000,
      imageHeight: 500,
    };
  }
  if (typeof payload === 'object' && typeof payload.dataUrl === 'string' && payload.dataUrl) {
    return {
      dataUrl: payload.dataUrl,
      imageWidth: Number(payload.outW || payload.imageWidth) || 1000,
      imageHeight: Number(payload.outH || payload.imageHeight) || 500,
    };
  }
  return null;
}

function stripSnapshotFields(zone) {
  if (!zone) return zone;
  return {
    ...zone,
    screenshot: null,
    screenshotWidth: null,
    screenshotHeight: null,
    screenshotUpdatedAt: null,
    screenshotRevision: 0,
    screenshotExpanded: false,
    screenshotHistory: [],
  };
}

function commitZoneSnapshot(canvasId, zoneKey, bounds, rawPayload, capturedAt) {
  if (activeSnapshotConsumers <= 0) return null;
  const normalized = normalizeSnapshotPayload(rawPayload);
  if (!normalized) return null;
  const snapshots = getCanvasSnapshots(canvasId);
  const existing = snapshots.get(zoneKey);
  const revision = existing ? existing.revision + 1 : 1;
  const entry = {
    dataUrl: normalized.dataUrl,
    imageWidth: normalized.imageWidth,
    imageHeight: normalized.imageHeight,
    capturedAt,
    bounds,
    revision,
    expanded: revision > 1,
  };
  const history = existing
    ? [...existing.history, entry].slice(-MAX_SNAPSHOT_HISTORY)
    : [entry];
  const record = {
    ...entry,
    history,
  };
  if (snapshots.has(zoneKey)) {
    snapshots.delete(zoneKey);
  }
  snapshots.set(zoneKey, record);
  while (snapshots.size > MAX_CACHED_ZONE_SNAPSHOTS) {
    const oldestKey = snapshots.keys().next().value;
    if (oldestKey === undefined) break;
    snapshots.delete(oldestKey);
  }

  const synced = syncedActivityByCanvas.get(String(canvasId));
  if (synced && synced.has(zoneKey)) {
    const prevEntry = synced.get(zoneKey);
    synced.set(zoneKey, {
      ...prevEntry,
      zone: attachSnapshotFields(prevEntry.zone, record),
    });
  }
  zonesVersion += 1;
  return record;
}

function ensureZoneSnapshot(
  canvasId,
  zoneKey,
  zone,
  now = Date.now(),
  forceCapture = false,
) {
  const id = String(canvasId);
  const snapshots = getCanvasSnapshots(id);
  const existing = snapshots.get(zoneKey);
  if (!forceCapture && activeSnapshotConsumers <= 0) {
    return existing || null;
  }
  const bounds = getBoundsMetrics(zone);
  const expanded = existing ? hasBoundsExpanded(existing.bounds, bounds) : false;

  if (existing && !expanded) {
    return existing;
  }
  if (
    existing
    && expanded
    && (now - existing.capturedAt) < SNAPSHOT_EXPANSION_COOLDOWN_MS
  ) {
    return existing;
  }

  const inflightKey = `${id}:${zoneKey}`;
  if (pendingSnapshots.has(inflightKey)) {
    return existing || null;
  }

  if (typeof snapshotProvider !== 'function') {
    return existing || null;
  }

  let result = null;
  try {
    result = snapshotProvider(Number(canvasId), {
      ...bounds,
      x: zone.x,
      y: zone.y,
      count: zone.count,
      users: zone.users,
    });
  } catch {
    result = null;
  }

  if (result && typeof result.then === 'function') {
    pendingSnapshots.add(inflightKey);
    result
      .then((asyncPayload) => {
        if (asyncPayload) {
          commitZoneSnapshot(id, zoneKey, bounds, asyncPayload, Date.now());
        }
      })
      .catch(() => {
        // Ignore transient tile/chunk fetch failures
      })
      .finally(() => {
        pendingSnapshots.delete(inflightKey);
      });
    return existing || null;
  }

  if (!result) {
    return existing || null;
  }

  return commitZoneSnapshot(id, zoneKey, bounds, result, now);
}

function attachSnapshotFields(zone, snapshot) {
  const bounds = getBoundsMetrics(zone);
  return {
    ...zone,
    width: bounds.width,
    height: bounds.height,
    screenshot: snapshot ? snapshot.dataUrl : null,
    screenshotWidth: snapshot ? snapshot.imageWidth : null,
    screenshotHeight: snapshot ? snapshot.imageHeight : null,
    screenshotUpdatedAt: snapshot ? snapshot.capturedAt : null,
    screenshotRevision: snapshot ? snapshot.revision : 0,
    screenshotExpanded: snapshot ? snapshot.expanded : false,
    screenshotHistory: snapshot ? snapshot.history : [],
  };
}

function normalizeZone(zone, index = 0) {
  const x = Number(zone.x);
  const y = Number(zone.y);
  const count = Math.max(1, Math.round(Number(zone.count) || 1));
  const users = Math.max(
    1,
    Math.round(Number(zone.users ?? zone.userCount ?? 1) || 1),
  );
  const zoneKey = zone.id
    || `s:${Math.round(x / (ZONE_SIZE * 4))}:${Math.round(y / (ZONE_SIZE * 4))}:${index}`;
  return {
    id: zoneKey,
    x,
    y,
    count,
    users,
    minX: Number.isFinite(zone.minX) ? zone.minX : x - DEFAULT_ZONE_RADIUS,
    minY: Number.isFinite(zone.minY) ? zone.minY : y - DEFAULT_ZONE_RADIUS,
    maxX: Number.isFinite(zone.maxX) ? zone.maxX : x + DEFAULT_ZONE_RADIUS,
    maxY: Number.isFinite(zone.maxY) ? zone.maxY : y + DEFAULT_ZONE_RADIUS,
  };
}

function findMatchingLocalZone(bucket, x, y) {
  let matched = null;
  let bestDist = Infinity;
  bucket.forEach((zone) => {
    const withinBox = (
      x >= zone.minX - ZONE_MERGE_MARGIN
      && x <= zone.maxX + ZONE_MERGE_MARGIN
      && y >= zone.minY - ZONE_MERGE_MARGIN
      && y <= zone.maxY + ZONE_MERGE_MARGIN
    );
    if (withinBox) {
      const dist = Math.hypot(x - zone.x, y - zone.y);
      if (dist < bestDist) {
        bestDist = dist;
        matched = zone;
      }
    }
  });
  return matched;
}

function findMatchingSyncedKey(previousMap, normalized) {
  if (previousMap.has(normalized.id)) return normalized.id;
  let matchedKey = null;
  let bestDist = Infinity;
  previousMap.forEach((entry, key) => {
    const prev = entry.zone;
    const overlaps = (
      normalized.minX <= prev.maxX + ZONE_SIZE
      && normalized.maxX >= prev.minX - ZONE_SIZE
      && normalized.minY <= prev.maxY + ZONE_SIZE
      && normalized.maxY >= prev.minY - ZONE_SIZE
    );
    if (overlaps) {
      const dist = Math.hypot(normalized.x - prev.x, normalized.y - prev.y);
      if (dist < bestDist) {
        bestDist = dist;
        matchedKey = key;
      }
    }
  });
  return matchedKey || normalized.id;
}

export function registerZoneSnapshotProvider(providerFn) {
  snapshotProvider = typeof providerFn === 'function' ? providerFn : null;
  return () => {
    if (snapshotProvider === providerFn) {
      snapshotProvider = null;
    }
  };
}

export function clearZoneSnapshots(canvasId = null) {
  if (canvasId === null || canvasId === undefined) {
    snapshotsByCanvas.clear();
    syncedActivityByCanvas.forEach((synced) => {
      synced.forEach((entry, key) => {
        synced.set(key, {
          ...entry,
          zone: stripSnapshotFields(entry.zone),
        });
      });
    });
    return;
  }
  const id = String(canvasId);
  snapshotsByCanvas.delete(id);
  const synced = syncedActivityByCanvas.get(id);
  if (synced) {
    synced.forEach((entry, key) => {
      synced.set(key, {
        ...entry,
        zone: stripSnapshotFields(entry.zone),
      });
    });
  }
}

export function setZoneSnapshotsActive(active) {
  if (active) {
    activeSnapshotConsumers += 1;
    zonesVersion += 1;
    return;
  }
  activeSnapshotConsumers = Math.max(0, activeSnapshotConsumers - 1);
  if (activeSnapshotConsumers === 0) {
    clearZoneSnapshots();
  }
}

export function setActivePixelZones(canvasId, zones) {
  if (canvasId === null || canvasId === undefined) return;
  const id = String(canvasId);
  const now = Date.now();
  const previous = syncedActivityByCanvas.get(id) || new Map();
  const updated = new Map();

  if (Array.isArray(zones)) {
    zones.forEach((rawZone, index) => {
      const normalized = normalizeZone(rawZone, index);
      const stableKey = findMatchingSyncedKey(previous, normalized);
      const withKey = { ...normalized, id: stableKey };
      const snapshot = ensureZoneSnapshot(id, stableKey, withKey, now);
      updated.set(stableKey, {
        zone: attachSnapshotFields(withKey, snapshot),
        lastActivity: now,
      });
    });
  }

  previous.forEach((data, key) => {
    if (!updated.has(key) && now - data.lastActivity < ZONE_TIMEOUT) {
      updated.set(key, data);
    }
  });

  syncedActivityByCanvas.set(id, updated);
  zonesVersion += 1;
}

export function recordActivePixels(canvasId, points, actorId = 'guest') {
  if (
    canvasId === null
    || canvasId === undefined
    || !Array.isArray(points)
    || !points.length
  ) {
    return;
  }
  const id = String(canvasId);
  const now = Date.now();
  let bucket = localZonesByCanvas.get(id);
  if (!bucket) {
    bucket = new Map();
    localZonesByCanvas.set(id, bucket);
  }
  const actorValue = String(actorId || 'guest');
  const touchedKeys = new Set();

  points.forEach(([rawX, rawY]) => {
    const x = Math.round(Number(rawX));
    const y = Math.round(Number(rawY));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const existing = findMatchingLocalZone(bucket, x, y);
    if (existing) {
      existing.count += 1;
      existing.users.add(actorValue);
      existing.minX = Math.min(existing.minX, x);
      existing.minY = Math.min(existing.minY, y);
      existing.maxX = Math.max(existing.maxX, x);
      existing.maxY = Math.max(existing.maxY, y);
      existing.x = (existing.minX + existing.maxX) / 2;
      existing.y = (existing.minY + existing.maxY) / 2;
      existing.updatedAt = now;
      touchedKeys.add(existing.id);
    } else {
      const zoneId = `local:${nextLocalZoneId}`;
      nextLocalZoneId += 1;
      bucket.set(zoneId, {
        id: zoneId,
        x,
        y,
        count: 1,
        users: new Set([actorValue]),
        minX: x,
        minY: y,
        maxX: x,
        maxY: y,
        updatedAt: now,
      });
      touchedKeys.add(zoneId);
    }
  });

  if (bucket.size > MAX_LOCAL_ZONES) {
    bucket.forEach((zone, key) => {
      if (now - zone.updatedAt >= ZONE_TIMEOUT) {
        bucket.delete(key);
        snapshotsByCanvas.get(id)?.delete(key);
      }
    });
    while (bucket.size > MAX_LOCAL_ZONES) {
      const oldestKey = bucket.keys().next().value;
      if (oldestKey === undefined) break;
      bucket.delete(oldestKey);
      snapshotsByCanvas.get(id)?.delete(oldestKey);
    }
  }

  if (activeSnapshotConsumers > 0) {
    touchedKeys.forEach((zoneKey) => {
      const zone = bucket.get(zoneKey);
      if (!zone) return;
      ensureZoneSnapshot(
        id,
        zoneKey,
        {
          id: zoneKey,
          x: zone.x,
          y: zone.y,
          count: zone.count,
          users: Math.max(1, zone.users.size),
          minX: zone.minX,
          minY: zone.minY,
          maxX: zone.maxX,
          maxY: zone.maxY,
        },
        now,
      );
    });
  }

  zonesVersion += 1;
}

export function recordActivePixel(canvasId, x, y, actorId = 'guest') {
  recordActivePixels(canvasId, [[x, y]], actorId);
}

export function getActivePixelZonesVersion() {
  return zonesVersion;
}

export function getActivePixelZones(
  canvasId,
  { captureSnapshots = activeSnapshotConsumers > 0 } = {},
) {
  if (canvasId === null || canvasId === undefined) return [];
  const id = String(canvasId);
  const now = Date.now();
  const snapshots = snapshotsByCanvas.get(id) || null;
  const result = [];

  const synced = syncedActivityByCanvas.get(id);
  if (synced) {
    let changed = false;
    synced.forEach((data, key) => {
      if (now - data.lastActivity >= ZONE_TIMEOUT) {
        synced.delete(key);
        snapshots?.delete(key);
        changed = true;
      } else if (captureSnapshots) {
        const snapshot = ensureZoneSnapshot(id, key, data.zone, now, true);
        result.push(attachSnapshotFields(data.zone, snapshot));
      } else {
        result.push(data.zone);
      }
    });
    if (changed) zonesVersion += 1;
  }

  const local = localZonesByCanvas.get(id);
  if (local) {
    local.forEach((zone, key) => {
      if (now - zone.updatedAt >= ZONE_TIMEOUT) {
        local.delete(key);
        snapshots?.delete(key);
      } else {
        const normalized = {
          id: key,
          x: zone.x,
          y: zone.y,
          count: zone.count,
          users: Math.max(1, zone.users.size),
          minX: zone.minX,
          minY: zone.minY,
          maxX: zone.maxX,
          maxY: zone.maxY,
        };
        const snapshot = captureSnapshots
          ? (snapshots?.get(key) || ensureZoneSnapshot(id, key, normalized, now, true))
          : (snapshots?.get(key) || null);
        result.push(attachSnapshotFields(normalized, snapshot));
      }
    });
  }

  return result;
}

export function hasActivePixelActivity(canvasId) {
  if (canvasId === null || canvasId === undefined) return false;
  const id = String(canvasId);
  const now = Date.now();

  const synced = syncedActivityByCanvas.get(id);
  if (synced && synced.size > 0) {
    for (const data of synced.values()) {
      if (now - data.lastActivity < ZONE_TIMEOUT) {
        return true;
      }
    }
  }

  const local = localZonesByCanvas.get(id);
  if (local && local.size > 0) {
    for (const zone of local.values()) {
      if (now - zone.updatedAt < ZONE_TIMEOUT) {
        return true;
      }
    }
  }

  return false;
}

export function renderActivePixelZones(
  context,
  canvasId,
  viewport,
  view,
  scale,
) {
  if (scale > MAX_MARKER_SCALE) return;
  getVisibleClusters(canvasId, viewport, view, scale)
    .slice(0, MAX_VISIBLE_MARKERS)
    .forEach((cluster) => {
      if (cluster.pixels < MIN_ZONE_PIXELS) return;
      drawActivityMarker(
        context,
        cluster.screenX,
        cluster.screenY,
        cluster.pixels,
        cluster.users,
      );
    });
}

export function getActivePixelZoneAt(
  canvasId,
  viewport,
  view,
  scale,
  [x, y],
) {
  if (scale > MAX_MARKER_SCALE) return null;
  let closest = null;
  let closestDistance = 24;
  getVisibleClusters(canvasId, viewport, view, scale).forEach((cluster) => {
    if (cluster.pixels < MIN_ZONE_PIXELS) return;
    const distance = Math.hypot(x - cluster.screenX, y - cluster.screenY);
    if (distance <= closestDistance) {
      closest = cluster;
      closestDistance = distance;
    }
  });
  if (!closest) return null;

  const worldWidth = Math.max(
    TILE_SIZE,
    closest.maxX - closest.minX,
  );
  const worldHeight = Math.max(
    TILE_SIZE,
    closest.maxY - closest.minY,
  );
  const targetScale = Math.min(
    18,
    Math.max(
      3,
      Math.min(
        (viewport.width * 0.72) / worldWidth,
        (viewport.height * 0.72) / worldHeight,
      ),
    ),
  );
  return {
    x: closest.worldX,
    y: closest.worldY,
    scale: targetScale,
  };
}

function getVisibleClusters(canvasId, viewport, view, scale) {
  const zones = getActivePixelZones(canvasId, { captureSnapshots: false });
  if (!zones.length) return [];

  const visibleZones = [];
  zones.forEach((zone) => {
    const {
      x, y, count, minX, minY, maxX, maxY,
    } = zone;
    const [screenX, screenY] = worldToScreen(
      view,
      scale,
      viewport,
      [x, y],
    );
    const worldMinX = Number.isFinite(minX)
      ? minX
      : x - DEFAULT_ZONE_RADIUS;
    const worldMinY = Number.isFinite(minY)
      ? minY
      : y - DEFAULT_ZONE_RADIUS;
    const worldMaxX = Number.isFinite(maxX)
      ? maxX
      : x + DEFAULT_ZONE_RADIUS;
    const worldMaxY = Number.isFinite(maxY)
      ? maxY
      : y + DEFAULT_ZONE_RADIUS;
    const screenRadiusX = Math.max(
      DEFAULT_ZONE_RADIUS,
      Math.max(Math.abs(x - worldMinX), Math.abs(worldMaxX - x)),
    ) * scale;
    const screenRadiusY = Math.max(
      DEFAULT_ZONE_RADIUS,
      Math.max(Math.abs(y - worldMinY), Math.abs(worldMaxY - y)),
    ) * scale;
    if (
      screenX < -screenRadiusX - 32
      || screenX > viewport.width + screenRadiusX + 32
      || screenY < -screenRadiusY - 32
      || screenY > viewport.height + screenRadiusY + 32
    ) return;

    visibleZones.push({
      screenX,
      screenY,
      worldX: x,
      worldY: y,
      pixels: count,
      users: zone.users,
      minX: worldMinX,
      maxX: worldMaxX,
      minY: worldMinY,
      maxY: worldMaxY,
    });
  });

  return visibleZones;
}

function drawActivityMarker(context, x, y, count, users) {
  const radius = 20;
  const heat = users
    ? Math.min(1, users / 8)
    : Math.min(1, Math.log10(count + 1) / 4);
  const phase = Date.now() / 180 + 1.7 * (users || count);
  const flameSize = (20 + 16 * heat) * (
    1 + 0.06 * Math.sin(phase) + 0.04 * Math.sin(2.3 * phase)
  );
  const glowRadius = 1.2 * Math.max(flameSize, radius * 2.4);
  const glow = context.createRadialGradient(
    x, y, 0, x, y, glowRadius,
  );
  glow.addColorStop(0, `rgba(255, 120, 0, ${0.35 + 0.2 * heat})`);
  glow.addColorStop(1, 'rgba(255, 60, 0, 0)');

  context.save();
  context.fillStyle = glow;
  context.beginPath();
  context.arc(x, y, glowRadius, 0, Math.PI * 2);
  context.fill();

  context.lineWidth = 3;
  context.fillStyle = '#fff';
  context.strokeStyle = '#f07816';
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.fillStyle = '#f07816';
  context.save();
  context.translate(x, y);
  context.scale(flameSize / 20, flameSize / 20);
  context.translate(-x, -y);
  context.beginPath();
  context.moveTo(x, y + 9);
  context.bezierCurveTo(x - 11, y + 1, x - 4, y - 8, x, y - 14);
  context.bezierCurveTo(x + 1, y - 7, x + 11, y - 3, x + 7, y + 6);
  context.bezierCurveTo(x + 5, y + 11, x + 1, y + 12, x, y + 9);
  context.fill();

  context.fillStyle = '#ffbe36';
  context.beginPath();
  context.ellipse(x + 1, y + 5, 3.5, 5, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();

  if (count >= MIN_ZONE_PIXELS) {
    const badgeX = x + 14;
    const badgeY = y + 14;
    const badgeText = formatActivityCount(count);
    context.fillStyle = '#e34d22';
    context.beginPath();
    context.arc(badgeX, badgeY, 11, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff';
    context.font = 'bold 9px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(badgeText, badgeX, badgeY, 18);
  }

  if (Number.isSafeInteger(users) && users > 0) {
    const userBadgeX = x - 14;
    const userBadgeY = y + 14;
    context.fillStyle = '#1d4ed8';
    context.beginPath();
    context.arc(userBadgeX, userBadgeY, 10, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff';
    context.font = 'bold 9px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(users > 99 ? '99+' : users), userBadgeX, userBadgeY, 16);
  }
  context.restore();
}

function formatActivityCount(count) {
  if (count >= 1000000) {
    const millions = (count / 1000000)
      .toFixed(1)
      .replace(/\.0$/, '');
    return `${millions}M`;
  }
  if (count >= 1000) {
    return `${Math.floor(count / 1000)}k`;
  }
  return String(count);
}

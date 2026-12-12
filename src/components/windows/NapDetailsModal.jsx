/*
 * Read-only Non-Aggression Pact (NAP) content viewer modal.
 * Shared by Diplomatic News, Faction Profile, My Faction, and Diplomacy views
 * so players can inspect full signatories, status, effective dates, treaty clauses,
 * and a low-RAM static WebP map snapshot of the protected territory zones.
 */
/* eslint-disable max-len */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { t } from 'ttag';
import { useSelector } from '../../store/react-redux/index.js';
import { api, cdn } from '../../utils/utag.js';
import { buildVersionedTileUrl } from '../../utils/tileCache.js';
import {
  computeNapMapViewport,
  extractNapTerritoryZones,
  summarizeTreatyTerm,
} from '../../utils/diplomacyRules.js';

const PREVIEW_W = 520;
const PREVIEW_H = 280;
const FALLBACK_CANVAS_SIZES = {
  0: 65536,
  1: 512,
  10: 16384,
  11: 8192,
  12: 16384,
};

function formatDateValue(val) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString();
}

function formatDateTimeValue(val) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString();
}

function getStatusMeta(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'active') return { label: t`Active`, cls: 'status-active' };
  if (normalized === 'pending') return { label: t`Awaiting review`, cls: 'status-pending' };
  if (normalized === 'broken' || normalized === 'terminated' || normalized === 'cancelled') {
    return { label: t`Terminated`, cls: 'status-broken' };
  }
  if (normalized === 'rejected') return { label: t`Rejected`, cls: 'status-rejected' };
  return { label: normalized || t`Recorded`, cls: 'status-pending' };
}

function resolveCanvasMeta(canvasId, reduxCanvases) {
  const cid = Number(canvasId) || 0;
  const catalog = reduxCanvases || (typeof window !== 'undefined' ? window.ssv?.canvases : null) || {};
  const info = catalog[cid] || catalog[String(cid)] || null;
  const size = Number(info?.size) || FALLBACK_CANVAS_SIZES[cid] || 65536;
  const title = info?.title || `${t`Canvas`} #${cid}`;
  return { canvasId: cid, size, title };
}

function loadTileImageOnce(url, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = setTimeout(() => {
      img.src = '';
      finish(null);
    }, timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => {
      img.src = '';
      finish(null);
    };
    img.src = url;
  });
}

function drawZoneOverlay(ctx, item, viewport, outW, outH) {
  const { zone } = item;
  const toScreen = (wx, wy) => [
    ((wx - viewport.viewMinX) / viewport.spanW) * outW,
    ((wy - viewport.viewMinY) / viewport.spanH) * outH,
  ];
  const color = item.color || '#2563eb';
  const fill = item.fill || 'rgba(37, 99, 235, 0.24)';

  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.25;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (item.dashed) {
    ctx.setLineDash([7, 4]);
  }

  let anchorX = 0;
  let anchorY = 0;
  if (Array.isArray(zone.polygon) && zone.polygon.length >= 3) {
    ctx.beginPath();
    zone.polygon.forEach((pt, idx) => {
      const [sx, sy] = toScreen(Number(pt[0]), Number(pt[1]));
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const [ax, ay] = toScreen(
      (Number(zone.x1) + Number(zone.x2)) / 2,
      Math.min(Number(zone.y1), Number(zone.y2)),
    );
    anchorX = ax;
    anchorY = ay;
  } else {
    const [sx1, sy1] = toScreen(
      Math.min(Number(zone.x1), Number(zone.x2)),
      Math.min(Number(zone.y1), Number(zone.y2)),
    );
    const [sx2, sy2] = toScreen(
      Math.max(Number(zone.x1), Number(zone.x2)),
      Math.max(Number(zone.y1), Number(zone.y2)),
    );
    const rw = Math.max(4, sx2 - sx1);
    const rh = Math.max(4, sy2 - sy1);
    ctx.fillRect(sx1, sy1, rw, rh);
    ctx.strokeRect(sx1, sy1, rw, rh);
    anchorX = sx1 + rw / 2;
    anchorY = sy1;
  }

  // Compact tag pill above the zone for quick orientation
  const shortLabel = (item.title || '').slice(0, 28);
  if (shortLabel) {
    ctx.setLineDash([]);
    ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(shortLabel).width;
    const padX = 6;
    const boxW = textW + padX * 2;
    const boxH = 18;
    const bx = Math.max(6, Math.min(outW - boxW - 6, anchorX - boxW / 2));
    const by = Math.max(6, Math.min(outH - boxH - 6, anchorY - boxH - 5));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, boxW, boxH);
    ctx.fillStyle = '#f8fafc';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortLabel, bx + padX, by + boxH / 2);
  }

  ctx.restore();
}

async function renderNapZonesToWebp(zones, canvasMeta) {
  if (typeof document === 'undefined' || !zones.length) return null;
  const viewport = computeNapMapViewport(zones, canvasMeta.size, PREVIEW_W, PREVIEW_H);
  if (!viewport) return null;

  const maxTiledZoom = Math.max(1, Math.round(Math.log2(Math.max(256, canvasMeta.size) / 256)));
  const tileRequests = [];
  if (viewport.tileZoom > 0) {
    tileRequests.push({
      isRoot: true,
      url: buildVersionedTileUrl(cdn`/tiles/${canvasMeta.canvasId}/0/0/0.webp`, 0, maxTiledZoom),
    });
  }
  viewport.tiles.forEach((tile) => {
    tileRequests.push({
      isRoot: false,
      tile,
      url: buildVersionedTileUrl(
        cdn`/tiles/${canvasMeta.canvasId}/${viewport.tileZoom}/${tile.tx}/${tile.ty}.webp`,
        viewport.tileZoom,
        maxTiledZoom,
      ),
    });
  });

  const loadedImages = await Promise.all(
    tileRequests.map(async (req) => ({ ...req, img: await loadTileImageOnce(req.url) })),
  );

  // Use a single temporary offscreen canvas, export compact WebP once, then release memory immediately.
  const offscreen = document.createElement('canvas');
  offscreen.width = PREVIEW_W;
  offscreen.height = PREVIEW_H;
  const ctx = offscreen.getContext('2d');
  let dataUrl = null;

  try {
    if (!ctx) return null;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
    ctx.imageSmoothingEnabled = false;

    const halfWorld = canvasMeta.size / 2;
    const rootEntry = loadedImages.find((entry) => entry.isRoot && entry.img);
    if (rootEntry) {
      const dx = ((-halfWorld - viewport.viewMinX) / viewport.spanW) * PREVIEW_W;
      const dy = ((-halfWorld - viewport.viewMinY) / viewport.spanH) * PREVIEW_H;
      const dw = (canvasMeta.size / viewport.spanW) * PREVIEW_W;
      const dh = (canvasMeta.size / viewport.spanH) * PREVIEW_H;
      ctx.drawImage(rootEntry.img, dx, dy, dw, dh);
    }

    let drewAnyTile = Boolean(rootEntry);
    loadedImages.forEach((entry) => {
      if (entry.isRoot || !entry.img) return;
      drewAnyTile = true;
      const dx = ((entry.tile.worldX - viewport.viewMinX) / viewport.spanW) * PREVIEW_W;
      const dy = ((entry.tile.worldY - viewport.viewMinY) / viewport.spanH) * PREVIEW_H;
      const dw = (entry.tile.tileWorldSize / viewport.spanW) * PREVIEW_W;
      const dh = (entry.tile.tileWorldSize / viewport.spanH) * PREVIEW_H;
      ctx.drawImage(entry.img, dx, dy, dw, dh);
    });

    if (!drewAnyTile) {
      // Subtle coordinate grid fallback if tiles are unavailable
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < PREVIEW_W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, PREVIEW_H);
        ctx.stroke();
      }
      for (let gy = 40; gy < PREVIEW_H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(PREVIEW_W, gy);
        ctx.stroke();
      }
    }

    // World boundary outline
    const bx1 = ((-halfWorld - viewport.viewMinX) / viewport.spanW) * PREVIEW_W;
    const by1 = ((-halfWorld - viewport.viewMinY) / viewport.spanH) * PREVIEW_H;
    const bx2 = ((halfWorld - viewport.viewMinX) / viewport.spanW) * PREVIEW_W;
    const by2 = ((halfWorld - viewport.viewMinY) / viewport.spanH) * PREVIEW_H;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx1, by1, bx2 - bx1, by2 - by1);

    // Draw every protected zone exactly as selected
    zones.forEach((item) => {
      drawZoneOverlay(ctx, item, viewport, PREVIEW_W, PREVIEW_H);
    });

    // Corner canvas badge
    const badge = `${canvasMeta.title} (${canvasMeta.size}×${canvasMeta.size})`;
    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    const bw = ctx.measureText(badge).width + 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(8, PREVIEW_H - 24, bw, 18);
    ctx.fillStyle = '#e2e8f0';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, 14, PREVIEW_H - 15);

    const webpUrl = offscreen.toDataURL('image/webp', 0.82);
    dataUrl = webpUrl && webpUrl.startsWith('data:image/webp')
      ? webpUrl
      : offscreen.toDataURL('image/png');
  } catch {
    dataUrl = null;
  } finally {
    // Release backing store and tile Image references immediately to keep RAM minimal
    offscreen.width = 0;
    offscreen.height = 0;
    loadedImages.forEach((entry) => {
      if (entry.img) {
        entry.img.src = '';
      }
    });
  }

  return dataUrl;
}

const NapTerritoryMapPreview = ({ zones }) => {
  const reduxCanvases = useSelector((state) => state.canvas?.canvases);
  const groupedCanvases = useMemo(() => {
    const groups = new Map();
    zones.forEach((item) => {
      const cid = Number(item.zone?.canvasId) || 0;
      if (!groups.has(cid)) {
        groups.set(cid, {
          meta: resolveCanvasMeta(cid, reduxCanvases),
          items: [],
        });
      }
      groups.get(cid).items.push(item);
    });
    return [...groups.values()];
  }, [zones, reduxCanvases]);

  const [snapshots, setSnapshots] = useState({});
  const [rendering, setRendering] = useState(false);

  const signature = useMemo(
    () => JSON.stringify(zones.map((z) => [z.key, z.title, z.zone])),
    [zones],
  );

  useEffect(() => {
    if (!groupedCanvases.length) {
      setSnapshots({});
      setRendering(false);
      return undefined;
    }
    let active = true;
    setRendering(true);
    Promise.all(
      groupedCanvases.map(async (group) => [
        group.meta.canvasId,
        await renderNapZonesToWebp(group.items, group.meta),
      ]),
    ).then((entries) => {
      if (!active) return;
      const next = {};
      entries.forEach(([cid, url]) => {
        if (url) next[cid] = url;
      });
      setSnapshots(next);
      setRendering(false);
    }).catch(() => {
      if (active) setRendering(false);
    });
    return () => {
      active = false;
    };
  }, [groupedCanvases, signature]);

  if (!groupedCanvases.length) return null;

  return (
    <div className="nap-map-preview-wrap">
      {groupedCanvases.map((group) => {
        const src = snapshots[group.meta.canvasId];
        return (
          <div key={`nap-map-${group.meta.canvasId}`} className="nap-map-preview-card">
            {src ? (
              <img
                src={src}
                alt={t`Protected territory map preview`}
                className="nap-map-preview-img"
                width={PREVIEW_W}
                height={PREVIEW_H}
                decoding="async"
              />
            ) : (
              <div className="nap-map-preview-loading" role="status">
                {rendering ? t`Rendering territory map preview...` : t`Map preview unavailable.`}
              </div>
            )}
            <div className="nap-map-preview-legend">
              {group.items.map((item) => (
                <span key={item.key} className="nap-map-legend-item">
                  <span
                    className={`nap-map-legend-swatch${item.dashed ? ' is-dashed' : ''}`}
                    style={{ borderColor: item.color, backgroundColor: item.fill }}
                    aria-hidden="true"
                  />
                  <span>{item.title}</span>
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

function buildSignatories(details) {
  if (!details) return [];
  if (details.factionAInfo || details.factionBInfo) {
    return [details.factionAInfo, details.factionBInfo].filter(Boolean);
  }
  if (Array.isArray(details.factions) && details.factions.length > 0) {
    return details.factions;
  }
  const list = [];
  if (details.factionA || details.tagA || details.nameA) {
    list.push({
      id: details.factionA || null,
      tag: details.tagA || '',
      name: details.nameA || details.tagA || (details.factionA ? `Faction #${details.factionA}` : ''),
    });
  }
  if (details.factionB || details.tagB || details.nameB) {
    list.push({
      id: details.factionB || null,
      tag: details.tagB || '',
      name: details.nameB || details.tagB || (details.factionB ? `Faction #${details.factionB}` : ''),
    });
  }
  if (!list.length && details.otherFaction) {
    list.push(details.otherFaction);
  }
  return list;
}

function normalizeDisplayTerms(details) {
  if (!details) return [];
  const raw = Array.isArray(details.rawTerms) && details.rawTerms.length > 0
    ? details.rawTerms
    : details.terms;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (item && typeof item === 'object' && item.label && item.summary !== undefined) {
        return item;
      }
      return summarizeTreatyTerm(item);
    })
    .filter(Boolean);
}

const NapDetailsModal = ({
  nap = null,
  napId = null,
  onClose,
  onOpenFaction = null,
}) => {
  const resolvedNapId = Number(napId || nap?.napId || nap?.id || 0);
  const [details, setDetails] = useState(nap || null);
  const [loading, setLoading] = useState(resolvedNapId > 0);
  const [error, setError] = useState('');

  useEffect(() => {
    setDetails(nap || null);
    setError('');
    if (!resolvedNapId) {
      setLoading(false);
      return undefined;
    }
    let mounted = true;
    setLoading(true);
    fetch(api`/api/factions/naps/${resolvedNapId}`, { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t`Failed to load NAP content.`);
        return data;
      })
      .then((data) => {
        if (mounted && data?.nap) {
          setDetails((prev) => ({ ...(prev || {}), ...data.nap }));
        }
      })
      .catch((err) => {
        if (mounted) setError(err.message || t`Failed to load NAP content.`);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [nap, resolvedNapId]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const signatories = buildSignatories(details);
  const labelA = signatories[0]
    ? `${signatories[0].tag ? `[${signatories[0].tag}] ` : ''}${signatories[0].name || signatories[0].title || ''}`.trim()
    : '';
  const labelB = signatories[1]
    ? `${signatories[1].tag ? `[${signatories[1].tag}] ` : ''}${signatories[1].name || signatories[1].title || ''}`.trim()
    : '';
  const statusMeta = getStatusMeta(details?.status || details?.napStatus);
  const termsList = normalizeDisplayTerms(details);
  const territoryZones = useMemo(() => {
    const rawZones = extractNapTerritoryZones(details?.territory, labelA, labelB);
    return rawZones.map((item) => {
      if (item.key === 'proposer') {
        return {
          ...item,
          title: labelA ? `${labelA} — ${t`Protected Territory`}` : t`Proposer Protected Territory`,
        };
      }
      if (item.key === 'target') {
        return {
          ...item,
          title: labelB ? `${labelB} — ${t`Protected Territory`}` : t`Counterparty Protected Territory`,
        };
      }
      if (item.key === 'cease') {
        const party = details?.territory?.ceaseActivityParty || item.zone?.party || 'both';
        const partyLabel = party === 'proposer'
          ? (labelA || t`Proposer`)
          : party === 'target'
            ? (labelB || t`Counterparty`)
            : t`Both Factions`;
        return {
          ...item,
          title: `${t`Cease-Activity Zone`} (${partyLabel})`,
        };
      }
      return {
        ...item,
        title: t`Protected Territory`,
      };
    });
  }, [details?.territory, labelA, labelB]);

  const handleOpenFaction = (fac) => {
    if (!onOpenFaction || !fac) return;
    onClose?.();
    onOpenFaction(fac);
  };

  const modalContent = (
    <div
      className="nap-details-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="nap-details-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nap-details-modal-title"
      >
        <div className="nap-details-header">
          <div className="nap-details-title-wrap">
            <h3 id="nap-details-modal-title">
              {t`Non-Aggression Pact`}
              {resolvedNapId > 0 ? ` #${resolvedNapId}` : ''}
            </h3>
            <span className={`faction-nap-status ${statusMeta.cls}`}>
              {statusMeta.label}
            </span>
          </div>
          <button
            type="button"
            className="nap-details-close"
            aria-label={t`Close`}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="nap-details-body">
          {loading && !details && (
            <p className="faction-empty" role="status">{t`Loading NAP details...`}</p>
          )}

          {error && (
            <p className="errormessage" role="alert">{error}</p>
          )}

          {signatories.length > 0 && (
            <div className="nap-details-section">
              <h4>{t`Signatory Factions`}</h4>
              <div className="nap-details-signatories">
                {signatories.map((fac, idx) => {
                  const text = `${fac.tag ? `[${fac.tag}] ` : ''}${fac.title || fac.name || t`Faction`}`;
                  return (
                    <span key={fac.id || `${fac.tag}-${idx}`} className="nap-details-signatory-item">
                      {idx > 0 && <span className="nap-details-vs" aria-hidden="true">↔</span>}
                      {onOpenFaction && fac.id ? (
                        <button
                          type="button"
                          className="modallink diplomatic-news-faction-link"
                          onClick={() => handleOpenFaction(fac)}
                        >
                          {text}
                        </button>
                      ) : (
                        <strong>{text}</strong>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="nap-details-section">
            <h4>{t`Duration & Timeline`}</h4>
            <div className="nap-details-meta-grid">
              <div className="nap-details-meta-cell">
                <span className="stattext">{t`Start Date`}</span>
                <strong>{formatDateValue(details?.startDate) || t`Immediate`}</strong>
              </div>
              <div className="nap-details-meta-cell">
                <span className="stattext">{t`End Date`}</span>
                <strong>{formatDateValue(details?.endDate) || t`Indefinite`}</strong>
              </div>
              {details?.createdAt && (
                <div className="nap-details-meta-cell">
                  <span className="stattext">{t`Proposed`}</span>
                  <strong>{formatDateTimeValue(details.createdAt)}</strong>
                </div>
              )}
              {details?.decidedAt && (
                <div className="nap-details-meta-cell">
                  <span className="stattext">{t`Ratified / Decided`}</span>
                  <strong>{formatDateTimeValue(details.decidedAt)}</strong>
                </div>
              )}
            </div>
          </div>

          <div className="nap-details-section">
            <h4>{t`Treaty Clauses & Terms`}</h4>
            {termsList.length > 0 ? (
              <ul className="diplomatic-news-terms nap-details-terms-list">
                {termsList.map((term, idx) => (
                  <li key={`nap-term-${idx}`}>
                    <strong>{term.label || term.type || t`Clause`}</strong>
                    {term.summary ? `: ${term.summary}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="faction-empty">
                {details?.summary || t`Standard mutual non-aggression terms with no extra written clauses.`}
              </p>
            )}
          </div>

          <div className="nap-details-section">
            <h4>{t`Protected Territory Zones`}</h4>
            {territoryZones.length > 0 ? (
              <>
                <NapTerritoryMapPreview zones={territoryZones} />
                <div className="nap-details-zones">
                  {territoryZones.map(({ key, title, zone }) => {
                    const width = Math.abs(Number(zone.x2) - Number(zone.x1)) + 1;
                    const height = Math.abs(Number(zone.y2) - Number(zone.y1)) + 1;
                    const modeLabel = zone.mode === 'polygon'
                      ? t`Polygon`
                      : zone.mode === 'freehand'
                        ? t`Freehand`
                        : zone.mode === 'template_mask'
                          ? t`Template Mask`
                          : t`Rectangle`;
                    return (
                      <div key={key} className="nap-details-zone-card">
                        <div className="nap-details-zone-title">{title}</div>
                        <div className="nap-details-zone-coords">
                          <span>{t`Canvas`} #{zone.canvasId ?? 0}</span>
                          <span aria-hidden="true">·</span>
                          <span>({zone.x1}, {zone.y1}) → ({zone.x2}, {zone.y2})</span>
                          <span aria-hidden="true">·</span>
                          <span>{width.toLocaleString()} × {height.toLocaleString()} {t`px`}</span>
                        </div>
                        <div className="nap-details-zone-sub">
                          <span>{t`Shape`}: {modeLabel}</span>
                          {Array.isArray(zone.polygon) && zone.polygon.length >= 3 && (
                            <span> · {zone.polygon.length} {t`vertices`}</span>
                          )}
                          {Number(zone.pixelCount) > 0 && (
                            <span> · {Number(zone.pixelCount).toLocaleString()} {t`masked px`}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="faction-empty">{t`No specific canvas territory coordinates attached.`}</p>
            )}
          </div>
        </div>

        <div className="nap-details-footer">
          <button type="button" onClick={onClose}>
            {t`Close`}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};

export default NapDetailsModal;

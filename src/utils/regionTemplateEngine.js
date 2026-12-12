/*
 * Pure geographic projection, GeoJSON/Overpass boundary assembly,
 * 5x7 pixel text normalization, and 30-color Floyd-Steinberg quantization
 * engine for the Region Template Generator.
 */

export const REGION_MAP_SIZE = 65536;

export const SUPPORTED_MAP_SIZES = Object.freeze([
  { size: 65536, label: '65536×65536', canvasHint: 'Earth (Canvas #0)' },
  { size: 16384, label: '16384×16384', canvasHint: 'Medium Earth (Canvas #12)' },
  { size: 8192, label: '8192×8192', canvasHint: 'Mini Earth (Canvas #11)' },
]);

export function normalizeMapSize(size) {
  const num = Number(size);
  if (num === 8192 || num === 16384 || num === 65536) {
    return num;
  }
  return REGION_MAP_SIZE;
}

export const GAME_SEA_COLOR_HEX = '#cae3ff';
export const GAME_SEA_COLOR_RGB = [202, 227, 255];

export const MARITIME_MODES = {
  SEA_COLOR: 'sea_color',
  CLIP: 'clip',
  RAW: 'raw',
};

export const BORDER_STYLES = {
  SOLID: 'solid',
  DASHED: 'dashed',
  DOTTED: 'dotted',
  CHECKER: 'checker',
};

export const MAX_BORDER_BANDS = 8;

export const FILL_MODES = {
  SOLID: 'solid',
  PATTERN: 'pattern',
  FLAG_IMAGE: 'flag_image',
  FLAG_STRIPES: 'flag_stripes',
};

export const FLAG_FIT_MODES = {
  COVER: 'cover',
  STRETCH: 'stretch',
  CONTAIN: 'contain',
};

export const FLAG_ORIENTATIONS = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
  DIAGONAL_DOWN: 'diagonal_down',
  DIAGONAL_UP: 'diagonal_up',
};

export const MAX_FLAG_STRIPES = 10;

export const FONT_PRESETS = [
  { id: 'pixel5x7', label: '5×7 Piksel (Klasik)', cssFamily: 'monospace' },
  { id: 'sans-bold', label: 'Sans Bold (Modern)', cssFamily: 'Arial, Helvetica, sans-serif' },
  { id: 'serif-classic', label: 'Serif (Klasik Harita)', cssFamily: 'Georgia, "Times New Roman", serif' },
  { id: 'mono-tech', label: 'Monospace (Teknik)', cssFamily: '"Courier New", Consolas, monospace' },
  { id: 'impact-display', label: 'Display (Kalın Başlık)', cssFamily: 'Impact, "Arial Black", sans-serif' },
  { id: 'condensed', label: 'Trebuchet / Dar', cssFamily: '"Trebuchet MS", Verdana, sans-serif' },
];

export const OVERPASS_ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

export const GEOBOUNDARIES_API_BASE = 'https://www.geoboundaries.org/api/current/gbOpen';

export const ISO2_TO_ISO3 = {
  af: 'AFG', al: 'ALB', dz: 'DZA', ad: 'AND', ao: 'AGO', ag: 'ATG', ar: 'ARG', am: 'ARM',
  au: 'AUS', at: 'AUT', az: 'AZE', bs: 'BHS', bh: 'BHR', bd: 'BGD', bb: 'BRB', by: 'BLR',
  be: 'BEL', bz: 'BLZ', bj: 'BEN', bt: 'BTN', bo: 'BOL', ba: 'BIH', bw: 'BWA', br: 'BRA',
  bn: 'BRN', bg: 'BGR', bf: 'BFA', bi: 'BDI', cv: 'CPV', kh: 'KHM', cm: 'CMR', ca: 'CAN',
  cf: 'CAF', td: 'TCD', cl: 'CHL', cn: 'CHN', co: 'COL', km: 'COM', cg: 'COG', cd: 'COD',
  cr: 'CRI', ci: 'CIV', hr: 'HRV', cu: 'CUB', cy: 'CYP', cz: 'CZE', dk: 'DNK', dj: 'DJI',
  dm: 'DMA', do: 'DOM', ec: 'ECU', eg: 'EGY', sv: 'SLV', gq: 'GNQ', er: 'ERI', ee: 'EST',
  sz: 'SWZ', et: 'ETH', fj: 'FJI', fi: 'FIN', fr: 'FRA', ga: 'GAB', gm: 'GMB', ge: 'GEO',
  de: 'DEU', gh: 'GHA', gr: 'GRC', gd: 'GRD', gt: 'GTM', gn: 'GIN', gw: 'GNB', gy: 'GUY',
  ht: 'HTI', hn: 'HND', hu: 'HUN', is: 'ISL', in: 'IND', id: 'IDN', ir: 'IRN', iq: 'IRQ',
  ie: 'IRL', il: 'ISR', it: 'ITA', jm: 'JAM', jp: 'JPN', jo: 'JOR', kz: 'KAZ', ke: 'KEN',
  ki: 'KIR', kp: 'PRK', kr: 'KOR', kw: 'KWT', kg: 'KGZ', la: 'LAO', lv: 'LVA', lb: 'LBN',
  ls: 'LSO', lr: 'LBR', ly: 'LBY', li: 'LIE', lt: 'LTU', lu: 'LUX', mg: 'MDG', mw: 'MWI',
  my: 'MYS', mv: 'MDV', ml: 'MLI', mt: 'MLT', mh: 'MHL', mr: 'MRT', mu: 'MUS', mx: 'MEX',
  fm: 'FSM', md: 'MDA', mc: 'MCO', mn: 'MNG', me: 'MNE', ma: 'MAR', mz: 'MOZ', mm: 'MMR',
  na: 'NAM', nr: 'NRU', np: 'NPL', nl: 'NLD', nz: 'NZL', ni: 'NIC', ne: 'NER', ng: 'NGA',
  mk: 'MKD', no: 'NOR', om: 'OMN', pk: 'PAK', pw: 'PLW', ps: 'PSE', pa: 'PAN', pg: 'PNG',
  py: 'PRY', pe: 'PER', ph: 'PHL', pl: 'POL', pt: 'PRT', qa: 'QAT', ro: 'ROU', ru: 'RUS',
  rw: 'RWA', kn: 'KNA', lc: 'LCA', vc: 'VCT', ws: 'WSM', sm: 'SMR', st: 'STP', sa: 'SAU',
  sn: 'SEN', rs: 'SRB', sc: 'SYC', sl: 'SLE', sg: 'SGP', sk: 'SVK', si: 'SVN', sb: 'SLB',
  so: 'SOM', za: 'ZAF', ss: 'SSD', es: 'ESP', lk: 'LKA', sd: 'SDN', sr: 'SUR', se: 'SWE',
  ch: 'CHE', sy: 'SYR', tw: 'TWN', tj: 'TJK', tz: 'TZA', th: 'THA', tl: 'TLS', tg: 'TGO',
  to: 'TON', tt: 'TTO', tn: 'TUN', tr: 'TUR', tm: 'TKM', tv: 'TUV', ug: 'UGA', ua: 'UKR',
  ae: 'ARE', gb: 'GBR', us: 'USA', uy: 'URY', uz: 'UZB', vu: 'VUT', va: 'VAT', ve: 'VEN',
  vn: 'VNM', ye: 'YEM', zm: 'ZMB', zw: 'ZWE', xk: 'XKX', gl: 'GRL', pr: 'PRI', hk: 'HKG',
};

export const ESRI_LIGHT_GRAY_TILE_URL = (
  'https://server.arcgisonline.com/ArcGIS/rest/services/'
  + 'Canvas/World_Light_Gray_Base/MapServer/tile'
);

export const REGION_GAME_PALETTE_HEX = [
  '#cae3ff', '#ffffff', '#e4e4e4', '#c4c4c4', '#888888',
  '#4e4e4e', '#000000', '#f4b3ae', '#ffa7d1', '#ff54b2',
  '#ff6565', '#e50000', '#9a0000', '#fea460', '#e59500',
  '#a06a42', '#604028', '#f5dfb0', '#fff889', '#e5d900',
  '#94e044', '#02be01', '#688338', '#006513', '#00d3dd',
  '#0083c7', '#0000ea', '#191973', '#cf6ee4', '#820080',
];

export function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace(/^#/, '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b];
}

export const REGION_GAME_PALETTE_RGB = REGION_GAME_PALETTE_HEX.map(hexToRgb);

export const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

export function normalizePixelText(str) {
  return String(str || '')
    .replace(/ğ/g, 'g').replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u').replace(/Ü/g, 'U')
    .replace(/ş/g, 's').replace(/Ş/g, 'S')
    .replace(/ı/g, 'i').replace(/İ/g, 'I')
    .replace(/ö/g, 'o').replace(/Ö/g, 'O')
    .replace(/ç/g, 'c').replace(/Ç/g, 'C')
    .toUpperCase();
}

export function latLonToXY(lat, lon, mapSize = REGION_MAP_SIZE) {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, Number(lat)));
  const x = ((Number(lon) + 180) / 360) * mapSize;
  const latRad = (clampedLat * Math.PI) / 180;
  const y = (
    (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2
  ) * mapSize;
  return [Math.round(x) + 0, Math.round(y) + 0];
}

export function computePolygonBounds(polygons) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let totalPoints = 0;

  for (const poly of polygons || []) {
    for (const [x, y] of poly.outer || []) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      totalPoints += 1;
    }
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Number.isFinite(minX) ? maxX - minX + 1 : 0,
    height: Number.isFinite(minY) ? maxY - minY + 1 : 0,
    totalPoints,
  };
}

export function extractPolygonsFromGeometry(geom, mapSize = REGION_MAP_SIZE) {
  if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) {
    throw new Error('No valid Polygon / MultiPolygon boundary was found.');
  }
  const rawPolys = geom.type === 'Polygon'
    ? [geom.coordinates]
    : geom.coordinates;
  const projectedPolys = [];

  for (const poly of rawPolys) {
    if (Array.isArray(poly) && poly.length > 0 && Array.isArray(poly[0])) {
      const outer = poly[0].map(([lon, lat]) => latLonToXY(lat, lon, mapSize));
      const holes = [];
      for (let i = 1; i < poly.length; i += 1) {
        if (Array.isArray(poly[i])) {
          holes.push(poly[i].map(([lon, lat]) => latLonToXY(lat, lon, mapSize)));
        }
      }
      projectedPolys.push({ outer, holes });
    }
  }
  return projectedPolys;
}

export function extractGeoJsonFeature(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('No valid GeoJSON polygon was found.');
  }
  if (data.type === 'FeatureCollection' && Array.isArray(data.features)) {
    const valid = data.features.find(
      (f) => f && f.geometry
        && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'),
    );
    if (valid) return valid;
  }
  if (data.type === 'Feature' && data.geometry) {
    return data;
  }
  if (data.type === 'Polygon' || data.type === 'MultiPolygon') {
    return { type: 'Feature', properties: {}, geometry: data };
  }
  throw new Error('No valid GeoJSON polygon was found.');
}

export function getFeatureDisplayName(feature, fallbackName = 'region') {
  const props = (feature && feature.properties) || {};
  const fromDisplay = typeof props.display_name === 'string'
    ? props.display_name.split(',')[0].trim()
    : '';
  return (
    fromDisplay
    || props['name:tr']
    || props.shapeName
    || props.name
    || props.NAME_3
    || props.NAME_2
    || props.NAME_1
    || props.ADMIN
    || props.NAME
    || fallbackName
  );
}

export function iso2ToIso3(code) {
  const clean = String(code || '').trim().toLowerCase();
  if (!clean) return null;
  if (clean.length === 3 && /^[a-z]{3}$/.test(clean)) {
    return clean.toUpperCase();
  }
  return ISO2_TO_ISO3[clean] || null;
}

export function extractOsmMetadataFromFeature(feature) {
  const props = (feature && feature.properties) || {};
  const extratags = (props.extratags && typeof props.extratags === 'object')
    ? props.extratags
    : {};
  const address = (props.address && typeof props.address === 'object')
    ? props.address
    : {};

  const rawIso3 = extratags['ISO3166-1:alpha3'] || props.shapeGroup || null;
  const countryIso3 = (
    (rawIso3 && /^[A-Za-z]{3}$/.test(String(rawIso3).trim())
      ? String(rawIso3).trim().toUpperCase()
      : null)
    || iso2ToIso3(address.country_code || props.country_code)
  );

  const parsedAdminLevel = extratags.admin_level
    ? Number(String(extratags.admin_level).replace(/[^0-9]/g, ''))
    : null;
  const placeRank = Number.isFinite(Number(props.place_rank))
    ? Number(props.place_rank)
    : null;

  const isCountry = (
    props.addresstype === 'country'
    || parsedAdminLevel === 2
    || (placeRank !== null && placeRank <= 4)
  );

  return {
    type: props.osm_type || null,
    id: props.osm_id ? Number(props.osm_id) : null,
    countryIso3,
    isCountry,
    adminLevel: Number.isFinite(parsedAdminLevel) ? parsedAdminLevel : null,
  };
}

export function resolveGeoBoundariesAdmLevel(requestedAdminLevel, parentMeta = {}) {
  const req = Number(String(requestedAdminLevel || '').replace(/[^0-9]/g, ''));
  const parentLevel = Number.isFinite(Number(parentMeta.adminLevel))
    ? Number(parentMeta.adminLevel)
    : (parentMeta.isCountry ? 2 : null);

  if (parentLevel !== null && req <= parentLevel) {
    return null;
  }

  if (req === 4) {
    return parentMeta.isCountry || parentLevel === null || parentLevel < 4
      ? 'ADM1'
      : null;
  }
  if (req === 6) {
    return 'ADM2';
  }
  if (req === 8) {
    return 'ADM3';
  }
  return null;
}

export function isRetryableOverpassStatus(status) {
  const code = Number(status);
  if (!Number.isFinite(code)) return true;
  return code < 200 || code >= 300;
}

export function computeRingCentroid(ring) {
  if (!Array.isArray(ring) || ring.length === 0) {
    return null;
  }
  let doubleArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const x0 = ring[j][0];
    const y0 = ring[j][1];
    const x1 = ring[i][0];
    const y1 = ring[i][1];
    const cross = (x0 * y1) - (x1 * y0);
    doubleArea += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(doubleArea) > 1e-6) {
    return [cx / (3 * doubleArea), cy / (3 * doubleArea)];
  }
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    sx += ring[i][0];
    sy += ring[i][1];
  }
  return [sx / ring.length, sy / ring.length];
}

export function isPointInRing(point, ring) {
  if (!point || !Array.isArray(ring) || ring.length < 3) return false;
  const px = point[0];
  const py = point[1];
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = ((yi > py) !== (yj > py))
      && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

export function isPointInPolygons(point, polygons) {
  if (!point || !Array.isArray(polygons) || polygons.length === 0) return false;
  for (const poly of polygons) {
    if (poly && Array.isArray(poly.outer) && isPointInRing(point, poly.outer)) {
      let inHole = false;
      for (const hole of poly.holes || []) {
        if (isPointInRing(point, hole)) {
          inHole = true;
          break;
        }
      }
      if (!inHole) return true;
    }
  }
  return false;
}

export function filterSubRegionsInsideBoundary(subRegions, parentPolygons, parentBounds = null) {
  if (!Array.isArray(subRegions) || !subRegions.length) return [];
  if (!Array.isArray(parentPolygons) || !parentPolygons.length) return subRegions;

  const bounds = parentBounds || computePolygonBounds(parentPolygons);
  const pad = 4;
  const matched = [];

  for (const region of subRegions) {
    const rings = region.rings || region.ways || [];
    let largestRing = null;
    for (const r of rings) {
      if (!largestRing || r.length > largestRing.length) {
        largestRing = r;
      }
    }
    const probe = computeRingCentroid(largestRing) || region.center;
    if (!probe) continue;

    if (
      probe[0] < bounds.minX - pad
      || probe[0] > bounds.maxX + pad
      || probe[1] < bounds.minY - pad
      || probe[1] > bounds.maxY + pad
    ) {
      continue;
    }

    if (
      isPointInPolygons(probe, parentPolygons)
      || (region.center && isPointInPolygons(region.center, parentPolygons))
    ) {
      matched.push(region);
    }
  }

  return matched;
}

export function assembleOuterRings(ways, eps = 2) {
  const remaining = (ways || []).map((w) => w.slice());
  const rings = [];

  const ptsClose = (a, b) => (
    Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps
  );

  while (remaining.length > 0) {
    let current = remaining.shift();
    let merged = true;

    while (merged && remaining.length > 0) {
      merged = false;
      const start = current[0];
      const end = current[current.length - 1];
      if (current.length > 3 && ptsClose(start, end)) {
        break;
      }

      for (let i = 0; i < remaining.length; i += 1) {
        const seg = remaining[i];
        const sStart = seg[0];
        const sEnd = seg[seg.length - 1];

        if (ptsClose(end, sStart)) {
          current = current.concat(seg.slice(1));
          remaining.splice(i, 1);
          merged = true;
          break;
        }
        if (ptsClose(end, sEnd)) {
          current = current.concat(seg.slice(0, -1).reverse());
          remaining.splice(i, 1);
          merged = true;
          break;
        }
        if (ptsClose(start, sEnd)) {
          current = seg.slice(0, -1).concat(current);
          remaining.splice(i, 1);
          merged = true;
          break;
        }
        if (ptsClose(start, sStart)) {
          current = seg.slice(1).reverse().concat(current);
          remaining.splice(i, 1);
          merged = true;
          break;
        }
      }
    }

    if (current.length >= 3) {
      rings.push(current);
    }
  }
  return rings;
}

export function buildOverpassSubRegionQuery(osmId, adminLevel) {
  const numericId = Number(osmId);
  const safeLevel = String(adminLevel || '4').replace(/[^0-9]/g, '') || '4';
  const areaId = 3600000000 + numericId;
  return (
    `[out:json][timeout:45];area(${areaId})->.a;`
    + `(relation["boundary"="administrative"]["admin_level"="${safeLevel}"](area.a););`
    + 'out geom qt;'
  );
}

export function parseOverpassResponseText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    const err = new Error('Empty response from Overpass mirror.');
    err.isRetryable = true;
    throw err;
  }

  if (!trimmed.startsWith('{')) {
    const err = new Error('Overpass mirror returned a non-JSON error page.');
    err.isRetryable = true;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const err = new Error('Invalid JSON received from Overpass mirror.');
    err.isRetryable = true;
    throw err;
  }

  if (!parsed || !Array.isArray(parsed.elements)) {
    const err = new Error('Unexpected Overpass payload format.');
    err.isRetryable = true;
    throw err;
  }

  if (
    parsed.elements.length === 0
    && typeof parsed.remark === 'string'
    && /timeout|too busy|runtime error|rate_limited/i.test(parsed.remark)
  ) {
    const err = new Error(parsed.remark);
    err.isRetryable = true;
    throw err;
  }

  return parsed;
}

export function parseOverpassSubRegions(elements, mapSize = REGION_MAP_SIZE) {
  const safeMapSize = normalizeMapSize(mapSize);
  const relations = (elements || []).filter((el) => el && el.type === 'relation');
  const parsedRegions = [];

  for (const rel of relations) {
    const tags = rel.tags || {};
    const name = tags['name:tr'] || tags.name || tags['name:en'] || `#${rel.id}`;
    const outerWays = [];

    for (const member of rel.members || []) {
      if (
        member.type === 'way'
        && (member.role === 'outer' || member.role === '')
        && Array.isArray(member.geometry)
      ) {
        const pts = member.geometry.map(
          (g) => latLonToXY(g.lat, g.lon, safeMapSize),
        );
        if (pts.length >= 2) outerWays.push(pts);
      }
    }

    if (outerWays.length > 0) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const way of outerWays) {
        for (const [x, y] of way) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }

      parsedRegions.push({
        id: rel.id,
        name,
        ways: outerWays,
        rings: assembleOuterRings(outerWays),
        mapSize: safeMapSize,
        center: [
          Math.round((minX + maxX) / 2),
          Math.round((minY + maxY) / 2),
        ],
      });
    }
  }

  parsedRegions.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return parsedRegions;
}

export function extractGeoJsonSubRegions(data, mapSize = REGION_MAP_SIZE) {
  if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    throw new Error('Expected a GeoJSON FeatureCollection with polygon sub-regions.');
  }

  const safeMapSize = normalizeMapSize(mapSize);
  const parsedRegions = [];
  let autoId = 1;

  for (const feat of data.features) {
    if (
      feat
      && feat.geometry
      && (feat.geometry.type === 'Polygon' || feat.geometry.type === 'MultiPolygon')
    ) {
      const polys = extractPolygonsFromGeometry(feat.geometry, safeMapSize);
      const rings = polys.map((p) => p.outer).filter((r) => r.length >= 3);
      if (rings.length > 0) {
        const bounds = computePolygonBounds(polys);
        const name = getFeatureDisplayName(feat, `Region #${autoId}`);
        parsedRegions.push({
          id: `geojson-${autoId}`,
          name,
          polygons: polys,
          ways: rings,
          rings,
          rawGeometry: feat.geometry,
          mapSize: safeMapSize,
          bounds,
          center: [
            Math.round((bounds.minX + bounds.maxX) / 2),
            Math.round((bounds.minY + bounds.maxY) / 2),
          ],
        });
        autoId += 1;
      }
    }
  }

  parsedRegions.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return parsedRegions;
}

export function computeLandmaskTilePlan(
  bounds,
  maxTiles = 160,
  mapSize = REGION_MAP_SIZE,
) {
  const {
    minX,
    minY,
    maxX,
    maxY,
  } = bounds;

  const safeMapSize = normalizeMapSize(mapSize);
  const nativeZoom = Math.max(
    2,
    Math.min(8, Math.round(Math.log2(Math.max(256, safeMapSize) / 256))),
  );

  let zoom = nativeZoom;
  let scale = safeMapSize / (256 * (2 ** zoom));
  let txMin = 0;
  let txMax = 0;
  let tyMin = 0;
  let tyMax = 0;

  for (let z = nativeZoom; z >= 2; z -= 1) {
    const candidateScale = safeMapSize / (256 * (2 ** z));
    const maxIdx = (2 ** z) - 1;
    const cTxMin = Math.max(0, Math.min(maxIdx, Math.floor(minX / (256 * candidateScale))));
    const cTxMax = Math.max(0, Math.min(maxIdx, Math.floor(maxX / (256 * candidateScale))));
    const cTyMin = Math.max(0, Math.min(maxIdx, Math.floor(minY / (256 * candidateScale))));
    const cTyMax = Math.max(0, Math.min(maxIdx, Math.floor(maxY / (256 * candidateScale))));
    const count = (cTxMax - cTxMin + 1) * (cTyMax - cTyMin + 1);

    zoom = z;
    scale = candidateScale;
    txMin = cTxMin;
    txMax = cTxMax;
    tyMin = cTyMin;
    tyMax = cTyMax;

    if (count <= maxTiles) {
      break;
    }
  }

  const destSize = Math.round(256 * scale);
  const tiles = [];
  for (let ty = tyMin; ty <= tyMax; ty += 1) {
    for (let tx = txMin; tx <= txMax; tx += 1) {
      tiles.push({
        z: zoom,
        tx,
        ty,
        destX: Math.round(tx * 256 * scale - minX),
        destY: Math.round(ty * 256 * scale - minY),
        destSize,
        url: `${ESRI_LIGHT_GRAY_TILE_URL}/${zoom}/${ty}/${tx}`,
      });
    }
  }

  return {
    zoom,
    scale,
    txMin,
    txMax,
    tyMin,
    tyMax,
    tiles,
  };
}

export function isEsriLightGrayWaterPixel(r, g, b) {
  const lum = (r + g + b) / 3;
  if (lum > 224 || lum < 175) return false;
  const dist = Math.abs(r - 208) + Math.abs(g - 207) + Math.abs(b - 212);
  return dist <= 28 && (b - g) >= 2 && (b - r) >= 1;
}

export function classifyMaritimeMask({
  maskData,
  waterData,
  width,
  height,
  includeInlandLakes = false,
}) {
  const total = width * height;
  const classes = new Uint8Array(total);
  const isWater = new Uint8Array(total);

  for (let i = 0; i < total; i += 1) {
    const idx = i * 4;
    if (maskData[idx + 3] >= 128) {
      classes[i] = 1;
      if (
        waterData
        && waterData[idx + 3] >= 128
        && isEsriLightGrayWaterPixel(
          waterData[idx],
          waterData[idx + 1],
          waterData[idx + 2],
        )
      ) {
        isWater[i] = 1;
      }
    }
  }

  if (includeInlandLakes) {
    for (let i = 0; i < total; i += 1) {
      if (classes[i] === 1 && isWater[i] === 1) {
        classes[i] = 2;
      }
    }
  } else {
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    for (let y = 0; y < height; y += 1) {
      const rowOff = y * width;
      const isEdgeY = y === 0 || y === height - 1;
      for (let x = 0; x < width; x += 1) {
        const i = rowOff + x;
        if (classes[i] === 1 && isWater[i] === 1) {
          const touchesExterior = isEdgeY
            || x === 0
            || x === width - 1
            || classes[i - 1] === 0
            || classes[i + 1] === 0
            || classes[i - width] === 0
            || classes[i + width] === 0;
          if (touchesExterior) {
            classes[i] = 2;
            queue[tail] = i;
            tail += 1;
          }
        }
      }
    }

    while (head < tail) {
      const curr = queue[head];
      head += 1;
      const cx = curr % width;
      const cy = (curr - cx) / width;

      if (cx > 0) {
        const left = curr - 1;
        if (classes[left] === 1 && isWater[left] === 1) {
          classes[left] = 2;
          queue[tail] = left;
          tail += 1;
        }
      }
      if (cx + 1 < width) {
        const right = curr + 1;
        if (classes[right] === 1 && isWater[right] === 1) {
          classes[right] = 2;
          queue[tail] = right;
          tail += 1;
        }
      }
      if (cy > 0) {
        const up = curr - width;
        if (classes[up] === 1 && isWater[up] === 1) {
          classes[up] = 2;
          queue[tail] = up;
          tail += 1;
        }
      }
      if (cy + 1 < height) {
        const down = curr + width;
        if (classes[down] === 1 && isWater[down] === 1) {
          classes[down] = 2;
          queue[tail] = down;
          tail += 1;
        }
      }
    }
  }

  let landCount = 0;
  let seaCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (classes[i] === 1) landCount += 1;
    else if (classes[i] === 2) seaCount += 1;
  }

  return {
    classes,
    landCount,
    seaCount,
  };
}

export function computeTightMaskCrop(classes, width, height, targetClass = 1) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      if (classes[rowOff + x] === targetClass) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      x: 0,
      y: 0,
      width,
      height,
      isEmpty: true,
    };
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    isEmpty: false,
  };
}

export function applyCoastlineOutline({
  data,
  classes,
  width,
  height,
  borderWidth,
  borderRgb,
}) {
  const radius = Math.max(0, Math.round(Number(borderWidth) || 0));
  if (radius <= 0 || !classes || !borderRgb) return;

  const out = data;
  const total = width * height;
  const dist = new Int16Array(total);
  dist.fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    const isEdgeY = y === 0 || y === height - 1;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x;
      if (classes[i] === 1) {
        const isBoundary = isEdgeY
          || x === 0
          || x === width - 1
          || classes[i - 1] !== 1
          || classes[i + 1] !== 1
          || classes[i - width] !== 1
          || classes[i + width] !== 1;
        if (isBoundary) {
          dist[i] = 1;
          queue[tail] = i;
          tail += 1;
        }
      }
    }
  }

  const [br, bg, bb] = borderRgb;

  while (head < tail) {
    const curr = queue[head];
    head += 1;
    const d = dist[curr];
    const idx = curr * 4;
    out[idx] = br;
    out[idx + 1] = bg;
    out[idx + 2] = bb;
    out[idx + 3] = 255;

    if (d < radius) {
      const cx = curr % width;
      const cy = (curr - cx) / width;

      if (cx > 0) {
        const left = curr - 1;
        if (classes[left] === 1 && dist[left] === -1) {
          dist[left] = d + 1;
          queue[tail] = left;
          tail += 1;
        }
      }
      if (cx + 1 < width) {
        const right = curr + 1;
        if (classes[right] === 1 && dist[right] === -1) {
          dist[right] = d + 1;
          queue[tail] = right;
          tail += 1;
        }
      }
      if (cy > 0) {
        const up = curr - width;
        if (classes[up] === 1 && dist[up] === -1) {
          dist[up] = d + 1;
          queue[tail] = up;
          tail += 1;
        }
      }
      if (cy + 1 < height) {
        const down = curr + width;
        if (classes[down] === 1 && dist[down] === -1) {
          dist[down] = d + 1;
          queue[tail] = down;
          tail += 1;
        }
      }
    }
  }
}

export function findNearestPaletteColor(
  r,
  g,
  b,
  paletteRgb = REGION_GAME_PALETTE_RGB,
) {
  let bestIdx = 0;
  let bestDist = Infinity;
  const len = paletteRgb.length;

  for (let i = 0; i < len; i += 1) {
    const dr = r - paletteRgb[i][0];
    const dg = g - paletteRgb[i][1];
    const db = b - paletteRgb[i][2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return paletteRgb[bestIdx];
}

export function quantizeAndDitherRow({
  data,
  maskData,
  pixelClasses = null,
  maritimeMode = MARITIME_MODES.RAW,
  seaRgb = GAME_SEA_COLOR_RGB,
  preserveOutsideFlag = false,
  width,
  y,
  useDither,
  errCurrR,
  errCurrG,
  errCurrB,
  errNextR,
  errNextG,
  errNextB,
  paletteRgb = REGION_GAME_PALETTE_RGB,
}) {
  const out = data;
  const curR = errCurrR;
  const curG = errCurrG;
  const curB = errCurrB;
  const nxtR = errNextR;
  const nxtG = errNextG;
  const nxtB = errNextB;

  const rowOffset = y * width;
  let opaqueCount = 0;

  for (let x = 0; x < width; x += 1) {
    const pIdx = rowOffset + x;
    const idx = pIdx * 4;
    const cls = pixelClasses
      ? pixelClasses[pIdx]
      : (maskData[idx + 3] < 128 ? 0 : 1);

    const keepOutside = preserveOutsideFlag && out[idx + 3] >= 128;

    if (
      !keepOutside
      && (cls === 0 || (cls === 2 && maritimeMode === MARITIME_MODES.CLIP))
    ) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
    } else if (!keepOutside && cls === 2 && maritimeMode === MARITIME_MODES.SEA_COLOR) {
      opaqueCount += 1;
      out[idx] = seaRgb[0];
      out[idx + 1] = seaRgb[1];
      out[idx + 2] = seaRgb[2];
      out[idx + 3] = 255;
    } else {
      opaqueCount += 1;
      let r = out[idx];
      let g = out[idx + 1];
      let b = out[idx + 2];

      if (useDither) {
        r = Math.max(0, Math.min(255, r + curR[x + 1]));
        g = Math.max(0, Math.min(255, g + curG[x + 1]));
        b = Math.max(0, Math.min(255, b + curB[x + 1]));
      }

      const nearest = findNearestPaletteColor(r, g, b, paletteRgb);
      out[idx] = nearest[0];
      out[idx + 1] = nearest[1];
      out[idx + 2] = nearest[2];
      out[idx + 3] = 255;

      if (useDither) {
        const er = r - nearest[0];
        const eg = g - nearest[1];
        const eb = b - nearest[2];

        curR[x + 2] += er * 0.4375;
        curG[x + 2] += eg * 0.4375;
        curB[x + 2] += eb * 0.4375;

        nxtR[x] += er * 0.1875;
        nxtG[x] += eg * 0.1875;
        nxtB[x] += eb * 0.1875;

        nxtR[x + 1] += er * 0.3125;
        nxtG[x + 1] += eg * 0.3125;
        nxtB[x + 1] += eb * 0.3125;

        nxtR[x + 2] += er * 0.0625;
        nxtG[x + 2] += eg * 0.0625;
        nxtB[x + 2] += eb * 0.0625;
      }
    }
  }

  return opaqueCount;
}

export function quantizeAndDitherBuffer({
  data,
  maskData,
  pixelClasses = null,
  maritimeMode = MARITIME_MODES.RAW,
  seaRgb = GAME_SEA_COLOR_RGB,
  width,
  height,
  useDither = true,
  paletteRgb = REGION_GAME_PALETTE_RGB,
}) {
  let errCurrR = null;
  let errCurrG = null;
  let errCurrB = null;
  let errNextR = null;
  let errNextG = null;
  let errNextB = null;

  if (useDither) {
    errCurrR = new Float32Array(width + 2);
    errCurrG = new Float32Array(width + 2);
    errCurrB = new Float32Array(width + 2);
    errNextR = new Float32Array(width + 2);
    errNextG = new Float32Array(width + 2);
    errNextB = new Float32Array(width + 2);
  }

  let opaqueCount = 0;
  for (let y = 0; y < height; y += 1) {
    opaqueCount += quantizeAndDitherRow({
      data,
      maskData,
      pixelClasses,
      maritimeMode,
      seaRgb,
      width,
      y,
      useDither,
      errCurrR,
      errCurrG,
      errCurrB,
      errNextR,
      errNextG,
      errNextB,
      paletteRgb,
    });

    if (useDither) {
      [errCurrR, errNextR] = [errNextR, errCurrR];
      [errCurrG, errNextG] = [errNextG, errCurrG];
      [errCurrB, errNextB] = [errNextB, errCurrB];
      errNextR.fill(0);
      errNextG.fill(0);
      errNextB.fill(0);
    }
  }

  return { opaqueCount };
}

export function expandBorderBandsToDepthMap(
  bands,
  paletteRgb = REGION_GAME_PALETTE_RGB,
) {
  const safeBands = Array.isArray(bands) ? bands.slice(0, MAX_BORDER_BANDS) : [];
  const depthColors = [null];
  const depthBandIndex = [-1];
  const bandRgbs = [];

  for (const band of safeBands) {
    const thickness = Math.max(0, Math.min(12, Math.round(Number(band?.thickness) || 0)));
    if (thickness > 0) {
      const [r, g, b] = hexToRgb(band?.color || '#000000');
      const locked = findNearestPaletteColor(r, g, b, paletteRgb);
      const bandIdx = bandRgbs.length;
      bandRgbs.push(locked);
      for (let step = 0; step < thickness; step += 1) {
        depthColors.push(locked);
        depthBandIndex.push(bandIdx);
      }
    }
  }

  return {
    totalThickness: depthColors.length - 1,
    depthColors,
    depthBandIndex,
    bandRgbs,
  };
}

export function applyLayeredBorderOutline({
  data,
  classes = null,
  maskData = null,
  width,
  height,
  bands,
  borderStyle = BORDER_STYLES.SOLID,
  paletteRgb = REGION_GAME_PALETTE_RGB,
}) {
  const {
    totalThickness,
    depthColors,
    depthBandIndex,
    bandRgbs,
  } = expandBorderBandsToDepthMap(bands, paletteRgb);

  if (totalThickness <= 0 || (!classes && !maskData)) return;

  const out = data;
  const total = width * height;
  const inside = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (classes) {
      inside[i] = classes[i] === 1 ? 1 : 0;
    } else {
      inside[i] = maskData[i * 4 + 3] >= 128 ? 1 : 0;
    }
  }

  const dist = new Int16Array(total);
  dist.fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    const isEdgeY = y === 0 || y === height - 1;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x;
      if (inside[i] === 1) {
        const isBoundary = isEdgeY
          || x === 0
          || x === width - 1
          || inside[i - 1] === 0
          || inside[i + 1] === 0
          || inside[i - width] === 0
          || inside[i + width] === 0;
        if (isBoundary) {
          dist[i] = 1;
          queue[tail] = i;
          tail += 1;
        }
      }
    }
  }

  const dashPeriod = Math.max(6, totalThickness * 3);
  const dashOnLen = Math.ceil(dashPeriod * 0.6);
  const dotStep = Math.max(2, Math.min(4, Math.ceil(totalThickness / 2) + 1));

  while (head < tail) {
    const curr = queue[head];
    head += 1;
    const d = dist[curr];
    const cx = curr % width;
    const cy = (curr - cx) / width;

    let paintRgb = depthColors[d];
    if (borderStyle === BORDER_STYLES.DASHED) {
      if (((cx + cy) % dashPeriod) >= dashOnLen) {
        paintRgb = null;
      }
    } else if (borderStyle === BORDER_STYLES.DOTTED) {
      if (((Math.floor(cx / dotStep) + Math.floor(cy / dotStep)) % 2) !== 0) {
        paintRgb = null;
      }
    } else if (borderStyle === BORDER_STYLES.CHECKER) {
      if (((cx + cy) % 2) !== 0) {
        if (bandRgbs.length > 1) {
          const altIdx = (depthBandIndex[d] + 1) % bandRgbs.length;
          paintRgb = bandRgbs[altIdx];
        } else {
          paintRgb = null;
        }
      }
    }

    if (paintRgb) {
      const idx = curr * 4;
      out[idx] = paintRgb[0];
      out[idx + 1] = paintRgb[1];
      out[idx + 2] = paintRgb[2];
      out[idx + 3] = 255;
    }

    if (d < totalThickness) {
      if (cx > 0) {
        const left = curr - 1;
        if (inside[left] === 1 && dist[left] === -1) {
          dist[left] = d + 1;
          queue[tail] = left;
          tail += 1;
        }
      }
      if (cx + 1 < width) {
        const right = curr + 1;
        if (inside[right] === 1 && dist[right] === -1) {
          dist[right] = d + 1;
          queue[tail] = right;
          tail += 1;
        }
      }
      if (cy > 0) {
        const up = curr - width;
        if (inside[up] === 1 && dist[up] === -1) {
          dist[up] = d + 1;
          queue[tail] = up;
          tail += 1;
        }
      }
      if (cy + 1 < height) {
        const down = curr + width;
        if (inside[down] === 1 && dist[down] === -1) {
          dist[down] = d + 1;
          queue[tail] = down;
          tail += 1;
        }
      }
    }
  }
}

export function sanitizeFontFamilyName(filename, existingNames = []) {
  const withoutExt = String(filename || '')
    .replace(/\.(ttf|otf|woff2?|eot)$/i, '')
    .trim();
  const base = withoutExt
    .replace(/[^a-zA-Z0-9 _-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 36) || 'CustomFont';

  const used = new Set((existingNames || []).map((n) => String(n).toLowerCase()));
  if (!used.has(base.toLowerCase())) {
    return base;
  }
  let suffix = 2;
  while (used.has(`${base} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base} ${suffix}`;
}

export function resolveFontCssFamily(fontId, customFonts = []) {
  const custom = (customFonts || []).find((f) => f.id === fontId);
  if (custom && custom.familyName) {
    return `"${custom.familyName}", sans-serif`;
  }
  const preset = FONT_PRESETS.find((f) => f.id === fontId);
  return preset ? preset.cssFamily : 'monospace';
}

export function computeArtLayerDrawRect(layer) {
  const scale = Math.max(0.05, Math.min(12, Number(layer?.scale) || 1));
  const width = Math.max(1, Number(layer?.width) || 1);
  const height = Math.max(1, Number(layer?.height) || 1);
  return {
    x: Math.round(Number(layer?.x) || 0),
    y: Math.round(Number(layer?.y) || 0),
    drawW: Math.max(1, Math.round(width * scale)),
    drawH: Math.max(1, Math.round(height * scale)),
  };
}

export function compositeArtOverlayOnBuffer({
  targetData,
  targetWidth,
  targetHeight,
  artData,
  artWidth,
  artHeight,
  offsetX,
  offsetY,
  opacity = 1,
  useDither = true,
  paletteRgb = REGION_GAME_PALETTE_RGB,
}) {
  const out = targetData;
  const alphaMult = Math.max(0, Math.min(1, Number(opacity) || 1));
  const startX = Math.max(0, Math.round(offsetX));
  const startY = Math.max(0, Math.round(offsetY));
  const endX = Math.min(targetWidth, Math.round(offsetX) + artWidth);
  const endY = Math.min(targetHeight, Math.round(offsetY) + artHeight);
  if (startX >= endX || startY >= endY || alphaMult <= 0) {
    return { addedOpaque: 0 };
  }

  const spanW = endX - startX;
  let errCurrR = useDither ? new Float32Array(spanW + 2) : null;
  let errCurrG = useDither ? new Float32Array(spanW + 2) : null;
  let errCurrB = useDither ? new Float32Array(spanW + 2) : null;
  let errNextR = useDither ? new Float32Array(spanW + 2) : null;
  let errNextG = useDither ? new Float32Array(spanW + 2) : null;
  let errNextB = useDither ? new Float32Array(spanW + 2) : null;

  let addedOpaque = 0;

  for (let ty = startY; ty < endY; ty += 1) {
    const ay = ty - Math.round(offsetY);
    for (let tx = startX; tx < endX; tx += 1) {
      const ax = tx - Math.round(offsetX);
      const aIdx = (ay * artWidth + ax) * 4;
      const effAlpha = (artData[aIdx + 3] / 255) * alphaMult;

      if (effAlpha >= 0.5) {
        const tIdx = (ty * targetWidth + tx) * 4;
        const wasTransparent = out[tIdx + 3] < 128;

        let r = artData[aIdx];
        let g = artData[aIdx + 1];
        let b = artData[aIdx + 2];

        if (!wasTransparent && effAlpha < 0.99) {
          r = r * effAlpha + out[tIdx] * (1 - effAlpha);
          g = g * effAlpha + out[tIdx + 1] * (1 - effAlpha);
          b = b * effAlpha + out[tIdx + 2] * (1 - effAlpha);
        }

        const lx = tx - startX;
        if (useDither) {
          r = Math.max(0, Math.min(255, r + errCurrR[lx + 1]));
          g = Math.max(0, Math.min(255, g + errCurrG[lx + 1]));
          b = Math.max(0, Math.min(255, b + errCurrB[lx + 1]));
        }

        const nearest = findNearestPaletteColor(r, g, b, paletteRgb);
        out[tIdx] = nearest[0];
        out[tIdx + 1] = nearest[1];
        out[tIdx + 2] = nearest[2];
        out[tIdx + 3] = 255;
        if (wasTransparent) addedOpaque += 1;

        if (useDither) {
          const er = r - nearest[0];
          const eg = g - nearest[1];
          const eb = b - nearest[2];
          errCurrR[lx + 2] += er * 0.4375;
          errCurrG[lx + 2] += eg * 0.4375;
          errCurrB[lx + 2] += eb * 0.4375;
          errNextR[lx] += er * 0.1875;
          errNextG[lx] += eg * 0.1875;
          errNextB[lx] += eb * 0.1875;
          errNextR[lx + 1] += er * 0.3125;
          errNextG[lx + 1] += eg * 0.3125;
          errNextB[lx + 1] += eb * 0.3125;
          errNextR[lx + 2] += er * 0.0625;
          errNextG[lx + 2] += eg * 0.0625;
          errNextB[lx + 2] += eb * 0.0625;
        }
      }
    }

    if (useDither) {
      [errCurrR, errNextR] = [errNextR, errCurrR];
      [errCurrG, errNextG] = [errNextG, errCurrG];
      [errCurrB, errNextB] = [errNextB, errCurrB];
      errNextR.fill(0);
      errNextG.fill(0);
      errNextB.fill(0);
    }
  }

  return { addedOpaque };
}

export function normalizeRegionSearchText(text) {
  return String(text || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterSubRegionsByQuery(subRegions, query) {
  const list = Array.isArray(subRegions) ? subRegions : [];
  const raw = String(query || '').trim();
  if (!raw) return list;

  // Support comma-separated queries like "diyarbakir, urfa, mardin"
  const terms = raw
    .split(',')
    .map((part) => normalizeRegionSearchText(part))
    .filter(Boolean);
  if (!terms.length) return list;

  return list.filter((reg) => {
    const normName = normalizeRegionSearchText(reg && reg.name);
    return terms.some((term) => normName.includes(term));
  });
}

export function buildCombinedRegionsBoundary(regions) {
  const list = (Array.isArray(regions) ? regions : []).filter(Boolean);
  const polygons = [];
  const validRegions = [];

  for (const reg of list) {
    let regPolys = [];
    if (Array.isArray(reg.polygons) && reg.polygons.length > 0) {
      regPolys = reg.polygons.filter(
        (p) => p && Array.isArray(p.outer) && p.outer.length >= 3,
      );
    } else if (Array.isArray(reg.rings) && reg.rings.length > 0) {
      regPolys = reg.rings
        .filter((r) => Array.isArray(r) && r.length >= 3)
        .map((r) => ({ outer: r, holes: [] }));
    }

    if (regPolys.length > 0) {
      validRegions.push(reg);
      for (const poly of regPolys) {
        polygons.push(poly);
      }
    }
  }

  if (!polygons.length) {
    return null;
  }

  const bounds = computePolygonBounds(polygons);
  if (bounds.width <= 0 || bounds.height <= 0 || !Number.isFinite(bounds.width)) {
    return null;
  }

  const names = validRegions.map((r) => r.name || String(r.id || 'Region'));
  let combinedName;
  if (names.length === 1) {
    [combinedName] = names;
  } else if (names.length <= 3) {
    combinedName = names.join(' + ');
  } else {
    const extraCount = names.length - 3;
    combinedName = `${names.slice(0, 3).join(' + ')} (+${extraCount})`;
  }

  return {
    name: combinedName,
    polygons,
    bounds,
    regionIds: validRegions.map((r) => r.id),
    regionCount: validRegions.length,
  };
}

export function getVisibleSubRegionsForBoundary(subRegions, activeBoundary) {
  const list = Array.isArray(subRegions) ? subRegions : [];
  if (!list.length) {
    return { regions: [], drawBorders: false, drawNames: false };
  }

  if (!activeBoundary || !activeBoundary.isIsolated) {
    return { regions: list, drawBorders: true, drawNames: true };
  }

  const idList = Array.isArray(activeBoundary.isolatedRegionIds)
    ? activeBoundary.isolatedRegionIds
    : null;
  if (!idList || !idList.length) {
    return { regions: [], drawBorders: false, drawNames: false };
  }

  const idSet = new Set(idList);
  const filtered = list.filter((r) => idSet.has(r.id));
  return {
    regions: filtered,
    drawBorders: filtered.length > 1,
    drawNames: filtered.length >= 1,
  };
}

export function normalizeFlagStripes(stripes) {
  const raw = Array.isArray(stripes) ? stripes.slice(0, MAX_FLAG_STRIPES) : [];
  const valid = raw
    .map((s, idx) => ({
      id: (s && s.id) || `stripe-${idx + 1}`,
      color: (s && typeof s.color === 'string' && s.color) || '#ffffff',
      ratio: Math.max(1, Math.min(100, Number(s && s.ratio) || 1)),
    }));

  if (!valid.length) {
    return [{
      id: 'stripe-1',
      color: '#e50000',
      ratio: 100,
      share: 1,
      percent: 100,
      startT: 0,
      endT: 1,
      rgb: hexToRgb('#e50000'),
    }];
  }

  const total = valid.reduce((sum, s) => sum + s.ratio, 0);
  let cursor = 0;
  return valid.map((s, idx) => {
    const share = s.ratio / total;
    const startT = cursor;
    const endT = idx === valid.length - 1 ? 1 : cursor + share;
    cursor = endT;
    return {
      ...s,
      share,
      percent: Math.round(share * 1000) / 10,
      startT,
      endT,
      rgb: hexToRgb(s.color),
    };
  });
}

export function computeFlagImageDrawRect({
  imgWidth,
  imgHeight,
  targetWidth,
  targetHeight,
  fitMode = FLAG_FIT_MODES.COVER,
  offsetXPercent = 0,
  offsetYPercent = 0,
  zoom = 1,
}) {
  const iw = Math.max(1, Number(imgWidth) || 1);
  const ih = Math.max(1, Number(imgHeight) || 1);
  const tw = Math.max(1, Number(targetWidth) || 1);
  const th = Math.max(1, Number(targetHeight) || 1);
  const safeZoom = Math.max(0.5, Math.min(3.0, Number(zoom) || 1));

  let baseW = tw;
  let baseH = th;
  if (fitMode === FLAG_FIT_MODES.COVER) {
    const scale = Math.max(tw / iw, th / ih);
    baseW = iw * scale;
    baseH = ih * scale;
  } else if (fitMode === FLAG_FIT_MODES.CONTAIN) {
    const scale = Math.min(tw / iw, th / ih);
    baseW = iw * scale;
    baseH = ih * scale;
  }

  const drawW = Math.max(1, Math.round(baseW * safeZoom));
  const drawH = Math.max(1, Math.round(baseH * safeZoom));
  const shiftX = ((Number(offsetXPercent) || 0) / 100) * tw;
  const shiftY = ((Number(offsetYPercent) || 0) / 100) * th;
  const x = Math.round((tw - drawW) / 2 + shiftX);
  const y = Math.round((th - drawH) / 2 + shiftY);

  return {
    x,
    y,
    drawW,
    drawH,
  };
}

export function getFlagStripeIndexAtCoord(
  x,
  y,
  width,
  height,
  normalizedStripes,
  orientation = FLAG_ORIENTATIONS.HORIZONTAL,
) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  let tVal;

  if (orientation === FLAG_ORIENTATIONS.VERTICAL) {
    tVal = (x + 0.5) / w;
  } else if (orientation === FLAG_ORIENTATIONS.DIAGONAL_DOWN) {
    tVal = ((x + 0.5) / w + (y + 0.5) / h) * 0.5;
  } else if (orientation === FLAG_ORIENTATIONS.DIAGONAL_UP) {
    tVal = ((x + 0.5) / w + (1 - (y + 0.5) / h)) * 0.5;
  } else {
    tVal = (y + 0.5) / h;
  }

  const clamped = Math.max(0, Math.min(0.9999999, tVal));
  for (let i = 0; i < normalizedStripes.length; i += 1) {
    if (clamped < normalizedStripes[i].endT) {
      return i;
    }
  }
  return normalizedStripes.length - 1;
}

export function fillStripedFlagBuffer({
  data,
  width,
  height,
  stripes,
  orientation = FLAG_ORIENTATIONS.HORIZONTAL,
}) {
  const normalized = normalizeFlagStripes(stripes);
  const out = data;

  if (orientation === FLAG_ORIENTATIONS.HORIZONTAL) {
    for (let y = 0; y < height; y += 1) {
      const idxStripe = getFlagStripeIndexAtCoord(0, y, width, height, normalized, orientation);
      const [r, g, b] = normalized[idxStripe].rgb;
      const rowOff = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const p = rowOff + x * 4;
        out[p] = r;
        out[p + 1] = g;
        out[p + 2] = b;
        out[p + 3] = 255;
      }
    }
    return normalized;
  }

  if (orientation === FLAG_ORIENTATIONS.VERTICAL) {
    const colColors = new Array(width);
    for (let x = 0; x < width; x += 1) {
      const idxStripe = getFlagStripeIndexAtCoord(x, 0, width, height, normalized, orientation);
      colColors[x] = normalized[idxStripe].rgb;
    }
    for (let y = 0; y < height; y += 1) {
      const rowOff = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const [r, g, b] = colColors[x];
        const p = rowOff + x * 4;
        out[p] = r;
        out[p + 1] = g;
        out[p + 2] = b;
        out[p + 3] = 255;
      }
    }
    return normalized;
  }

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const idxStripe = getFlagStripeIndexAtCoord(x, y, width, height, normalized, orientation);
      const [r, g, b] = normalized[idxStripe].rgb;
      const p = rowOff + x * 4;
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = 255;
    }
  }
  return normalized;
}

export function rescaleProjectedPoints(points, fromMapSize, toMapSize) {
  const srcSize = normalizeMapSize(fromMapSize);
  const dstSize = normalizeMapSize(toMapSize);
  if (!Array.isArray(points)) return [];
  if (srcSize === dstSize) {
    return points.map(([x, y]) => [x, y]);
  }
  const factor = dstSize / srcSize;
  return points.map(([x, y]) => [
    Math.round(Number(x) * factor) + 0,
    Math.round(Number(y) * factor) + 0,
  ]);
}

export function rescaleProjectedPolygons(polygons, fromMapSize, toMapSize) {
  if (!Array.isArray(polygons)) return [];
  return polygons
    .filter((p) => p && Array.isArray(p.outer) && p.outer.length >= 3)
    .map((p) => ({
      outer: rescaleProjectedPoints(p.outer, fromMapSize, toMapSize),
      holes: (p.holes || []).map((hole) => rescaleProjectedPoints(hole, fromMapSize, toMapSize)),
    }));
}

export function reprojectRegionEntry(entry, targetMapSize = REGION_MAP_SIZE) {
  if (!entry || typeof entry !== 'object') return entry;
  const dstSize = normalizeMapSize(targetMapSize);
  const srcSize = normalizeMapSize(entry.mapSize || REGION_MAP_SIZE);

  if (entry.rawGeometry && (
    entry.rawGeometry.type === 'Polygon' || entry.rawGeometry.type === 'MultiPolygon'
  )) {
    const polygons = extractPolygonsFromGeometry(entry.rawGeometry, dstSize);
    const rings = polygons.map((p) => p.outer).filter((r) => r.length >= 3);
    const bounds = computePolygonBounds(polygons);
    return {
      ...entry,
      polygons,
      ways: rings,
      rings,
      bounds,
      mapSize: dstSize,
      center: Number.isFinite(bounds.minX)
        ? [
            Math.round((bounds.minX + bounds.maxX) / 2),
            Math.round((bounds.minY + bounds.maxY) / 2),
          ]
        : (entry.center || [0, 0]),
    };
  }

  if (srcSize === dstSize) {
    return { ...entry, mapSize: dstSize };
  }

  const nextPolys = Array.isArray(entry.polygons) && entry.polygons.length > 0
    ? rescaleProjectedPolygons(entry.polygons, srcSize, dstSize)
    : null;
  const nextRings = nextPolys
    ? nextPolys.map((p) => p.outer).filter((r) => r.length >= 3)
    : (entry.rings || []).map((ring) => rescaleProjectedPoints(ring, srcSize, dstSize));
  const nextWays = Array.isArray(entry.ways) && entry.ways.length > 0
    ? entry.ways.map((way) => rescaleProjectedPoints(way, srcSize, dstSize))
    : nextRings;
  const polysForBounds = nextPolys || nextRings.map((r) => ({ outer: r, holes: [] }));
  const bounds = computePolygonBounds(polysForBounds);

  return {
    ...entry,
    ...(nextPolys ? { polygons: nextPolys } : {}),
    ways: nextWays,
    rings: nextRings,
    bounds,
    mapSize: dstSize,
    center: Number.isFinite(bounds.minX)
      ? [
          Math.round((bounds.minX + bounds.maxX) / 2),
          Math.round((bounds.minY + bounds.maxY) / 2),
        ]
      : rescaleProjectedPoints([entry.center || [0, 0]], srcSize, dstSize)[0],
  };
}

export function makeNamespacedRegionId(sourceKey, rawId) {
  const cleanSource = normalizeRegionSearchText(sourceKey || 'region')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || 'region';
  return `${cleanSource}:${String(rawId ?? '')}`;
}

export function upsertRegionsIntoBasket(basket, items) {
  const current = Array.isArray(basket) ? basket.slice() : [];
  const incoming = (Array.isArray(items) ? items : [items]).filter(Boolean);
  const existingKeys = new Set(current.map((item) => String(item.id)));
  let addedCount = 0;

  for (const item of incoming) {
    const key = String(item.id);
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      current.push(item);
      addedCount += 1;
    }
  }

  return {
    basket: current,
    addedCount,
  };
}

export function removeRegionFromBasket(basket, regionId) {
  const target = String(regionId);
  return (Array.isArray(basket) ? basket : []).filter((item) => String(item.id) !== target);
}

export function buildSafeTemplateFilename(
  activeName,
  minX,
  minY,
  mapSize = REGION_MAP_SIZE,
) {
  const safeName = normalizePixelText(activeName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || 'template';
  const safeMapSize = normalizeMapSize(mapSize);
  if (safeMapSize !== REGION_MAP_SIZE) {
    return `${safeName}_${safeMapSize}_${minX}_${minY}.png`;
  }
  return `${safeName}_${minX}_${minY}.png`;
}

export const DEFAULT_OPEN_SECTIONS = Object.freeze({
  search: true,
  subregions: false,
  fill: false,
  art: false,
  palette: false,
  text: false,
});

export function toggleCollapsibleSection(currentState, sectionKey) {
  const base = { ...DEFAULT_OPEN_SECTIONS, ...(currentState || {}) };
  if (!Object.prototype.hasOwnProperty.call(base, sectionKey)) {
    return base;
  }
  return {
    ...base,
    [sectionKey]: !base[sectionKey],
  };
}



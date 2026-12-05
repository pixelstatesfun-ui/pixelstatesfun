/*
 * Pure geographic projection, GeoJSON/Overpass boundary assembly,
 * 5x7 pixel text normalization, and 30-color Floyd-Steinberg quantization
 * engine for the Region Template Generator.
 */

export const REGION_MAP_SIZE = 65536;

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
    || props.name
    || props.ADMIN
    || props.NAME
    || fallbackName
  );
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
    + 'out geom;'
  );
}

export function parseOverpassSubRegions(elements, mapSize = REGION_MAP_SIZE) {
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
          (g) => latLonToXY(g.lat, g.lon, mapSize),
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
    const idx = (rowOffset + x) * 4;
    if (maskData[idx + 3] < 128) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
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

export function buildSafeTemplateFilename(activeName, minX, minY) {
  const safeName = normalizePixelText(activeName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || 'template';
  return `${safeName}_${minX}_${minY}.png`;
}
